import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';

import { getBranchScopeFromRequest, orderBranchSql } from '@/lib/branch/branch-scope';
import { db } from '@/lib/db';
import {
  buildKitchenTicketItemRows,
  kitchenTicketItemsLookLegacy,
} from '@/lib/kitchen-ticket-items';
import { getRestaurantIdForRequest } from '@/lib/restaurant-owner';
import { publishOrderLifecycleUpdate } from '@/lib/realtime/publish';
import { withUrlId, withUrlIds } from '@/lib/with-url-id';
import { resolveRouteId } from '@/lib/resolve-route-id';
import { isCashOnDeliveryMethod } from '@/lib/delivery/payment-method';
import { isPendingPaymentStatus } from '@/lib/sales-order-status';
import { isDineInPayBeforeKitchen } from '@/lib/restaurant-dine-in-payment';

const MIN_PREP_MINUTES = 1;
const MAX_PREP_MINUTES = 240;

function parsePrepMinutes(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const m = Math.round(n);
  if (m < MIN_PREP_MINUTES || m > MAX_PREP_MINUTES) return null;
  return m;
}

type OrderLineForKitchen = {
  quantity: number;
  productName?: string | null;
  menuItem: { name: string } | null;
  modifiers: {
    name: string;
    quantity: number;
    menuItemId?: string | null;
    groupName?: string | null;
  }[];
};

function buildKitchenTicketItemRowsFromOrder(
  lines: OrderLineForKitchen[]
): { productName: string; quantity: number }[] {
  return buildKitchenTicketItemRows(
    lines.map((line) => ({
      quantity: line.quantity,
      productName: line.productName,
      menuItem: line.menuItem,
      modifiers: line.modifiers,
    }))
  );
}

/** True when stored kitchen lines no longer match the sheet-order rebuild. */
function kitchenTicketItemsOrderDrift(
  stored: { productName: string; quantity: number }[],
  rebuilt: { productName: string; quantity: number }[]
): boolean {
  if (stored.length !== rebuilt.length) return true;
  for (let i = 0; i < stored.length; i++) {
    if (
      stored[i]!.productName !== rebuilt[i]!.productName ||
      stored[i]!.quantity !== rebuilt[i]!.quantity
    ) {
      return true;
    }
  }
  return false;
}

const KDS_TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 } as const;

type TicketRow = {
  id: string;
  orderId: string;
  status: string;
  selectedMinutes: number;
  startedAt: Date;
  createdAt: Date;
  sourceType: string;
  orderTotal: number;
  customerName: string | null;
  // Daily token number + 6-char tracking id (`Order.ticketNumber` /
  // `Order.shortOrderId`). Surfaced on the kitchen screen so the cook and
  // the customer-facing display reference the same identifiers.
  shortOrderId: string | null;
  ticketNumber: number | null;
  cutleryRequested: boolean;
  customerComment: string | null;
  address: string | null;
  tableLabel: string | null;
};

type TicketItemRow = {
  id: string;
  kitchenTicketId: string;
  productName: string;
  quantity: number;
  sortOrder?: number;
};

export async function GET(req: NextRequest) {
  try {
    const auth = await getRestaurantIdForRequest(req, {
      moduleKeys: ['kds', 'pos'],
      action: 'access',
    });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const restaurantId = auth.restaurantId;
    const branchScope = await getBranchScopeFromRequest(
      req,
      auth.userId,
      restaurantId
    );
    const branchSql = orderBranchSql(branchScope?.activeBranchId ?? null);

    const requestedStatus = req.nextUrl.searchParams.get('status')?.trim().toLowerCase();
    const statusFilter =
      requestedStatus && ['making', 'completed', 'canceled'].includes(requestedStatus)
        ? requestedStatus
        : 'making';

    const rows = await db.$queryRaw<TicketRow[]>(
      Prisma.sql`
        SELECT
          kt."id",
          kt."orderId",
          kt."status",
          kt."selectedMinutes",
          kt."startedAt",
          kt."createdAt",
          o."sourceType"::text AS "sourceType",
          o."total" AS "orderTotal",
          o."shortOrderId",
          o."ticketNumber",
          o."cutleryRequested",
          o."customerComment",
          o."address",
          o."tableLabel",
          c."name" AS "customerName"
        FROM "KitchenTicket" kt
        JOIN "Order" o ON o."id" = kt."orderId"
        LEFT JOIN "Customer" c ON c."id" = o."customerId"
        WHERE kt."restaurantId" = ${restaurantId}
          ${branchSql}
          AND lower(kt."status") = ${statusFilter}
        ORDER BY kt."createdAt" DESC
      `
    );

    const ticketIds = rows.map((r) => r.id);
    const itemRows =
      ticketIds.length > 0
        ? await db.$queryRaw<TicketItemRow[]>(
            Prisma.sql`
              SELECT "id", "kitchenTicketId", "productName", "quantity", "sortOrder"
              FROM "KitchenTicketItem"
              WHERE "kitchenTicketId" IN (${Prisma.join(ticketIds)})
              ORDER BY "sortOrder" ASC, "id" ASC
            `
          )
        : [];

    const itemsByTicket = new Map<string, TicketItemRow[]>();
    for (const it of itemRows) {
      const arr = itemsByTicket.get(it.kitchenTicketId) ?? [];
      arr.push(it);
      itemsByTicket.set(it.kitchenTicketId, arr);
    }

    const orderIds = [...new Set(rows.map((r) => r.orderId))];
    const orderLines =
      orderIds.length > 0
        ? await db.orderItem.findMany({
            where: { orderId: { in: orderIds } },
            select: {
              id: true,
              orderId: true,
              quantity: true,
              productName: true,
              menuItem: { select: { name: true } },
              modifiers: {
                select: {
                  name: true,
                  quantity: true,
                  menuItemId: true,
                  groupName: true,
                  sortOrder: true,
                  createdAt: true,
                },
                // Cart / recommendation selection order (sortOrder), not UUID id.
                orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
              },
            },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          })
        : [];

    const linesByOrderId = new Map<string, typeof orderLines>();
    for (const line of orderLines) {
      const arr = linesByOrderId.get(line.orderId) ?? [];
      arr.push(line);
      linesByOrderId.set(line.orderId, arr);
    }

    const syncTicketIds: string[] = [];

    const data = withUrlIds(
      rows.map((r) => {
        const stored = itemsByTicket.get(r.id) ?? [];
        const orderItems = linesByOrderId.get(r.orderId) ?? [];
        // Rebuild when modifiers carry selection sortOrder. Legacy rows are all
        // sortOrder 0 — UUID id order scrambled them, so keep stored ticket rows.
        const hasSelectionSortOrder = orderItems.some((line) =>
          line.modifiers.some((m) => (m.sortOrder ?? 0) > 0)
        );
        const hydratedRows =
          orderItems.length > 0
            ? buildKitchenTicketItemRowsFromOrder(orderItems)
            : null;

        const shouldUseHydrated =
          hydratedRows != null &&
          (hasSelectionSortOrder ||
            stored.length === 0 ||
            kitchenTicketItemsLookLegacy(stored));

        const shouldPersistHydration =
          shouldUseHydrated &&
          hydratedRows != null &&
          (stored.length === 0 ||
            kitchenTicketItemsLookLegacy(stored) ||
            (hasSelectionSortOrder &&
              kitchenTicketItemsOrderDrift(stored, hydratedRows)));

        if (shouldPersistHydration) {
          syncTicketIds.push(r.id);
        }

        const displayItems = shouldUseHydrated
          ? hydratedRows!.map((row, index) => ({
              id: `${r.id}-line-${index}`,
              kitchenTicketId: r.id,
              productName: row.productName,
              quantity: row.quantity,
            }))
          : stored;

        return {
          ...r,
          startedAt: r.startedAt.toISOString(),
          createdAt: r.createdAt.toISOString(),
          items: displayItems,
        };
      })
    );

    if (syncTicketIds.length > 0) {
      await db.$transaction(async (tx) => {
        for (const ticketId of syncTicketIds) {
          const ticket = rows.find((r) => r.id === ticketId);
          if (!ticket) continue;
          const orderItems = linesByOrderId.get(ticket.orderId) ?? [];
          const rebuilt = buildKitchenTicketItemRowsFromOrder(orderItems);
          await tx.kitchenTicketItem.deleteMany({
            where: { kitchenTicketId: ticketId },
          });
          if (rebuilt.length > 0) {
            await tx.kitchenTicketItem.createMany({
              data: rebuilt.map((row, sortOrder) => ({
                kitchenTicketId: ticketId,
                productName: row.productName,
                quantity: row.quantity,
                sortOrder,
              })),
            });
          }
        }
      });
    }

    return NextResponse.json({ data }, { status: 200 });
  } catch (error) {
    console.error('kds tickets get', error);
    return NextResponse.json({ error: 'Failed to load tickets' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getRestaurantIdForRequest(req, {
      moduleKeys: ['kds', 'pos'],
      action: 'edit',
    });
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const restaurantId = auth.restaurantId;

    const body = await req.json().catch(() => ({}));
    const orderId = resolveRouteId(
      typeof body?.orderId === 'string' ? body.orderId : ''
    );
    const selectedMinutes = parsePrepMinutes(body?.selectedMinutes);
    if (!orderId) {
      return NextResponse.json({ error: 'Missing order id' }, { status: 400 });
    }
    if (selectedMinutes === null) {
      return NextResponse.json(
        {
          error: `Prep time must be between ${MIN_PREP_MINUTES} and ${MAX_PREP_MINUTES} minutes`,
        },
        { status: 400 }
      );
    }

    const order = await db.order.findFirst({
      where: { id: orderId, restaurantId },
      select: {
        id: true,
        branchId: true,
        diningTableId: true,
        payments: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { status: true, method: true },
        },
        items: {
          select: {
            quantity: true,
            productName: true,
            menuItem: { select: { name: true } },
            modifiers: {
              select: {
                name: true,
                quantity: true,
                menuItemId: true,
                groupName: true,
                sortOrder: true,
              },
              orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
            },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const restaurant = await db.restaurant.findUnique({
      where: { id: restaurantId },
      select: { dineInPaymentTiming: true },
    });
    const isTableTab = Boolean(order.diningTableId);
    const tableAllowsUnpaidKitchen =
      isTableTab && !isDineInPayBeforeKitchen(restaurant?.dineInPaymentTiming);

    const latestPayment = order.payments[0];
    const cashOnDelivery = isCashOnDeliveryMethod(latestPayment?.method);
    if (
      !tableAllowsUnpaidKitchen &&
      !cashOnDelivery &&
      isPendingPaymentStatus(latestPayment?.status)
    ) {
      return NextResponse.json(
        {
          error:
            'Payment is still pending. Complete payment in POS before sending this order to the kitchen.',
        },
        { status: 409 }
      );
    }

    const existing = await db.$queryRaw<{ id: string; status: string }[]>(
      Prisma.sql`
        SELECT "id", "status"
        FROM "KitchenTicket"
        WHERE "orderId" = ${orderId}
          AND lower("status") IN ('pending', 'making')
        LIMIT 1
      `
    );
    const itemRows = buildKitchenTicketItemRowsFromOrder(order.items);

    if (existing.length > 0) {
      const activeTicket = existing[0];
      if (String(activeTicket.status).toLowerCase() === 'making') {
        return NextResponse.json({ error: 'Order already in making' }, { status: 409 });
      }

      await db.$transaction(async (tx) => {
        await tx.kitchenTicket.update({
          where: { id: activeTicket.id },
          data: {
            status: 'making',
            selectedMinutes,
            startedAt: new Date(),
          },
        });

        await tx.kitchenTicketItem.deleteMany({
          where: { kitchenTicketId: activeTicket.id },
        });
        if (itemRows.length > 0) {
          await tx.kitchenTicketItem.createMany({
            data: itemRows.map((row, sortOrder) => ({
              kitchenTicketId: activeTicket.id,
              productName: row.productName,
              quantity: row.quantity,
              sortOrder,
            })),
          });
        }

        await tx.order.update({
          where: { id: order.id },
          data: { status: 'making' },
        });
      }, KDS_TX_OPTIONS);

      publishOrderLifecycleUpdate({
        restaurantId,
        branchId: order.branchId,
        exclude: isTableTab
          ? [
              'kiosk.pending_cash',
              'dashboard.analytics',
              'pos.recent_orders',
              'sales.orders',
              'inventory.stock',
            ]
          : ['kiosk.pending_cash', 'dashboard.analytics', 'inventory.stock'],
      });

      return NextResponse.json(
        { data: withUrlId({ id: activeTicket.id }) },
        { status: 200 }
      );
    }

    const ticket = await db.$transaction(async (tx) => {
      const created = await tx.kitchenTicket.create({
        data: {
          restaurantId,
          orderId: order.id,
          status: 'making',
          selectedMinutes,
          startedAt: new Date(),
        },
      });

      if (itemRows.length > 0) {
        await tx.kitchenTicketItem.createMany({
          data: itemRows.map((row, sortOrder) => ({
            kitchenTicketId: created.id,
            productName: row.productName,
            quantity: row.quantity,
            sortOrder,
          })),
        });
      }

      await tx.order.update({
        where: { id: order.id },
        data: { status: 'making' },
      });

      return created;
    }, KDS_TX_OPTIONS);

    publishOrderLifecycleUpdate({
      restaurantId,
      branchId: order.branchId,
      exclude: isTableTab
        ? [
            'kiosk.pending_cash',
            'dashboard.analytics',
            'pos.recent_orders',
            'sales.orders',
            'inventory.stock',
          ]
        : ['kiosk.pending_cash', 'dashboard.analytics', 'inventory.stock'],
    });

    return NextResponse.json(
      { data: withUrlId({ id: ticket.id }) },
      { status: 201 }
    );
  } catch (error) {
    console.error('kds tickets post', error);
    return NextResponse.json({ error: 'Failed to create ticket' }, { status: 500 });
  }
}
