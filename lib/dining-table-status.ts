import type { Prisma } from '@prisma/client';
import { DiningTableStatus } from '@prisma/client';

import { clearDiningTableGuest } from '@/lib/dining-table-guest';
import {
  isDineInPayBeforeKitchen,
  parseDineInPaymentTiming,
  type DineInPaymentTiming,
} from '@/lib/restaurant-dine-in-payment';

/** Order statuses that mean the order is canceled / gone (never keep table). */
const CANCELED_ORDER_STATUSES = [
  'canceled',
  'cancelled',
  'failed',
  'cancel',
] as const;

/** Kitchen tickets still cooking (keep table reserved under BEFORE_KITCHEN). */
const OPEN_KITCHEN_TICKET_STATUSES = ['pending', 'making'] as const;

type Tx = Prisma.TransactionClient;

export function isDiningTableReserved(
  status: DiningTableStatus | string | null | undefined
): boolean {
  return String(status ?? '').toUpperCase() === 'RESERVED';
}

function isCanceledOrderStatus(status: string | null | undefined): boolean {
  const s = String(status ?? '').trim().toLowerCase();
  return (CANCELED_ORDER_STATUSES as readonly string[]).includes(s);
}

function isPendingPaymentStatus(status: string | null | undefined): boolean {
  const s = String(status ?? '').trim().toLowerCase();
  return s === 'pending' || s === 'pedding';
}

function isOpenKitchenTicketStatus(status: string | null | undefined): boolean {
  const s = String(status ?? '').trim().toLowerCase();
  return (OPEN_KITCHEN_TICKET_STATUSES as readonly string[]).includes(s);
}

/** Mark a table reserved when a dine-in order is placed on it. */
export async function markDiningTableReserved(
  tx: Tx,
  diningTableId: string | null | undefined
): Promise<void> {
  if (!diningTableId) return;
  await tx.diningTable.updateMany({
    where: { id: diningTableId },
    data: { status: DiningTableStatus.RESERVED },
  });
}

export type ReleaseDiningTableOpts = {
  /** When omitted, loaded from the table's restaurant. */
  dineInPaymentTiming?: DineInPaymentTiming | string | null;
};

/**
 * Set table AVAILABLE when the dine-in payment timing says the seat can free.
 *
 * - Always free when no non-canceled orders remain.
 * - BEFORE_KITCHEN: free when every active order has no open kitchen tickets
 *   (pending/making) — kitchen finished (or never sent + already settled).
 * - ON_LEAVE: free only when no active order still has a pending payment
 *   (kitchen ready alone does not free).
 */
export async function releaseDiningTableIfIdle(
  tx: Tx,
  diningTableId: string | null | undefined,
  opts?: ReleaseDiningTableOpts
): Promise<void> {
  if (!diningTableId) return;

  const table = await tx.diningTable.findUnique({
    where: { id: diningTableId },
    select: {
      id: true,
      restaurantId: true,
      restaurant: { select: { dineInPaymentTiming: true } },
    },
  });
  if (!table) return;

  const timing = parseDineInPaymentTiming(
    opts?.dineInPaymentTiming ?? table.restaurant.dineInPaymentTiming
  );
  const payBeforeKitchen = isDineInPayBeforeKitchen(timing);

  const orders = await tx.order.findMany({
    where: { diningTableId },
    select: {
      id: true,
      status: true,
      payments: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { status: true },
      },
      kitchenTickets: {
        select: { status: true },
      },
    },
  });

  const active = orders.filter((o) => !isCanceledOrderStatus(o.status));
  if (active.length === 0) {
    await tx.diningTable.updateMany({
      where: { id: diningTableId },
      data: { status: DiningTableStatus.AVAILABLE },
    });
    await clearDiningTableGuest(tx, diningTableId);
    return;
  }

  if (payBeforeKitchen) {
    // Keep reserved while any active order still has kitchen work open.
    const stillCooking = active.some((o) =>
      o.kitchenTickets.some((t) => isOpenKitchenTicketStatus(t.status))
    );
    if (stillCooking) return;

    // Keep reserved if a non-finished order was never sent to kitchen yet
    // (paid tab waiting to be forwarded). Completed/settled with no tickets
    // (e.g. KDS off) may free.
    const waitingToSend = active.some((o) => {
      if (o.kitchenTickets.length > 0) return false;
      const st = String(o.status ?? '').trim().toLowerCase();
      if (st === 'completed' || st === 'complete' || st === 'delivered') {
        return false;
      }
      return true;
    });
    if (waitingToSend) return;
  } else {
    // ON_LEAVE: keep reserved while any active order still owes payment.
    const unpaid = active.some((o) =>
      isPendingPaymentStatus(o.payments[0]?.status ?? 'pending')
    );
    if (unpaid) return;
  }

  await tx.diningTable.updateMany({
    where: { id: diningTableId },
    data: { status: DiningTableStatus.AVAILABLE },
  });
  await clearDiningTableGuest(tx, diningTableId);
}

/**
 * When an order moves from one table to another (or clears the table),
 * reserve the new table and release the previous one if idle.
 */
export async function syncDiningTableStatusOnOrderTableChange(
  tx: Tx,
  opts: {
    previousDiningTableId: string | null | undefined;
    nextDiningTableId: string | null | undefined;
  }
): Promise<void> {
  const prev = opts.previousDiningTableId ?? null;
  const next = opts.nextDiningTableId ?? null;
  if (prev === next) {
    if (next) await markDiningTableReserved(tx, next);
    return;
  }
  if (next) await markDiningTableReserved(tx, next);
  if (prev) await releaseDiningTableIfIdle(tx, prev);
}
