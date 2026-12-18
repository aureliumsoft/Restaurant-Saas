import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import {
  applyBizumNotification,
  readBizumIntent,
  safeBizumReturnPath,
} from '@/lib/bizum-intent';
import { getRequestOrigin } from '@/lib/request-origin';
import { readBizumNotification } from '@/lib/restaurant-bizum-client';

export const runtime = 'nodejs';

async function readFields(req: NextRequest): Promise<Record<string, string>> {
  const fields: Record<string, string> = {};
  const contentType = req.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const json = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    for (const [key, value] of Object.entries(json)) {
      if (value != null) fields[key] = String(value);
    }
  } else {
    const form = await req.formData().catch(() => null);
    form?.forEach((value, key) => {
      fields[key] = String(value);
    });
  }
  req.nextUrl.searchParams.forEach((value, key) => {
    if (!(key in fields)) fields[key] = value;
  });
  return fields;
}

function redirectFailure(origin: string, cancelPath: string, reason: string) {
  const url = new URL(safeBizumReturnPath(cancelPath, '/'), origin);
  url.searchParams.set('paymentError', reason.slice(0, 120));
  return NextResponse.redirect(url.toString(), 303);
}

export async function POST(req: NextRequest) {
  const origin = await getRequestOrigin();
  const fields = await readFields(req);
  let cancelPath = '/';
  let orderRef = '';
  try {
    orderRef = readBizumNotification(fields).orderId;
    const existing = await readBizumIntent(orderRef);
    cancelPath = existing?.metadata?.cancelPath || '/';
  } catch {
    return redirectFailure(origin, '/', 'invalid_return');
  }

  try {
    const applied = await applyBizumNotification({ fields, baseUrl: origin });
    if (!applied.ok || !applied.paid) {
      return redirectFailure(
        origin,
        cancelPath,
        applied.ok ? 'payment_declined' : applied.reason
      );
    }

    const intent = (await readBizumIntent(orderRef)) ?? applied.intent;
    if (intent.kind === 'pos') {
      return new NextResponse('Bizum payment received. You can return to the register.', {
        status: 200,
      });
    }

    const result = applied.result;
    if (result?.status === 'failed') {
      return redirectFailure(origin, cancelPath, 'order_create_failed');
    }
    const createdId = result?.shortOrderId || result?.orderId || intent.shortOrderId || intent.orderId;
    if (!createdId) {
      return redirectFailure(origin, cancelPath, 'order_create_failed');
    }

    const successPath = safeBizumReturnPath(
      (intent.metadata?.successPath || `/order/success?orderId=${encodeURIComponent(createdId)}`)
        .replaceAll('{orderId}', createdId)
        .replaceAll('{CHECKOUT_SESSION_ID}', orderRef),
      `/order/success?orderId=${encodeURIComponent(createdId)}`
    );
    const successUrl = new URL(successPath, origin);
    if (!successUrl.searchParams.has('orderId')) {
      successUrl.searchParams.set('orderId', createdId);
    }
    const slug = intent.restaurantSlug || intent.metadata?.restaurantSlug;
    if (slug && !successUrl.searchParams.has('restaurantSlug')) {
      successUrl.searchParams.set('restaurantSlug', slug);
    }
    const ticket = result?.ticketNumber ?? intent.ticketNumber;
    if (typeof ticket === 'number' && !successUrl.searchParams.has('ticket')) {
      successUrl.searchParams.set('ticket', String(ticket));
    }
    return NextResponse.redirect(successUrl.toString(), 303);
  } catch (e) {
    console.error('Bizum return handling failed:', e);
    return redirectFailure(origin, cancelPath, 'server_error');
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
