import { decryptSecret } from '@/lib/credentials-encryption';
import { db } from '@/lib/db';
import {
  isBizumResponseSuccessful,
  readBizumNotification,
  verifyBizumSignature,
} from '@/lib/restaurant-bizum-client';
import {
  fulfillWalletOrderIntent,
  type WalletOrderIntentResult,
} from '@/lib/wallet-order-intent-sync';

export type BizumIntentKind = 'checkout' | 'pos';

export type BizumIntent = {
  kind: BizumIntentKind;
  restaurantId: string;
  restaurantSlug: string;
  amountCents: number;
  source?: 'online' | 'kiosk' | 'pos';
  endpoint?: '/api/customer/orders' | '/api/kiosk/orders';
  payload?: unknown;
  metadata?: {
    successPath?: string;
    cancelPath?: string;
    restaurantSlug?: string;
  };
  customerAccountId?: string | null;
  phone?: string | null;
  status: 'pending' | 'paid' | 'denied' | 'completed' | 'consumed' | 'failed';
  orderId?: string;
  shortOrderId?: string;
  ticketNumber?: number | null;
  createdAt: string;
};

export function bizumIntentKey(orderRef: string): string {
  return `bizum_order_intent:${orderRef}`;
}

/** Keep bank return URLs on this site. Absolute and protocol-relative targets are dropped. */
export function safeBizumReturnPath(
  path: string | null | undefined,
  fallback = '/'
): string {
  const trimmed = (path ?? '').trim();
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return fallback;
  }
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    decoded.startsWith('//') ||
    trimmed.includes('\\') ||
    decoded.includes('\\') ||
    trimmed.includes('://') ||
    decoded.includes('://')
  ) {
    return fallback;
  }
  let url: URL;
  try {
    url = new URL(trimmed, 'http://foodluk.local');
  } catch {
    return fallback;
  }
  if (url.origin !== 'http://foodluk.local' || url.username || url.password) {
    return fallback;
  }
  if (!url.pathname.startsWith('/') || url.pathname.startsWith('//')) {
    return fallback;
  }
  return trimmed;
}

export function orderPayloadTotalCents(payload: unknown): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const total = (payload as { total?: unknown }).total;
  if (typeof total !== 'number' || !Number.isFinite(total) || total < 0) return null;
  return Math.round(total * 100);
}

export async function saveBizumIntent(
  orderRef: string,
  intent: BizumIntent
): Promise<void> {
  const key = bizumIntentKey(orderRef);
  const value = JSON.stringify(intent);
  await db.platformSetting.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
}

export async function readBizumIntent(
  orderRef: string
): Promise<BizumIntent | null> {
  const row = await db.platformSetting.findUnique({
    where: { key: bizumIntentKey(orderRef) },
    select: { value: true },
  });
  if (!row) return null;
  try {
    return JSON.parse(row.value) as BizumIntent;
  } catch {
    return null;
  }
}

export async function updateBizumIntent(
  orderRef: string,
  patch: Partial<BizumIntent>
): Promise<BizumIntent | null> {
  const current = await readBizumIntent(orderRef);
  if (!current) return null;
  const next = { ...current, ...patch };
  await db.platformSetting.update({
    where: { key: bizumIntentKey(orderRef) },
    data: { value: JSON.stringify(next) },
  });
  return next;
}

export async function fulfillBizumCheckoutIntent(params: {
  orderRef: string;
  baseUrl: string;
}): Promise<WalletOrderIntentResult> {
  const intent = await readBizumIntent(params.orderRef);
  if (intent?.kind === 'checkout') {
    const totalCents = orderPayloadTotalCents(intent.payload);
    if (totalCents == null || totalCents !== intent.amountCents) {
      if (intent.status === 'completed' || intent.status === 'consumed') {
        return fulfillWalletOrderIntent({
          intentKey: bizumIntentKey(params.orderRef),
          paymentMethod: 'Bizum',
          providerTxnId: params.orderRef,
          baseUrl: params.baseUrl,
        });
      }
      if (intent.status === 'pending') {
        await updateBizumIntent(params.orderRef, { status: 'failed' });
      }
      return { status: 'failed' };
    }
  }
  return fulfillWalletOrderIntent({
    intentKey: bizumIntentKey(params.orderRef),
    paymentMethod: 'Bizum',
    providerTxnId: params.orderRef,
    baseUrl: params.baseUrl,
  });
}

export async function consumeBizumPosCharge(params: {
  restaurantId: string;
  orderRef: string;
  amount: number;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const intent = await readBizumIntent(params.orderRef);
  if (!intent || intent.kind !== 'pos') {
    return { ok: false, error: 'Bizum payment was not found.' };
  }
  if (intent.restaurantId !== params.restaurantId) {
    return { ok: false, error: 'Bizum payment belongs to another restaurant.' };
  }
  if (intent.status === 'consumed') {
    return { ok: false, error: 'This Bizum payment was already used.' };
  }
  if (intent.status !== 'paid' && intent.status !== 'completed') {
    return {
      ok: false,
      error: 'Bizum payment is not approved yet.',
    };
  }
  const cents = Math.round(params.amount * 100);
  if (cents !== intent.amountCents) {
    return {
      ok: false,
      error: 'Bizum payment amount does not match this order.',
    };
  }
  await updateBizumIntent(params.orderRef, { status: 'consumed' });
  return { ok: true };
}

/** Put a consumed POS charge back to paid when the order itself was not saved. */
export async function releaseBizumPosCharge(orderRef: string): Promise<void> {
  const intent = await readBizumIntent(orderRef);
  if (!intent || intent.kind !== 'pos' || intent.status !== 'consumed') return;
  await updateBizumIntent(orderRef, { status: 'paid' });
}

export async function applyBizumNotification(params: {
  fields: Record<string, string>;
  baseUrl: string;
}): Promise<
  | { ok: false; reason: 'missing' | 'bad_signature' }
  | {
      ok: true;
      paid: boolean;
      orderRef: string;
      intent: BizumIntent;
      result?: WalletOrderIntentResult;
    }
> {
  const note = readBizumNotification(params.fields);
  const intent = await readBizumIntent(note.orderId);
  if (!intent) return { ok: false, reason: 'missing' };

  const creds = await db.restaurantBizumCredentials.findUnique({
    where: { restaurantId: intent.restaurantId },
  });
  if (!creds) return { ok: false, reason: 'missing' };

  const valid = verifyBizumSignature({
    merchantParameters: note.merchantParameters,
    signature: note.signature,
    signatureVersion: note.signatureVersion,
    orderId: note.orderId,
    secretKey: decryptSecret(creds.secretKeyEnc),
  });
  if (!valid) return { ok: false, reason: 'bad_signature' };

  const paid = isBizumResponseSuccessful(note.responseCode);
  if (!paid) {
    if (intent.status === 'pending') {
      await updateBizumIntent(note.orderId, { status: 'denied' });
    }
    return { ok: true, paid: false, orderRef: note.orderId, intent };
  }

  if (intent.kind === 'pos') {
    if (intent.status !== 'consumed') {
      await updateBizumIntent(note.orderId, { status: 'paid' });
    }
    return { ok: true, paid: true, orderRef: note.orderId, intent };
  }

  const result = await fulfillBizumCheckoutIntent({
    orderRef: note.orderId,
    baseUrl: params.baseUrl,
  });
  const latest = (await readBizumIntent(note.orderId)) ?? intent;
  return { ok: true, paid: true, orderRef: note.orderId, intent: latest, result };
}
