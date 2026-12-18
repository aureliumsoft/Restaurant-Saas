import { NextResponse } from 'next/server';
import { z } from 'zod';

import { saveBizumIntent } from '@/lib/bizum-intent';
import { getRequestOrigin } from '@/lib/request-origin';
import {
  BizumRequestError,
  bizumBackupRequired,
  invokeBizumBackup,
  isBizumResponseSuccessful,
  makeBizumOrderId,
  normalizeBizumPhone,
  startBizumRtpPayment,
} from '@/lib/restaurant-bizum-client';
import { getRestaurantBizumRuntimeConfigByRestaurantId } from '@/lib/restaurant-payment-credentials';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';

export const runtime = 'nodejs';

const bodySchema = z.object({
  amount: z.number().finite().positive(),
  phone: z.string().min(9).max(20),
});

export async function POST(req: Request) {
  const session = await requireRestaurantSession();
  if (!session.ok) return session.response;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Enter the amount and a Spanish mobile number.' }, { status: 400 });
  }

  const phone = normalizeBizumPhone(parsed.data.phone);
  if (!phone) {
    return NextResponse.json(
      { error: 'Enter a Spanish mobile number that starts with 6 or 7.' },
      { status: 400 }
    );
  }

  const config = await getRestaurantBizumRuntimeConfigByRestaurantId(
    session.ctx.restaurant.id
  );
  if (!config) {
    return NextResponse.json(
      {
        error:
          'Bizum is not ready. Save the bank credentials, turn Bizum on, and use Spain with EUR.',
      },
      { status: 403 }
    );
  }

  const orderRef = makeBizumOrderId();
  const origin = await getRequestOrigin();
  const restaurant = session.ctx.restaurant;
  await saveBizumIntent(orderRef, {
    kind: 'pos',
    restaurantId: restaurant.id,
    restaurantSlug: restaurant.slug ?? '',
    amountCents: Math.round(parsed.data.amount * 100),
    source: 'pos',
    phone,
    status: 'pending',
    createdAt: new Date().toISOString(),
  });

  try {
    const started = await startBizumRtpPayment({
      config,
      amountMajor: parsed.data.amount,
      orderId: orderRef,
      phone,
      merchantUrl: new URL('/api/bizum/notify', origin).toString(),
    });
    const response = Object.entries(started.params).find(
      ([key]) => key.toLowerCase() === 'ds_response'
    )?.[1];
    if (response && isBizumResponseSuccessful(response)) {
      const { updateBizumIntent } = await import('@/lib/bizum-intent');
      await updateBizumIntent(orderRef, { status: 'paid' });
      return NextResponse.json({ orderRef, status: 'paid' });
    }
    if (bizumBackupRequired(started.params)) {
      await invokeBizumBackup({
        config,
        amountMajor: parsed.data.amount,
        orderId: orderRef,
        phone,
      });
      return NextResponse.json({ orderRef, status: 'otp' });
    }
    return NextResponse.json({ orderRef, status: 'pending' });
  } catch (e) {
    const uncertain = e instanceof BizumRequestError && !e.definite;
    if (uncertain) {
      return NextResponse.json({ orderRef, status: 'pending' });
    }
    const { updateBizumIntent } = await import('@/lib/bizum-intent');
    await updateBizumIntent(orderRef, { status: 'failed' });
    const msg = e instanceof Error ? e.message : 'Could not start the Bizum request.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
