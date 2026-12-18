import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { OrderSourceType } from '@prisma/client';

import { db } from '@/lib/db';
import { orderItemDisplayName } from '@/lib/orders/order-item-name';
import { resolveRouteId } from '@/lib/resolve-route-id';
import { tableOrderDisplayStatus } from '@/lib/table-guest-status';

export async function GET(req: NextRequest) {
  const orderId = resolveRouteId(req.nextUrl.searchParams.get('orderId'));
  if (!orderId) {
    return NextResponse.json({ error: 'Missing orderId' }, { status: 400 });
  }

  const order = await db.order.findFirst({
    where: {
      OR: [{ id: orderId }, { shortOrderId: orderId.toUpperCase() }],
      sourceType: OrderSourceType.KIOSK,
    },
    select: {
      id: true,
      shortOrderId: true,
      ticketNumber: true,
      status: true,
      total: true,
      taxAmount: true,
      discountAmount: true,
      address: true,
      tableLabel: true,
      servedAt: true,
      diningTableId: true,
      cutleryRequested: true,
      customerComment: true,
      diningTable: { select: { name: true } },
      branch: { select: { name: true } },
      kitchenTickets: {
        where: { status: { notIn: ['canceled', 'cancelled'] } },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { status: true, updatedAt: true },
      },
      createdAt: true,
      updatedAt: true,
      customer: {
        select: { id: true, name: true, phone: true, email: true },
      },
      payments: {
        orderBy: { createdAt: 'desc' },
        select: { id: true, amount: true, status: true, method: true, createdAt: true },
      },
      items: {
        select: {
          id: true,
          quantity: true,
          price: true,
          productName: true,
          menuItem: { select: { name: true } },
          modifiers: {
            select: {
              id: true,
              name: true,
              quantity: true,
              unitPrice: true,
              menuItemId: true,
              groupName: true,
            },
          },
        },
      },
    },
  });

  if (!order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  const kitchenSent = order.kitchenTickets.length > 0;
  const kitchenStatus = order.kitchenTickets[0]?.status ?? null;
  const displayStatus = tableOrderDisplayStatus({
    orderStatus: order.status,
    kitchenStatus,
    kitchenSent,
    servedAt: order.servedAt,
  });

  return NextResponse.json({
    data: {
      id: order.id,
      shortOrderId: order.shortOrderId,
      ticketNumber: order.ticketNumber,
      status: order.status,
      displayStatus,
      kitchenStatus,
      servedAt: order.servedAt?.toISOString() ?? null,
      diningTableId: order.diningTableId,
      total: order.total,
      taxAmount: order.taxAmount,
      discountAmount: order.discountAmount,
      branchName: order.branch?.name ?? null,
      address: order.address,
      tableLabel: order.tableLabel,
      tableName: order.diningTable?.name ?? order.tableLabel,
      cutleryRequested: order.cutleryRequested,
      customerComment: order.customerComment,
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
      customer: order.customer,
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
        modifiers: it.modifiers.map((m) => ({
          id: m.id,
          name: m.name,
          quantity: m.quantity,
          unitPrice: m.unitPrice,
          menuItemId: m.menuItemId,
          groupName: m.groupName,
        })),
      })),
    },
  });
}
