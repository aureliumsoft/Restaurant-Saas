import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { requirePlatformAdmin } from '@/lib/auth/adminRequest';
import { db } from '@/lib/db';
import { expectedRefundByDate } from '@/lib/subscription-cancel-refund';

export const runtime = 'nodejs';

/** Pending owner refund requests for admin triage. */
export async function GET(req: NextRequest) {
  const auth = await requirePlatformAdmin(req);
  if ('error' in auth) return auth.error;

  try {
    const rows = await db.restaurantSubscription.findMany({
      where: {
        refundRequestedAt: { not: null },
        refundedAt: null,
      },
      orderBy: { refundRequestedAt: 'asc' },
      select: {
        restaurantId: true,
        plan: true,
        billingInterval: true,
        status: true,
        currentPeriodEnd: true,
        cancelRequestedAt: true,
        refundRequestedAt: true,
        refundAmount: true,
        refundCurrency: true,
        restaurant: {
          select: {
            id: true,
            name: true,
            slug: true,
            owner: {
              select: { email: true, name: true },
            },
          },
        },
      },
    });

    return NextResponse.json({
      data: rows.map((row) => {
        const accessEndsAt = row.currentPeriodEnd;
        return {
          restaurantId: row.restaurantId,
          restaurantName: row.restaurant.name,
          restaurantSlug: row.restaurant.slug,
          ownerEmail: row.restaurant.owner?.email ?? null,
          ownerName: row.restaurant.owner?.name ?? null,
          plan: row.plan,
          billingInterval: row.billingInterval,
          status: row.status,
          cancelRequestedAt: row.cancelRequestedAt?.toISOString() ?? null,
          refundRequestedAt: row.refundRequestedAt?.toISOString() ?? null,
          refundAmount:
            row.refundAmount != null ? Number(row.refundAmount) : null,
          refundCurrency: row.refundCurrency ?? null,
          accessEndsAt: accessEndsAt?.toISOString() ?? null,
          expectedRefundBy: expectedRefundByDate(accessEndsAt).toISOString(),
        };
      }),
    });
  } catch (e) {
    console.error('Admin refunds list failed:', e);
    return NextResponse.json(
      { error: 'Failed to load refund requests' },
      { status: 500 }
    );
  }
}
