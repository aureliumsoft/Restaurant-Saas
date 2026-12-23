import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { db } from '@/lib/db';
import { orderItemDisplayName } from '@/lib/orders/order-item-name';
import { getRestaurantIdForRequest } from '@/lib/restaurant-owner';

const CANCELED_STATUSES = ['canceled', 'cancelled', 'failed', 'cancel'];

const querySchema = z.object({
  diningTableId: z.string().uuid(),
});

/**
 * Unpaid bill summary for a dining table (used by POS "Print Bill" on bill requests).
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await getRestaurantIdForRequest(req, {
      moduleKey: 'pos',
      action: 'access',
    });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const parsed = querySchema.safeParse({
      diningTableId: req.nextUrl.searchParams.get('diningTableId') ?? '',
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Valid diningTableId is required' },
        { status: 400 }
      );
    }

    const { diningTableId } = parsed.data;

    const table = await db.diningTable.findFirst({
      where: {
        id: diningTableId,
        restaurantId: auth.restaurantId,
      },
      select: { id: true, name: true },
    });
    if (!table) {
      return NextResponse.json({ error: 'Table not found' }, { status: 404 });
    }

    const orders = await db.order.findMany({
      where: {
        restaurantId: auth.restaurantId,
        diningTableId,
        status: { notIn: CANCELED_STATUSES },
        OR: [
          {
            payments: {
              some: {
                status: { equals: 'pending', mode: 'insensitive' },
              },
            },
          },
          {
            payments: { none: {} },
          },
        ],
      },
      orderBy: [{ createdAt: 'asc' }],
      select: {
        id: true,
        shortOrderId: true,
        ticketNumber: true,
        total: true,
        taxAmount: true,
        discountAmount: true,
        serviceChargeAmount: true,
        tableLabel: true,
        createdAt: true,
        customer: { select: { name: true, phone: true } },
        items: {
          orderBy: { createdAt: 'asc' },
          select: {
            quantity: true,
            price: true,
            productName: true,
            menuItem: { select: { name: true } },
            modifiers: {
              orderBy: { sortOrder: 'asc' },
              select: {
                menuItemId: true,
                name: true,
                groupName: true,
                unitPrice: true,
                quantity: true,
              },
            },
          },
        },
        payments: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { status: true },
        },
      },
    });

    const unpaidOrders = orders.filter((order) => {
      const s = String(order.payments[0]?.status ?? 'pending')
        .trim()
        .toLowerCase();
      return s === 'pending' || s === 'pedding' || s === '';
    });

    let subtotal = 0;
    let serviceChargeAmount = 0;
    let taxAmount = 0;
    let discountAmount = 0;
    let grandTotal = 0;

    const formattedOrders = unpaidOrders.map((order) => {
      const orderTax = Number(order.taxAmount) || 0;
      const orderDiscount = Number(order.discountAmount) || 0;
      const orderService = Number(order.serviceChargeAmount) || 0;
      const orderTotal = Number(order.total) || 0;

      const items = order.items.map((item) => {
        const unitPrice = Number(item.price) || 0;
        const lineTotal = unitPrice * item.quantity;
        subtotal += lineTotal;
        return {
          name: orderItemDisplayName(item),
          quantity: item.quantity,
          unitPrice,
          lineTotal,
          modifiers: item.modifiers.map((mod) => ({
            menuItemId: mod.menuItemId,
            name: mod.name,
            groupName: mod.groupName,
            unitPrice: Number(mod.unitPrice) || 0,
            quantity: mod.quantity,
          })),
        };
      });

      serviceChargeAmount += orderService;
      taxAmount += orderTax;
      discountAmount += orderDiscount;
      grandTotal += orderTotal;

      return {
        id: order.id,
        shortOrderId: order.shortOrderId,
        ticketNumber: order.ticketNumber,
        total: orderTotal,
        createdAt: order.createdAt.toISOString(),
        items,
      };
    });

    const lastCustomer =
      [...unpaidOrders].reverse().find((o) => o.customer?.name || o.customer?.phone)
        ?.customer ?? null;

    return NextResponse.json({
      data: {
        diningTableId: table.id,
        tableLabel: table.name,
        customerName: lastCustomer?.name ?? null,
        customerPhone: lastCustomer?.phone ?? null,
        orderCount: formattedOrders.length,
        orderRefs: formattedOrders.map((o) => o.shortOrderId),
        ticketNumbers: formattedOrders
          .map((o) => o.ticketNumber)
          .filter((n): n is number => typeof n === 'number'),
        subtotal,
        serviceChargeAmount,
        taxAmount,
        discountAmount,
        grandTotal,
        orders: formattedOrders,
      },
    });
  } catch (e) {
    console.error('table-orders bill GET', e);
    return NextResponse.json(
      { error: 'Failed to load unpaid table bill' },
      { status: 500 }
    );
  }
}
