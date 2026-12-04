import { NextResponse } from 'next/server';

import { requireRestaurantSession } from '@/lib/restaurant/require-session';
import { cancelRestaurantSubscription } from '@/lib/subscription-cancel-refund';

export const runtime = 'nodejs';

export async function POST() {
  const session = await requireRestaurantSession();
  if (!session.ok) return session.response;

  try {
    const result = await cancelRestaurantSubscription(
      session.ctx.restaurant.id
    );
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
    if (status === 500) console.error('Billing cancel failed:', e);
    return NextResponse.json({ error: msg }, { status });
  }
}
