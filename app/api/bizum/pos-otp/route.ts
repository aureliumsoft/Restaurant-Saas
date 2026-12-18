import { NextResponse } from 'next/server';
import { z } from 'zod';

import { readBizumIntent, updateBizumIntent } from '@/lib/bizum-intent';
import {
  isBizumResponseSuccessful,
  validateBizumBackup,
} from '@/lib/restaurant-bizum-client';
import { getRestaurantBizumRuntimeConfigByRestaurantId } from '@/lib/restaurant-payment-credentials';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';

export const runtime = 'nodejs';

const bodySchema = z.object({
  orderRef: z.string().min(4).max(12),
  otp: z.string().min(4).max(8),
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
    return NextResponse.json(
      { error: 'Enter the code from the bank message.' },
      { status: 400 }
    );
  }

  const intent = await readBizumIntent(parsed.data.orderRef);
  if (
    !intent ||
    intent.kind !== 'pos' ||
    intent.restaurantId !== session.ctx.restaurant.id ||
    !intent.phone
  ) {
    return NextResponse.json({ error: 'Bizum payment was not found.' }, { status: 404 });
  }
  if (intent.status === 'paid' || intent.status === 'completed' || intent.status === 'consumed') {
    return NextResponse.json({ orderRef: parsed.data.orderRef, status: 'paid' });
  }
  if (intent.status !== 'pending') {
    return NextResponse.json(
      { error: 'This Bizum payment can no longer be confirmed.' },
      { status: 400 }
    );
  }

  const config = await getRestaurantBizumRuntimeConfigByRestaurantId(
    session.ctx.restaurant.id
  );
  if (!config) {
    return NextResponse.json(
      { error: 'Bizum is not ready for this restaurant.' },
      { status: 403 }
    );
  }

  try {
    const validated = await validateBizumBackup({
      config,
      amountMajor: intent.amountCents / 100,
      orderId: parsed.data.orderRef,
      phone: intent.phone,
      otp: parsed.data.otp,
    });
    const response = Object.entries(validated.params).find(
      ([key]) => key.toLowerCase() === 'ds_response'
    )?.[1];
    if (response && isBizumResponseSuccessful(response)) {
      await updateBizumIntent(parsed.data.orderRef, { status: 'paid' });
      return NextResponse.json({ orderRef: parsed.data.orderRef, status: 'paid' });
    }
    return NextResponse.json({ orderRef: parsed.data.orderRef, status: 'pending' });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'The bank did not accept that code.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
