import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { TableServiceRequestType } from '@prisma/client';
import { z } from 'zod';

import { validateBranchForRestaurant } from '@/lib/branch/branch-scope';
import { getCustomerAccountSession } from '@/lib/customer-auth/session';
import { db } from '@/lib/db';
import { bindOrAssertTableGuest } from '@/lib/dining-table-guest';
import { findDiningTableForBranch } from '@/lib/dining-tables-query';
import { parseDineInPaymentTiming } from '@/lib/restaurant-dine-in-payment';
import { publishRestaurantRealtime } from '@/lib/realtime/publish';

const bodySchema = z.object({
  restaurantSlug: z.string().min(1).max(200),
  tableId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  type: z.enum(['SERVICE', 'BILL']),
  message: z.string().max(500).optional(),
  requireAuth: z.boolean().optional(),
});

/**
 * Guest creates a service call or bill request for their table.
 */
export async function POST(req: NextRequest) {
  try {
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

    const { restaurantSlug, tableId, branchId, type, message, requireAuth } =
      parsed.data;

    const restaurant = await db.restaurant.findUnique({
      where: { slug: restaurantSlug },
      select: {
        id: true,
        dineInEnabled: true,
        dineInPaymentTiming: true,
      },
    });
    if (!restaurant?.dineInEnabled) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    let resolvedBranchId: string | null = null;
    if (branchId) {
      const ok = await validateBranchForRestaurant(branchId, restaurant.id);
      if (!ok) {
        return NextResponse.json({ error: 'Invalid branch' }, { status: 400 });
      }
      resolvedBranchId = branchId;
    }

    const table = await findDiningTableForBranch(
      tableId,
      restaurant.id,
      resolvedBranchId
    );
    if (!table) {
      return NextResponse.json({ error: 'Table not found' }, { status: 404 });
    }

    if (requireAuth) {
      const customerSession = await getCustomerAccountSession(req, {
        restaurantId: restaurant.id,
      });
      if (!customerSession) {
        return NextResponse.json(
          { error: 'Sign in with Google is required for table QR ordering.' },
          { status: 401 }
        );
      }
      const bound = await bindOrAssertTableGuest(db, {
        diningTableId: table.id,
        accountId: customerSession.accountId,
        email: customerSession.email,
      });
      if (!bound.ok) {
        return NextResponse.json({ error: bound.error }, { status: bound.status });
      }
    }

    const tableMeta = await db.diningTable.findUnique({
      where: { id: table.id },
      select: { branchId: true },
    });
    const tableBranchId = tableMeta?.branchId ?? resolvedBranchId;

    const timing = parseDineInPaymentTiming(restaurant.dineInPaymentTiming);

    if (type === 'BILL') {
      if (timing !== 'ON_LEAVE') {
        return NextResponse.json(
          { error: 'Bill request is only available when paying after kitchen.' },
          { status: 409 }
        );
      }
      const unpaid = await db.order.count({
        where: {
          restaurantId: restaurant.id,
          diningTableId: table.id,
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
      if (unpaid === 0) {
        return NextResponse.json(
          { error: 'Nothing unpaid on this table.' },
          { status: 409 }
        );
      }
    }

    const existingOpen = await db.tableServiceRequest.findFirst({
      where: {
        restaurantId: restaurant.id,
        diningTableId: table.id,
        type:
          type === 'BILL'
            ? TableServiceRequestType.BILL
            : TableServiceRequestType.SERVICE,
        status: { in: ['OPEN', 'ACKED'] },
      },
      select: { id: true },
    });
    if (existingOpen) {
      return NextResponse.json({
        data: { id: existingOpen.id, alreadyOpen: true },
      });
    }

    const defaultMessage =
      type === 'BILL'
        ? 'Bill request'
        : message?.trim() || 'Staff needed';

    const created = await db.tableServiceRequest.create({
      data: {
        restaurantId: restaurant.id,
        branchId: tableBranchId,
        diningTableId: table.id,
        type:
          type === 'BILL'
            ? TableServiceRequestType.BILL
            : TableServiceRequestType.SERVICE,
        message: defaultMessage,
      },
      select: { id: true, type: true, status: true, createdAt: true },
    });

    publishRestaurantRealtime('pos.table_requests', {
      restaurantId: restaurant.id,
      branchId: tableBranchId,
    });
    publishRestaurantRealtime('pos.table_orders', {
      restaurantId: restaurant.id,
      branchId: tableBranchId,
    });

    return NextResponse.json(
      {
        data: {
          id: created.id,
          type: created.type,
          status: created.status,
          createdAt: created.createdAt.toISOString(),
          alreadyOpen: false,
        },
      },
      { status: 201 }
    );
  } catch (e) {
    console.error('kiosk table-service-request POST', e);
    return NextResponse.json(
      { error: 'Failed to create request' },
      { status: 500 }
    );
  }
}
