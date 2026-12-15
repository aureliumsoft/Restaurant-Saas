import { DeliveryStatus } from '@prisma/client';
import { NextResponse } from 'next/server';

import { roundKm, summarizeRiderPay } from '@/lib/delivery/service';
import { db } from '@/lib/db';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';
import { resolveRouteParams } from '@/lib/resolve-route-id';

export async function GET(
  req: Request,
  ctx: { params: Promise<{ riderId: string }> }
) {
  const session = await requireRestaurantSession({
    moduleKey: 'delivery',
    action: 'access',
  });
  if (!session.ok) return session.response;
  const { riderId } = await resolveRouteParams(ctx.params, ['riderId']);
  if (!riderId) {
    return NextResponse.json({ error: 'Missing rider' }, { status: 400 });
  }
  const url = new URL(req.url);
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const fromDate = from ? new Date(from) : null;
  const toDate = to ? new Date(to) : null;
  if ((fromDate && Number.isNaN(fromDate.getTime())) || (toDate && Number.isNaN(toDate.getTime()))) {
    return NextResponse.json({ error: 'Invalid date range' }, { status: 400 });
  }

  const rider = await db.rider.findFirst({
    where: { id: riderId, restaurantId: session.ctx.restaurant.id },
    include: {
      employee: { select: { user: { select: { name: true } } } },
    },
  });
  if (!rider) {
    return NextResponse.json({ error: 'Rider not found' }, { status: 404 });
  }

  const closedFilter =
    fromDate || toDate
      ? {
          closedAt: {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          },
        }
      : {};

  const [trips, payments, openBalance] = await Promise.all([
    db.delivery.findMany({
      where: {
        riderId: rider.id,
        status: DeliveryStatus.DELIVERED,
        ...closedFilter,
      },
      orderBy: { closedAt: 'desc' },
      include: { order: { select: { shortOrderId: true } } },
    }),
    db.riderPayment.findMany({
      where: {
        riderId: rider.id,
        ...(fromDate || toDate
          ? {
              paidAt: {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
              },
            }
          : {}),
      },
      orderBy: { paidAt: 'desc' },
    }),
    db.delivery.findMany({
      where: { riderId: rider.id, status: DeliveryStatus.DELIVERED },
      select: { payAmount: true, amountSettled: true, status: true },
    }),
  ]);

  return NextResponse.json({
    data: {
      rider: {
        id: rider.id,
        legalName: rider.legalName,
        idNumber: rider.idNumber,
        staffName: rider.employee.user.name,
      },
      summary: summarizeRiderPay(openBalance),
      rangeSummary: {
        ...summarizeRiderPay(trips),
        deliveredCount: trips.length,
        totalKm: roundKm(
          trips.reduce((sum, trip) => sum + (trip.distanceKm ?? 0), 0)
        ),
      },
      trips: trips.map((trip) => ({
        id: trip.id,
        shortOrderId: trip.order.shortOrderId,
        addressLine: trip.addressLine,
        distanceKm: trip.distanceKm,
        payAmount: trip.payAmount,
        amountSettled: trip.amountSettled,
        closedAt: trip.closedAt?.toISOString() ?? null,
      })),
      payments: payments.map((payment) => ({
        id: payment.id,
        amount: payment.amount,
        paidAt: payment.paidAt.toISOString(),
      })),
    },
  });
}
