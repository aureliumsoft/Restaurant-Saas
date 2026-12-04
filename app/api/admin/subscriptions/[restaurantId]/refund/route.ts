import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { requirePlatformAdmin } from '@/lib/auth/adminRequest';
import { resolveRouteParams } from '@/lib/resolve-route-id';
import {
  adminCancelRefundRequest,
  adminMarkRefundDone,
} from '@/lib/subscription-cancel-refund';

export const runtime = 'nodejs';

type Body = {
  action?: 'done' | 'cancel';
};

/**
 * Admin resolves an owner refund request:
 * - done: mark refunded (clears pending banner in restaurant billing)
 * - cancel: dismiss request so Request refund can appear again
 */
export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ restaurantId: string }> }
) {
  const auth = await requirePlatformAdmin(req);
  if ('error' in auth) return auth.error;

  const { restaurantId } = await resolveRouteParams(ctx.params, [
    'restaurantId',
  ]);

  let body: Body = {};
  try {
    body = (await req.json()) as Body;
  } catch {
    body = {};
  }

  const action = body.action;
  if (action !== 'done' && action !== 'cancel') {
    return NextResponse.json(
      { error: 'action must be "done" or "cancel"' },
      { status: 400 }
    );
  }

  try {
    const subscription =
      action === 'done'
        ? await adminMarkRefundDone(restaurantId)
        : await adminCancelRefundRequest(restaurantId);

    return NextResponse.json({
      data: {
        action,
        restaurantId,
        refundRequestedAt:
          subscription.refundRequestedAt?.toISOString() ?? null,
        refundedAt: subscription.refundedAt?.toISOString() ?? null,
        refundAmount:
          subscription.refundAmount != null
            ? Number(subscription.refundAmount)
            : null,
        refundCurrency: subscription.refundCurrency ?? null,
        message:
          action === 'done'
            ? 'Refund marked done. Restaurant billing pending message cleared.'
            : 'Refund request canceled. Restaurant can request refund again if eligible.',
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Could not update refund';
    const client = new Set([
      'No subscription found',
      'No pending refund request',
      'Already refunded',
      'No refund request to cancel',
      'Refund already completed',
    ]);
    const status = client.has(msg) ? 400 : 500;
    if (status === 500) console.error('Admin refund action failed:', e);
    return NextResponse.json({ error: msg }, { status });
  }
}
