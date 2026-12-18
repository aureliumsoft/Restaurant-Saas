import { NextResponse } from 'next/server';
import { z } from 'zod';

import { decryptSecret } from '@/lib/credentials-encryption';
import { db } from '@/lib/db';
import {
  assertBizumMerchantFields,
  normalizeBizumMode,
  testBizumCredentials,
} from '@/lib/restaurant-bizum-client';
import {
  deleteRestaurantBizumCredentials,
  getRestaurantPaymentProviderDto,
  upsertRestaurantBizumCredentials,
} from '@/lib/restaurant-payment-credentials';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';

export const runtime = 'nodejs';

const bodySchema = z.object({
  merchantCode: z.string().min(1).max(9),
  terminal: z.string().min(1).max(3),
  secretKey: z.string().min(8).max(200).optional(),
  mode: z.enum(['test', 'live']).optional(),
});

export async function GET() {
  const session = await requireRestaurantSession();
  if (!session.ok) return session.response;

  const data = await getRestaurantPaymentProviderDto(session.ctx.restaurant.id);
  return NextResponse.json({ data: data.bizum });
}

export async function PUT(req: Request) {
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
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { assertCanConfigureOnlinePayment } = await import(
    '@/lib/subscription-plan-enforcement'
  );
  const denied = await assertCanConfigureOnlinePayment(
    session.ctx.restaurant.id,
    'bizum'
  );
  if (denied) return denied;

  try {
    const existing = await db.restaurantBizumCredentials.findUnique({
      where: { restaurantId: session.ctx.restaurant.id },
    });
    const secretKey =
      parsed.data.secretKey?.trim() ||
      (existing ? decryptSecret(existing.secretKeyEnc) : '');
    const fields = assertBizumMerchantFields({
      merchantCode: parsed.data.merchantCode,
      terminal: parsed.data.terminal,
      secretKey,
    });
    const mode = normalizeBizumMode(parsed.data.mode ?? existing?.mode);
    await testBizumCredentials({ ...fields, mode });
    const bizum = await upsertRestaurantBizumCredentials({
      restaurantId: session.ctx.restaurant.id,
      merchantCode: fields.merchantCode,
      terminal: fields.terminal,
      secretKey,
      mode,
      isVerified: true,
    });
    return NextResponse.json({ data: bizum });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Could not save Bizum credentials.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE() {
  const session = await requireRestaurantSession();
  if (!session.ok) return session.response;
  await deleteRestaurantBizumCredentials(session.ctx.restaurant.id);
  return NextResponse.json({ ok: true });
}
