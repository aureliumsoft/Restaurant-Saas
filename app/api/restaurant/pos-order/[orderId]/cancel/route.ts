import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { OrderSourceType } from '@prisma/client';

import { db } from '@/lib/db';
import { releaseDiningTableIfIdle } from '@/lib/dining-table-status';
import { cancelOrderPayments } from '@/lib/order-payment';
import { getRestaurantIdForRequest } from '@/lib/restaurant-owner';
import { publishOrderLifecycleUpdate } from '@/lib/realtime/publish';
import { cancelOpenDelivery } from '@/lib/delivery/service';
import { resolveRouteParams } from '@/lib/resolve-route-id';

export async function PATCH(
  _req: NextRequest,
  ctx: { params: Promise<{ orderId: string }> }
) {
  try {
    const auth = await getRestaurantIdForRequest(_req, {
      moduleKey: 'pos',
      action: 'edit',
    });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { orderId } = await resolveRouteParams(ctx.params, ['orderId']);
    if (!orderId) {
      return NextResponse.json({ error: 'Missing order id' }, { status: 400 });
    }

    const order = await db.order.findFirst({
      where: {
        id: orderId,
        restaurantId: auth.restaurantId,
      },
      select: {
        id: true,
        status: true,
        branchId: true,
        diningTableId: true,
        kitchenTickets: {
          where: { status: { in: ['pending', 'making'] } },
          select: { id: true },
          take: 1,
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const status = String(order.status ?? '').toLowerCase();
    if (
      status === 'completed' ||
      status === 'delivered' ||
      status === 'failed' ||
      status === 'canceled' ||
      status === 'cancelled'
    ) {
      return NextResponse.json(
        { error: `Order is already ${status}` },
        { status: 409 }
      );
    }

    await db.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: order.id },
        data: { status: 'canceled' },
      });
      await cancelOpenDelivery(tx, order.id, auth.userId);
      await cancelOrderPayments(tx, order.id);
      await tx.kitchenTicket.updateMany({
        where: {
          orderId: order.id,
          status: { in: ['pending', 'making'] },
        },
        data: { status: 'canceled' },
      });
      await releaseDiningTableIfIdle(tx, order.diningTableId);
    });

    publishOrderLifecycleUpdate({
      restaurantId: auth.restaurantId,
      branchId: order.branchId,
    });

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (e) {
    console.error('pos order cancel', e);
    return NextResponse.json({ error: 'Failed to cancel order' }, { status: 500 });
  }
}
