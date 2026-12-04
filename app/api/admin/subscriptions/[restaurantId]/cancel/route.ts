import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { requirePlatformAdmin } from '@/lib/auth/adminRequest';
import { resolveRouteParams } from '@/lib/resolve-route-id';
import { cancelRestaurantSubscription } from '@/lib/subscription-cancel-refund';

export const runtime = 'nodejs';

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ restaurantId: string }> }
) {
  const auth = await requirePlatformAdmin(req);
  if ('error' in auth) return auth.error;

  const { restaurantId } = await resolveRouteParams(ctx.params, [
    'restaurantId',
  ]);

  try {
    const result = await cancelRestaurantSubscription(restaurantId, {
      source: 'admin',
    });
    return NextResponse.json({
      data: {
        status: result.subscription.status,
        autoRenew: result.subscription.autoRenew,
        cancelRequestedAt:
          result.subscription.cancelRequestedAt?.toISOString() ?? null,
        currentPeriodEnd:
          result.subscription.currentPeriodEnd?.toISOString() ?? null,
        accessEndsAt: result.accessEndsAt.toISOString(),
        message: result.paypalMessage,
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Could not cancel subscription';
    const status =
      msg === 'Subscription cannot be canceled' ||
      msg === 'No subscription found'
        ? 400
        : 500;
    if (status === 500) console.error('Admin billing cancel failed:', e);
    return NextResponse.json({ error: msg }, { status });
  }
}
