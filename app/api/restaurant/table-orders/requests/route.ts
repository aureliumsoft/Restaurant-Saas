import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import {
  getBranchScopeFromRequest,
  orderBranchWhere,
} from '@/lib/branch/branch-scope';
import { db } from '@/lib/db';
import { getRestaurantIdForRequest } from '@/lib/restaurant-owner';
import { publishRestaurantRealtime } from '@/lib/realtime/publish';

const patchSchema = z.object({
  requestId: z.string().uuid(),
  status: z.enum(['ACKED', 'CLOSED']),
});

/** List open table service/bill requests for the active branch. */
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
    const branchId = branchScope?.activeBranchId ?? null;

    const rows = await db.tableServiceRequest.findMany({
      where: {
        restaurantId: auth.restaurantId,
        status: { in: ['OPEN', 'ACKED'] },
        ...orderBranchWhere(branchId),
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
      select: {
        id: true,
        type: true,
        status: true,
        message: true,
        diningTableId: true,
        createdAt: true,
        diningTable: { select: { name: true } },
      },
    });

    return NextResponse.json({
      data: rows.map((r) => ({
        id: r.id,
        type: r.type,
        status: r.status,
        message: r.message,
        diningTableId: r.diningTableId,
        tableLabel: r.diningTable.name,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (e) {
    console.error('table-orders requests GET', e);
    return NextResponse.json(
      { error: 'Failed to load requests' },
      { status: 500 }
    );
  }
}

/** Staff ack or close a guest table request. */
export async function PATCH(req: NextRequest) {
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

    const parsed = patchSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const existing = await db.tableServiceRequest.findFirst({
      where: {
        id: parsed.data.requestId,
        restaurantId: auth.restaurantId,
      },
      select: { id: true, branchId: true, diningTableId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Request not found' }, { status: 404 });
    }

    const closed = parsed.data.status === 'CLOSED';
    await db.tableServiceRequest.update({
      where: { id: existing.id },
      data: {
        status: parsed.data.status,
        resolvedAt: closed ? new Date() : null,
        resolvedByUserId: closed ? auth.userId : null,
      },
    });

    publishRestaurantRealtime('pos.table_requests', {
      restaurantId: auth.restaurantId,
      branchId: existing.branchId,
    });
    publishRestaurantRealtime('pos.table_orders', {
      restaurantId: auth.restaurantId,
      branchId: existing.branchId,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('table-orders requests PATCH', e);
    return NextResponse.json(
      { error: 'Failed to update request' },
      { status: 500 }
    );
  }
}
