import { DeliveryStatus } from '@prisma/client';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import {
  activeBranchWhere,
  getBranchScopeFromRequest,
} from '@/lib/branch/branch-scope';
import { db } from '@/lib/db';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';

const OPEN: DeliveryStatus[] = [
  DeliveryStatus.READY,
  DeliveryStatus.ASSIGNED,
  DeliveryStatus.PICKED_UP,
];

export async function GET(req: NextRequest) {
  const session = await requireRestaurantSession({
    moduleKey: 'delivery',
    action: 'access',
  });
  if (!session.ok) return session.response;
  const restaurantId = session.ctx.restaurant.id;
  const branchWhere = activeBranchWhere(
    await getBranchScopeFromRequest(req, session.ctx.user.id, restaurantId)
  );
  const [deliveries, riders, deliveredCash] = await Promise.all([
    db.delivery.findMany({
      where: { restaurantId, status: { in: OPEN }, ...branchWhere },
      orderBy: { updatedAt: 'desc' },
      include: {
        order: { select: { shortOrderId: true, total: true, ticketNumber: true } },
        rider: { select: { id: true, legalName: true } },
        branch: { select: { name: true } },
      },
    }),
    db.rider.findMany({
      where: { restaurantId, isActive: true, onShift: true },
      orderBy: { legalName: 'asc' },
      select: { id: true, legalName: true, phone: true },
    }),
    db.delivery.findMany({
      where: {
        restaurantId,
        status: DeliveryStatus.DELIVERED,
        cashDue: { gt: 0 },
        ...branchWhere,
      },
      orderBy: { closedAt: 'desc' },
      take: 50,
      include: {
        order: { select: { shortOrderId: true } },
      },
    }),
  ]);
  const shortCash = deliveredCash.filter(
    (row) => (row.cashCollected ?? 0) + 0.009 < row.cashDue
  );
  return NextResponse.json({
    data: {
      riders,
      deliveries: deliveries.map((row) => ({
        id: row.id,
        status: row.status,
        customerName: row.customerName,
        customerPhone: row.customerPhone,
        addressLine: row.addressLine,
        distanceKm: row.distanceKm,
        cashDue: row.cashDue,
        branchName: row.branch?.name ?? null,
        shortOrderId: row.order.shortOrderId,
        ticketNumber: row.order.ticketNumber,
        total: row.order.total,
        rider: row.rider,
      })),
      shortCash: shortCash.map((row) => ({
        id: row.id,
        shortOrderId: row.order.shortOrderId,
        customerName: row.customerName,
        cashDue: row.cashDue,
        cashCollected: row.cashCollected ?? 0,
      })),
    },
  });
}
