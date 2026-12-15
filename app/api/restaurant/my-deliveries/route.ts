import { DeliveryStatus } from '@prisma/client';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import {
  activeBranchWhere,
  getBranchScopeFromRequest,
} from '@/lib/branch/branch-scope';
import { db } from '@/lib/db';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';

export async function GET(req: NextRequest) {
  const session = await requireRestaurantSession({
    moduleKey: 'delivery',
    action: 'access',
  });
  if (!session.ok) return session.response;
  const rider = await db.rider.findFirst({
    where: {
      restaurantId: session.ctx.restaurant.id,
      isActive: true,
      employee: { userId: session.ctx.user.id },
    },
    select: { id: true, legalName: true, onShift: true },
  });
  if (!rider) {
    return NextResponse.json({ data: { rider: null, deliveries: [] } });
  }
  const branchWhere = activeBranchWhere(
    await getBranchScopeFromRequest(
      req,
      session.ctx.user.id,
      session.ctx.restaurant.id
    )
  );
  const deliveries = await db.delivery.findMany({
    where: {
      riderId: rider.id,
      status: { in: [DeliveryStatus.ASSIGNED, DeliveryStatus.PICKED_UP] },
      ...branchWhere,
    },
    orderBy: { assignedAt: 'asc' },
    include: {
      order: { select: { shortOrderId: true, total: true, ticketNumber: true } },
    },
  });
  return NextResponse.json({
    data: {
      rider,
      deliveries: deliveries.map((row) => ({
        id: row.id,
        status: row.status,
        customerName: row.customerName,
        customerPhone: row.customerPhone,
        addressLine: row.addressLine,
        cashDue: row.cashDue,
        distanceKm: row.distanceKm,
        shortOrderId: row.order.shortOrderId,
        ticketNumber: row.order.ticketNumber,
        total: row.order.total,
      })),
    },
  });
}
