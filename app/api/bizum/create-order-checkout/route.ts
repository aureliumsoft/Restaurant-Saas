import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import {
  orderPayloadTotalCents,
  safeBizumReturnPath,
  saveBizumIntent,
} from '@/lib/bizum-intent';
import {
  getCustomerAccountSession,
  resolveRestaurantIdBySlug,
} from '@/lib/customer-auth/session';
import { paymentStockBlockError } from '@/lib/inventory/assert-payment-stock';
import { getRequestOrigin } from '@/lib/request-origin';
import {
  buildBizumRedirectForm,
  makeBizumOrderId,
  normalizeBizumPhone,
} from '@/lib/restaurant-bizum-client';
import { getRestaurantBizumRuntimeConfigBySlug } from '@/lib/restaurant-payment-credentials';

export const runtime = 'nodejs';

const bodySchema = z.object({
  amount: z.number().finite().positive(),
  currency: z.string().min(3).max(3).optional(),
  phone: z.string().max(20).optional(),
  source: z.enum(['online', 'kiosk']),
  endpoint: z.enum(['/api/customer/orders', '/api/kiosk/orders']).optional(),
  payload: z.unknown().optional(),
  successPath: z.string().min(1).max(500),
  cancelPath: z.string().min(1).max(500),
  title: z.string().min(1).max(200).optional(),
  metadata: z.record(z.string(), z.string()).optional(),
});

export async function POST(req: NextRequest) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  if (
    parsed.data.currency &&
    parsed.data.currency.trim().toUpperCase() !== 'EUR'
  ) {
    return NextResponse.json(
      { error: 'Bizum only accepts euro payments.' },
      { status: 400 }
    );
  }

  const phone = parsed.data.phone?.trim()
    ? normalizeBizumPhone(parsed.data.phone)
    : null;
  if (parsed.data.phone?.trim() && !phone) {
    return NextResponse.json(
      { error: 'Enter a Spanish mobile number that starts with 6 or 7.' },
      { status: 400 }
    );
  }

  const restaurantSlug = parsed.data.metadata?.restaurantSlug?.trim();
  if (!restaurantSlug) {
    return NextResponse.json(
      { error: 'restaurantSlug is required for customer order payments.' },
      { status: 400 }
    );
  }

  const row = await getRestaurantBizumRuntimeConfigBySlug(restaurantSlug);
  if (!row) {
    return NextResponse.json(
      {
        error:
          'This restaurant cannot accept Bizum yet. The owner must save Bizum credentials and turn Bizum on. Bizum is available for Spain and EUR only.',
      },
      { status: 403 }
    );
  }

  const stockError = await paymentStockBlockError(
    restaurantSlug,
    parsed.data.payload
  );
  if (stockError) {
    return NextResponse.json({ error: stockError }, { status: 400 });
  }

  if (!parsed.data.endpoint || parsed.data.payload == null) {
    return NextResponse.json(
      { error: 'Order details are required before starting Bizum.' },
      { status: 400 }
    );
  }

  const amountCents = Math.round(parsed.data.amount * 100);
  const orderCents = orderPayloadTotalCents(parsed.data.payload);
  if (orderCents == null || orderCents !== amountCents) {
    return NextResponse.json(
      { error: 'Bizum amount does not match the order total.' },
      { status: 400 }
    );
  }

  const origin = await getRequestOrigin();
  const orderRef = makeBizumOrderId();
  const notifyUrl = new URL('/api/bizum/notify', origin);
  const returnUrl = new URL('/api/bizum/return', origin);

  let customerAccountId: string | null = null;
  if (parsed.data.source === 'online' || parsed.data.source === 'kiosk') {
    const restaurant = await resolveRestaurantIdBySlug(restaurantSlug);
    if (restaurant) {
      const session = await getCustomerAccountSession(req, {
        restaurantId: restaurant.id,
      });
      customerAccountId = session?.accountId ?? null;
    }
  }

  await saveBizumIntent(orderRef, {
      kind: 'checkout',
      restaurantId: row.restaurantId,
      restaurantSlug,
      amountCents,
      source: parsed.data.source,
      endpoint: parsed.data.endpoint,
      payload: parsed.data.payload,
      metadata: {
        ...(parsed.data.metadata ?? {}),
        restaurantSlug,
        successPath: safeBizumReturnPath(parsed.data.successPath, '/'),
        cancelPath: safeBizumReturnPath(parsed.data.cancelPath, '/'),
      },
      customerAccountId,
      status: 'pending',
      createdAt: new Date().toISOString(),
    });

  try {
    const checkout = buildBizumRedirectForm({
      config: row.config,
      amountMajor: parsed.data.amount,
      orderId: orderRef,
      merchantUrl: notifyUrl.toString(),
      urlOk: returnUrl.toString(),
      urlKo: returnUrl.toString(),
      phone,
      productDescription: parsed.data.title,
    });
    return NextResponse.json({
      gatewayUrl: checkout.gatewayUrl,
      fields: checkout.fields,
      orderRef,
    });
  } catch (e) {
    console.error('Create Bizum checkout failed:', e);
    const msg = e instanceof Error ? e.message : 'Could not start Bizum checkout';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
