import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { db } from '@/lib/db';
import { getRestaurantIdForRequest } from '@/lib/restaurant-owner';
import { publishOrderLifecycleUpdate } from '@/lib/realtime/publish';

const bodySchema = z.object({
  orderId: z.string().uuid(),
});

/** Staff marks a table order as served to the guest (after kitchen ready). */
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

    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const order = await db.order.findFirst({
      where: {
        id: parsed.data.orderId,
        restaurantId: auth.restaurantId,
        diningTableId: { not: null },
      },
      select: {
        id: true,
        branchId: true,
        status: true,
        servedAt: true,
        kitchenTickets: {
          where: { status: { notIn: ['canceled', 'cancelled'] } },
          select: { status: true },
          take: 3,
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const status = String(order.status ?? '').toLowerCase();
    if (
      status === 'canceled' ||
      status === 'cancelled' ||
      status === 'failed'
    ) {
      return NextResponse.json(
        { error: 'Order is canceled' },
        { status: 409 }
      );
    }

    if (order.servedAt) {
      return NextResponse.json({ ok: true, alreadyServed: true });
    }

    const kitchenReady = order.kitchenTickets.some((t) => {
      const s = String(t.status).toLowerCase();
      return s === 'completed' || s === 'ready' || s === 'complete';
    });
    if (!kitchenReady) {
      return NextResponse.json(
        { error: 'Kitchen must finish this order before marking served.' },
        { status: 409 }
      );
    }

    await db.order.update({
      where: { id: order.id },
      data: { servedAt: new Date() },
    });

    publishOrderLifecycleUpdate({
      restaurantId: auth.restaurantId,
      branchId: order.branchId,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('table-orders mark-served POST', e);
    return NextResponse.json(
      { error: 'Failed to mark served' },
      { status: 500 }
    );
  }
}
