import { NextResponse } from 'next/server';

import { getAdminEmails } from '@/lib/auth/admin';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';
import { refundYearlySubscription } from '@/lib/subscription-cancel-refund';

export const runtime = 'nodejs';

export async function POST() {
  const session = await requireRestaurantSession();
  if (!session.ok) return session.response;

  const restaurantId = session.ctx.restaurant.id;
  const restaurantName = session.ctx.restaurant.name ?? restaurantId;
  const ownerEmail = session.ctx.user.email;

  try {
    const result = await refundYearlySubscription(restaurantId, {
      restaurantName,
      ownerEmail,
      adminRecipients: getAdminEmails(),
    });
    return NextResponse.json({
      data: {
        refundAmount: result.refundAmount,
        currency: result.currency,
        monthsRemaining: result.monthsRemaining,
        refundRequestedAt:
          result.subscription.refundRequestedAt?.toISOString() ?? null,
        refundedAt: result.subscription.refundedAt?.toISOString() ?? null,
        expectedRefundBy: result.expectedRefundBy.toISOString(),
        accessEndsAt: result.accessEndsAt?.toISOString() ?? null,
        emailSent: result.emailSent,
        paypalRefundId: result.paypalRefundId,
        message: `Refund request submitted for ${result.currency} ${result.refundAmount.toFixed(2)} (${result.monthsRemaining} unused month(s)). Expected by ${result.expectedRefundBy.toISOString().slice(0, 10)}.`,
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Could not process refund';
    const clientErrors = new Set([
      'Already refunded',
      'Refund already requested',
      'Refund is not available for this subscription',
      'No subscription found',
    ]);
    const status = clientErrors.has(msg) ? 400 : 500;
    if (status === 500) console.error('Billing refund failed:', e);
    return NextResponse.json({ error: msg }, { status });
  }
}
