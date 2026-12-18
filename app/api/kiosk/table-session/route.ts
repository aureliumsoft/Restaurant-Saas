import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { validateBranchForRestaurant } from '@/lib/branch/branch-scope';
import { db } from '@/lib/db';
import { findDiningTableForBranch } from '@/lib/dining-tables-query';
import { orderItemDisplayName } from '@/lib/orders/order-item-name';
import { parseDineInPaymentTiming } from '@/lib/restaurant-dine-in-payment';
import { resolveRouteId } from '@/lib/resolve-route-id';
import { tableOrderDisplayStatus } from '@/lib/table-guest-status';

/**
 * Guest table QR session: table label, payment timing, orders, open requests.
 * Query: restaurantSlug, tableId, branchId?
 */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const restaurantSlug = (sp.get('restaurantSlug') ?? '').trim();
    const tableId = resolveRouteId(sp.get('tableId'));
    const branchIdRaw = resolveRouteId(sp.get('branchId'));

    if (!restaurantSlug || !tableId) {
      return NextResponse.json(
        { error: 'restaurantSlug and tableId are required' },
        { status: 400 }
      );
    }

    const restaurant = await db.restaurant.findUnique({
      where: { slug: restaurantSlug },
      select: {
        id: true,
        slug: true,
        dineInEnabled: true,
        dineInPaymentTiming: true,
      },
    });
    if (!restaurant || !restaurant.dineInEnabled) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    let branchId: string | null = null;
    if (branchIdRaw) {
      const ok = await validateBranchForRestaurant(
        branchIdRaw,
        restaurant.id
      );
      if (!ok) {
        return NextResponse.json({ error: 'Invalid branch' }, { status: 400 });
      }
      branchId = branchIdRaw;
    }

    const table = await findDiningTableForBranch(
      tableId,
      restaurant.id,
      branchId
    );
    if (!table) {
      return NextResponse.json({ error: 'Table not found' }, { status: 404 });
    }

    const tableMeta = await db.diningTable.findUnique({
      where: { id: table.id },
      select: { branchId: true },
    });

    const timing = parseDineInPaymentTiming(restaurant.dineInPaymentTiming);

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const orders = await db.order.findMany({
      where: {
        restaurantId: restaurant.id,
        diningTableId: table.id,
        createdAt: { gte: since },
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 50,
      select: {
        id: true,
        shortOrderId: true,
        ticketNumber: true,
        status: true,
        total: true,
        servedAt: true,
        createdAt: true,
        sourceType: true,
        items: {
          select: {
            quantity: true,
            productName: true,
            menuItem: { select: { name: true } },
          },
        },
        payments: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { status: true, method: true, amount: true },
        },
        kitchenTickets: {
          where: { status: { notIn: ['canceled', 'cancelled'] } },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { status: true },
        },
      },
    });

    const requests = await db.tableServiceRequest.findMany({
      where: {
        restaurantId: restaurant.id,
        diningTableId: table.id,
        status: { in: ['OPEN', 'ACKED'] },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        type: true,
        status: true,
        message: true,
        createdAt: true,
      },
    });

    const orderRows = orders.map((o) => {
      const kitchenSent = o.kitchenTickets.length > 0;
      const kitchenStatus = o.kitchenTickets[0]?.status ?? null;
      const displayStatus = tableOrderDisplayStatus({
        orderStatus: o.status,
        kitchenStatus,
        kitchenSent,
        servedAt: o.servedAt,
      });
      const paymentStatus = o.payments[0]?.status ?? 'pending';
      return {
        id: o.id,
        shortOrderId: o.shortOrderId,
        ticketNumber: o.ticketNumber,
        status: o.status,
        displayStatus,
        total: Number(o.total) || 0,
        paymentStatus,
        paymentMethod: o.payments[0]?.method ?? null,
        sourceType: String(o.sourceType),
        createdAt: o.createdAt.toISOString(),
        servedAt: o.servedAt?.toISOString() ?? null,
        itemCount: o.items.reduce((s, it) => s + it.quantity, 0),
        items: o.items.map((it) => ({
          quantity: it.quantity,
          name: orderItemDisplayName(it),
        })),
      };
    });

    const unpaidTotal = orderRows
      .filter((o) => {
        const s = String(o.paymentStatus).toLowerCase();
        return (
          o.displayStatus !== 'canceled' &&
          (s === 'pending' || s === 'pedding')
        );
      })
      .reduce((sum, o) => sum + o.total, 0);

    return NextResponse.json({
      data: {
        table: {
          id: table.id,
          name: table.name,
          status: table.status,
          branchId: tableMeta?.branchId ?? branchId,
        },
        restaurantSlug: restaurant.slug,
        dineInPaymentTiming: timing,
        unpaidTotal,
        canRequestBill: timing === 'ON_LEAVE' && unpaidTotal > 0,
        orders: orderRows,
        requests: requests.map((r) => ({
          id: r.id,
          type: r.type,
          status: r.status,
          message: r.message,
          createdAt: r.createdAt.toISOString(),
        })),
      },
    });
  } catch (e) {
    console.error('kiosk table-session GET', e);
    return NextResponse.json(
      { error: 'Failed to load table session' },
      { status: 500 }
    );
  }
}
