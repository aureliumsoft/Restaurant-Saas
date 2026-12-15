import { DeliveryStatus } from '@prisma/client';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import {
  getBranchScopeFromRequest,
  orderBranchWhere,
  validateBranchForRestaurant,
} from '@/lib/branch/branch-scope';
import { loadResolvedBranchTimeZone } from '@/lib/branch-timezone-server';
import { db } from '@/lib/db';
import { getTodayCreatedAtBounds } from '@/lib/sales-order-period';
import { getRestaurantIdForRequest } from '@/lib/restaurant-owner';
import { withUrlIds } from '@/lib/with-url-id';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

export async function GET(req: NextRequest) {
  try {
    const auth = await getRestaurantIdForRequest(req, {
      moduleKey: 'pos',
      action: 'access',
    });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const branchScope = await getBranchScopeFromRequest(
      req,
      auth.userId,
      auth.restaurantId
    );
    const branchIdFromQuery = req.nextUrl.searchParams.get('branchId')?.trim();
    let branchId = branchScope?.activeBranchId ?? null;
    if (branchIdFromQuery) {
      const valid = await validateBranchForRestaurant(
        branchIdFromQuery,
        auth.restaurantId
      );
      if (!valid) {
        return NextResponse.json({ error: 'Invalid branch' }, { status: 400 });
      }
      if (
        branchScope &&
        !branchScope.allowedBranchIds.includes(branchIdFromQuery)
      ) {
        return NextResponse.json(
          { error: 'You do not have access to this branch.' },
          { status: 403 }
        );
      }
      branchId = branchIdFromQuery;
    }

    const limitRaw = Number(req.nextUrl.searchParams.get('limit'));
    const offsetRaw = Number(req.nextUrl.searchParams.get('offset'));
    const limit = Number.isFinite(limitRaw)
      ? Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(limitRaw)))
      : DEFAULT_PAGE_SIZE;
    const offset = Number.isFinite(offsetRaw)
      ? Math.max(0, Math.floor(offsetRaw))
      : 0;

    const tz = await loadResolvedBranchTimeZone(auth.restaurantId, branchId);
    const todayBounds = await getTodayCreatedAtBounds(db, tz);

    const where = {
      restaurantId: auth.restaurantId,
      ...orderBranchWhere(branchId),
      createdAt: todayBounds,
      OR: [
        {
          status: { equals: 'completed', mode: 'insensitive' as const },
          delivery: { is: null },
        },
        {
          delivery: {
            is: {
              status: { in: [DeliveryStatus.READY, DeliveryStatus.ASSIGNED] },
            },
          },
        },
      ],
    };

    if (req.nextUrl.searchParams.get('count') === '1') {
      const count = await db.order.count({ where });
      return NextResponse.json({ count });
    }

    const [orders, total, riders] = await Promise.all([
      db.order.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip: offset,
      take: limit + 1,
      select: {
        id: true,
        shortOrderId: true,
        ticketNumber: true,
        total: true,
        status: true,
        sourceType: true,
        createdAt: true,
        updatedAt: true,
        address: true,
        customer: { select: { name: true, phone: true } },
        items: { select: { quantity: true } },
        payments: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { method: true, amount: true, status: true },
        },
        delivery: {
          select: {
            id: true,
            status: true,
            addressLine: true,
            customerPhone: true,
            rider: { select: { id: true, legalName: true } },
          },
        },
      },
    }),
      db.order.count({ where }),
      db.rider.findMany({
        where: {
          restaurantId: auth.restaurantId,
          isActive: true,
          onShift: true,
        },
        orderBy: { legalName: 'asc' },
        select: { id: true, legalName: true },
      }),
    ]);

    const hasMore = orders.length > limit;
    const page = hasMore ? orders.slice(0, limit) : orders;

    const data = page.map((order) => ({
      id: order.id,
      shortOrderId: order.shortOrderId,
      ticketNumber: order.ticketNumber,
      total: Number(order.total) || 0,
      status: order.status,
      sourceType: order.sourceType,
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
      customerName: order.customer?.name ?? null,
      customerPhone: order.delivery?.customerPhone || order.customer?.phone || null,
      paymentMethod: order.payments[0]?.method ?? null,
      paymentAmount: order.payments[0]?.amount ?? null,
      itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
      fulfillmentHint: order.delivery ? 'delivery' : 'pickup',
      addressLine: order.delivery?.addressLine || order.address || null,
      dispatch:
        order.delivery &&
        (order.delivery.status === DeliveryStatus.READY ||
          order.delivery.status === DeliveryStatus.ASSIGNED)
          ? {
              id: order.delivery.id,
              status: order.delivery.status,
              riderId: order.delivery.rider?.id ?? null,
              riderName: order.delivery.rider?.legalName ?? null,
            }
          : null,
    }));

    return NextResponse.json({
      data: withUrlIds(data),
      riders,
      total,
      pagination: {
        limit,
        offset,
        nextOffset: hasMore ? offset + limit : null,
        hasMore,
      },
    });
  } catch (error) {
    console.error('pos-order completed GET', error);
    return NextResponse.json(
      { error: 'Failed to load completed orders' },
      { status: 500 }
    );
  }
}
