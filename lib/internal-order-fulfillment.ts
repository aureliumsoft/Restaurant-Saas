import { createHmac, timingSafeEqual } from 'crypto';
import type { NextRequest } from 'next/server';

import { db } from '@/lib/db';

function fulfillmentSecret(): string {
  const raw =
    process.env.CREDENTIALS_ENCRYPTION_KEY?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim();
  if (!raw) {
    throw new Error(
      'CREDENTIALS_ENCRYPTION_KEY or NEXTAUTH_SECRET is required to fulfill a paid order.'
    );
  }
  return raw;
}

export function signOrderIntentFulfillment(intentKey: string): string {
  return createHmac('sha256', fulfillmentSecret())
    .update(intentKey)
    .digest('base64url');
}

export function verifyOrderIntentFulfillment(
  intentKey: string,
  signature: string
): boolean {
  if (!intentKey || !signature) return false;
  let expected = '';
  try {
    expected = signOrderIntentFulfillment(intentKey);
  } catch {
    return false;
  }
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export type TrustedIntentCustomer = {
  accountId: string;
  name: string;
  email: string;
};

/**
 * The bank return runs on the server, so the kiosk request has no customer
 * cookie. A signed intent that is currently being fulfilled can supply the
 * account captured when checkout started.
 */
export async function readTrustedIntentCustomer(
  req: NextRequest,
  restaurantId: string
): Promise<TrustedIntentCustomer | null> {
  const key = req.headers.get('x-foodluk-intent-key')?.trim() ?? '';
  const sig = req.headers.get('x-foodluk-intent-sig')?.trim() ?? '';
  if (!verifyOrderIntentFulfillment(key, sig)) return null;

  const row = await db.platformSetting.findUnique({
    where: { key },
    select: { value: true },
  });
  if (!row) return null;

  let parsed: {
    status?: unknown;
    restaurantId?: unknown;
    customerAccountId?: unknown;
  };
  try {
    parsed = JSON.parse(row.value) as typeof parsed;
  } catch {
    return null;
  }
  if (parsed.status !== 'creating' && parsed.status !== 'completed') return null;
  if (parsed.restaurantId !== restaurantId) return null;
  if (typeof parsed.customerAccountId !== 'string' || !parsed.customerAccountId) {
    return null;
  }

  const account = await db.customerAccount.findFirst({
    where: {
      id: parsed.customerAccountId,
      restaurantId,
      disabledAt: null,
    },
    select: { id: true, name: true, email: true },
  });
  if (!account) return null;
  return {
    accountId: account.id,
    name: account.name,
    email: account.email,
  };
}
