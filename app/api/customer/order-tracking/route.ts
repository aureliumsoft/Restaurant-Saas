import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { db } from '@/lib/db';
import { customerDeliveryStatusLabel } from '@/lib/delivery/customer-status';
import { orderItemDisplayName } from '@/lib/orders/order-item-name';
import { resolveRouteId } from '@/lib/resolve-route-id';

export async function GET(req: NextRequest) {
  const orderId = resolveRouteId(req.nextUrl.searchParams.get('orderId'));
  const restaurantSlug = req.nextUrl.searchParams.get('restaurantSlug')?.trim();
  if (!orderId) {
    return NextResponse.json({ error: 'Missing orderId' }, { status: 400 });
  }

  const baseSelect = {
    id: true,
    shortOrderId: true,
    ticketNumber: true,
    status: true,
    total: true,
    orderScheduleAt: true,
    orderScheduleSlot: true,
    address: true,
    createdAt: true,
    updatedAt: true,
    payments: {
      orderBy: { createdAt: 'desc' as const },
      select: { id: true, amount: true, status: true, method: true, createdAt: true },
    },
    kitchenTickets: {
      orderBy: { createdAt: 'desc' as const },
      take: 1,
      select: { status: true },
    },
    branch: {
      select: { name: true },
    },
    delivery: { select: { status: true } },
    items: {
      select: {
        id: true,
        quantity: true,
        price: true,
        productName: true,
        menuItem: { select: { name: true } },
      },
    },
  };

  const order = await db.order.findFirst({
    where: restaurantSlug
      ? {
          OR: [{ id: orderId }, { shortOrderId: orderId.toUpperCase() }],
          restaurant: { slug: restaurantSlug },
        }
      : { OR: [{ id: orderId }, { shortOrderId: orderId.toUpperCase() }] },
    select: baseSelect,
  });

  if (!order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  const fulfillment = order.delivery
    ? 'delivery'
    : typeof order.address === 'string' &&
        order.address.includes('Fulfillment: Delivery')
      ? 'delivery'
      : 'pickUp';

  return NextResponse.json({
    data: {
      id: order.id,
      shortOrderId: order.shortOrderId,
      ticketNumber: order.ticketNumber,
      status: customerDeliveryStatusLabel(order.status, order.delivery?.status),
      statusCode: order.status,
      kitchenStatus: order.kitchenTickets[0]?.status ?? order.status,
      fulfillment,
      total: order.total,
      promisedAt: order.orderScheduleAt?.toISOString() ?? null,
      promisedSlot: order.orderScheduleSlot,
      branchName: order.branch?.name ?? null,
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
      payment: order.payments[0]
        ? {
            ...order.payments[0],
            createdAt: order.payments[0].createdAt.toISOString(),
          }
        : null,
      items: order.items.map((it) => ({
        id: it.id,
        quantity: it.quantity,
        price: it.price,
        name: orderItemDisplayName(it),
      })),
    },
  });
}
