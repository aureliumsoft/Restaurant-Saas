import { NextResponse } from 'next/server';
import { z } from 'zod';

import { decryptSecret } from '@/lib/credentials-encryption';
import { db } from '@/lib/db';
import {
  assertBizumMerchantFields,
  normalizeBizumMode,
  testBizumCredentials,
} from '@/lib/restaurant-bizum-client';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';

export const runtime = 'nodejs';

const bodySchema = z.object({
  merchantCode: z.string().min(1).max(9).optional(),
  terminal: z.string().min(1).max(3).optional(),
  secretKey: z.string().min(8).max(200).optional(),
  mode: z.enum(['test', 'live']).optional(),
});

export async function POST(req: Request) {
  const session = await requireRestaurantSession();
  if (!session.ok) return session.response;

  let json: unknown = {};
  try {
    const text = await req.text();
    if (text.trim()) json = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid Bizum test request.' }, { status: 400 });
  }

  try {
    const existing = await db.restaurantBizumCredentials.findUnique({
      where: { restaurantId: session.ctx.restaurant.id },
    });
    const secretKey =
      parsed.data.secretKey?.trim() ||
      (existing ? decryptSecret(existing.secretKeyEnc) : '');
    const fields = assertBizumMerchantFields({
      merchantCode: parsed.data.merchantCode || existing?.merchantCode || '',
      terminal: parsed.data.terminal || existing?.terminal || '',
      secretKey,
    });
    await testBizumCredentials({
      ...fields,
      mode: normalizeBizumMode(parsed.data.mode ?? existing?.mode),
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Bizum credentials were rejected.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
