import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { z } from 'zod';

import { db } from '@/lib/db';
import { releaseDiningTableIfIdle } from '@/lib/dining-table-status';
import { getOpenPosShift } from '@/lib/pos-shift';
import { isDineInPayBeforeKitchen } from '@/lib/restaurant-dine-in-payment';
import {
  parseRestaurantFulfillmentSettings,
  RESTAURANT_FULFILLMENT_SETTINGS_DB_SELECT,
} from '@/lib/restaurant-fulfillment-settings';
import { getRestaurantIdForRequest } from '@/lib/restaurant-owner';
import { publishOrderLifecycleUpdate } from '@/lib/realtime/publish';

const paySchema = z.object({
  diningTableId: z.string().uuid(),
  paid: z.number().min(0),
  method: z.string().min(1).max(100).optional(),
  /** Explicit unpaid ticket ids from the POS dialog — prevents under/over settle races. */
  orderIds: z.array(z.string().uuid()).min(1).max(50).optional(),
});

/**
 * Complete payment for pending table-linked orders on a dining table.
 * Ends the open check; a new place on that table starts a new card.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await getRestaurantIdForRequest(req, {
      moduleKey: 'pos',
      action: 'edit',
    });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    let json: unknown;
    try {
      json = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    const parsed = paySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { diningTableId, paid, method, orderIds } = parsed.data;
    const methodLabel = method?.trim() || 'Cash';
    const requestedIds = orderIds ? [...new Set(orderIds)] : null;

    const fulfillmentRow = await db.restaurant.findUnique({
      where: { id: auth.restaurantId },
      select: {
        ...RESTAURANT_FULFILLMENT_SETTINGS_DB_SELECT,
        dineInPaymentTiming: true,
      },
    });
    const fulfillmentSettings = parseRestaurantFulfillmentSettings(
      fulfillmentRow
    );
    const payBeforeKitchen = isDineInPayBeforeKitchen(
      fulfillmentRow?.dineInPaymentTiming
    );
    if (!fulfillmentSettings.dineInEnabled) {
      return NextResponse.json(
        { error: 'Dine-in is not enabled for this restaurant' },
        { status: 403 }
      );
    }
    if (
      methodLabel.toLowerCase().includes('card') &&
      !fulfillmentSettings.cardPaymentsEnabled
    ) {
      return NextResponse.json(
        { error: 'Card payments are not enabled for this restaurant' },
        { status: 403 }
      );
    }

    const orders = await db.order.findMany({
      where: {
        restaurantId: auth.restaurantId,
        diningTableId,
        status: {
          notIn: ['canceled', 'cancelled', 'failed', 'cancel'],
        },
        ...(requestedIds ? { id: { in: requestedIds } } : {}),
        payments: {
          some: {
            status: { equals: 'pending', mode: 'insensitive' },
          },
        },
      },
      select: {
        id: true,
        total: true,
        branchId: true,
        shortOrderId: true,
        ticketNumber: true,
        payments: {
          where: {
            status: { equals: 'pending', mode: 'insensitive' },
          },
          select: { id: true },
        },
        kitchenTickets: {
          where: {
            status: { notIn: ['canceled', 'cancelled'] },
          },
          select: { id: true, status: true },
        },
      },
    });

    if (orders.length === 0) {
      return NextResponse.json(
        { error: 'No open unpaid orders for this table.' },
        { status: 404 }
      );
    }

    if (requestedIds && orders.length !== requestedIds.length) {
      return NextResponse.json(
        {
          error:
            'Some selected tickets are no longer unpaid. Refresh Table orders and try again.',
          foundOrderIds: orders.map((o) => o.id),
        },
        { status: 409 }
      );
    }

    const notInKitchen = orders.filter((o) => o.kitchenTickets.length === 0);
    if (notInKitchen.length > 0) {
      const labels = notInKitchen
        .map((o) =>
          o.ticketNumber != null
            ? `#${String(o.ticketNumber).padStart(2, '0')}`
            : o.shortOrderId
        )
        .join(', ');
      return NextResponse.json(
        {
          error: `Send all tickets to kitchen before payment. Still held: ${labels}`,
          heldOrderIds: notInKitchen.map((o) => o.id),
        },
        { status: 400 }
      );
    }

    if (!payBeforeKitchen) {
      const stillCooking = orders.filter((o) =>
        o.kitchenTickets.some((t) => {
          const s = String(t.status ?? '').toLowerCase();
          return s === 'pending' || s === 'making';
        })
      );
      if (stillCooking.length > 0) {
        return NextResponse.json(
          {
            error:
              'Kitchen must finish these tickets before payment can be collected.',
            cookingOrderIds: stillCooking.map((o) => o.id),
          },
          { status: 400 }
        );
      }
    }

    const totalDue = orders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    if (paid + 0.001 < totalDue) {
      return NextResponse.json(
        { error: 'Paid amount is less than the table total.' },
        { status: 400 }
      );
    }

    const branchId = orders[0]?.branchId ?? null;
    const openShift = await getOpenPosShift({
      restaurantId: auth.restaurantId,
      branchId,
    });
    if (!openShift) {
      return NextResponse.json(
        { error: 'Start a new shift before recording table payments.' },
        { status: 409 }
      );
    }

    const paymentRows = orders.flatMap((order) =>
      order.payments.map((payment) => ({
        id: payment.id,
        total: Number(order.total) || 0,
      }))
    );
    await db.$transaction(async (tx) => {
      if (paymentRows.length > 0) {
        const values = Prisma.join(
          paymentRows.map(
            (row) => Prisma.sql`(${row.id}, ${row.total}::double precision)`
          )
        );
        await tx.$executeRaw(Prisma.sql`
          UPDATE "Payment" AS p
          SET status = 'completed',
              method = ${methodLabel},
              amount = v.total,
              "updatedAt" = CURRENT_TIMESTAMP
          FROM (VALUES ${values}) AS v(id, total)
          WHERE p.id = v.id
        `);
      }
      await tx.order.updateMany({
        where: { id: { in: orders.map((order) => order.id) } },
        data: {
          posShiftId: openShift.id,
          status: 'completed',
        },
      });
      await tx.tableServiceRequest.updateMany({
        where: {
          restaurantId: auth.restaurantId,
          diningTableId,
          type: 'BILL',
          status: { in: ['OPEN', 'ACKED'] },
        },
        data: {
          status: 'CLOSED',
          resolvedAt: new Date(),
          resolvedByUserId: auth.userId,
        },
      });
      await releaseDiningTableIfIdle(tx, diningTableId);
    });

    const remainingUnpaid = await db.order.count({
      where: {
        restaurantId: auth.restaurantId,
        diningTableId,
        status: {
          notIn: ['canceled', 'cancelled', 'failed', 'cancel'],
        },
        payments: {
          some: {
            status: { equals: 'pending', mode: 'insensitive' },
          },
        },
      },
    });

    publishOrderLifecycleUpdate({
      restaurantId: auth.restaurantId,
      branchId,
      exclude: ['kiosk.pending_cash', 'dashboard.analytics'],
    });

    return NextResponse.json({
      data: {
        diningTableId,
        orderIds: orders.map((o) => o.id),
        ticketCount: orders.length,
        totalDue,
        paid,
        change: Math.max(0, paid - totalDue),
        paymentStatus: 'completed',
        remainingUnpaidCount: remainingUnpaid,
        tableCleared: remainingUnpaid === 0,
      },
    });
  } catch (e) {
    console.error('table-orders pay POST', e);
    return NextResponse.json(
      { error: 'Failed to complete table payment' },
      { status: 500 }
    );
  }
}
