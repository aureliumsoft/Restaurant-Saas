import {
  DeliveryStatus,
  Prisma,
  type PrismaClient,
} from '@prisma/client';

import { db } from '@/lib/db';
import { computeHaversineDistanceKm } from '@/lib/geo/distance';
import {
  CASH_ON_DELIVERY_METHOD,
  isCashOnDeliveryMethod,
} from '@/lib/delivery/payment-method';

export { CASH_ON_DELIVERY_METHOD, isCashOnDeliveryMethod };

type Tx = Prisma.TransactionClient | PrismaClient;

const ACTIVE_RIDER_STATUSES: DeliveryStatus[] = [
  DeliveryStatus.ASSIGNED,
  DeliveryStatus.PICKED_UP,
];

export function roundKm(value: number): number {
  return Math.round(value * 100) / 100;
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function deliveryPaySnapshot(input: {
  branchLat: number | null;
  branchLng: number | null;
  customerLat: number | null;
  customerLng: number | null;
  payPerKm: number;
}): { distanceKm: number | null; payPerKm: number | null; payAmount: number | null } {
  const { branchLat, branchLng, customerLat, customerLng, payPerKm } = input;
  if (
    branchLat == null ||
    branchLng == null ||
    customerLat == null ||
    customerLng == null
  ) {
    return { distanceKm: null, payPerKm: null, payAmount: null };
  }
  const distanceKm = roundKm(
    computeHaversineDistanceKm(branchLat, branchLng, customerLat, customerLng)
  );
  const rate = Number.isFinite(payPerKm) && payPerKm > 0 ? payPerKm : 0;
  return {
    distanceKm,
    payPerKm: rate,
    payAmount: roundMoney(distanceKm * rate),
  };
}

export async function createQueuedDelivery(
  tx: Tx,
  input: {
    orderId: string;
    restaurantId: string;
    branchId: string | null;
    customerName: string;
    customerPhone: string;
    addressLine: string;
    branchLat: number | null;
    branchLng: number | null;
    customerLat: number | null;
    customerLng: number | null;
    payPerKm: number;
    cashDue: number;
    actorUserId?: string | null;
  }
) {
  const pay = deliveryPaySnapshot(input);
  const delivery = await tx.delivery.create({
    data: {
      orderId: input.orderId,
      restaurantId: input.restaurantId,
      branchId: input.branchId,
      status: DeliveryStatus.QUEUED,
      distanceKm: pay.distanceKm,
      payPerKm: pay.payPerKm,
      payAmount: pay.payAmount,
      cashDue: roundMoney(Math.max(0, input.cashDue)),
      customerName: input.customerName.trim(),
      customerPhone: input.customerPhone.trim(),
      addressLine: input.addressLine.trim(),
      customerLat: input.customerLat,
      customerLng: input.customerLng,
    },
  });
  await tx.deliveryEvent.create({
    data: {
      deliveryId: delivery.id,
      status: DeliveryStatus.QUEUED,
      actorUserId: input.actorUserId ?? null,
    },
  });
  return delivery;
}

/** Kitchen finished or canceled a ticket. Returns the order status to store. */
export async function orderStatusAfterKitchen(
  tx: Tx,
  orderId: string,
  ticketStatus: 'completed' | 'canceled',
  actorUserId?: string | null
): Promise<string> {
  const delivery = await tx.delivery.findUnique({ where: { orderId } });
  if (!delivery) {
    return ticketStatus === 'completed' ? 'completed' : 'canceled';
  }
  if (ticketStatus === 'canceled') {
    if (
      delivery.status === DeliveryStatus.DELIVERED ||
      delivery.status === DeliveryStatus.FAILED
    ) {
      return deliveryStatusToOrderStatus(delivery.status);
    }
    if (delivery.status !== DeliveryStatus.CANCELED) {
      await tx.delivery.update({
        where: { id: delivery.id },
        data: { status: DeliveryStatus.CANCELED, closedAt: new Date(), riderId: delivery.riderId },
      });
      await tx.deliveryEvent.create({
        data: {
          deliveryId: delivery.id,
          status: DeliveryStatus.CANCELED,
          actorUserId: actorUserId ?? null,
        },
      });
    }
    return 'canceled';
  }
  if (delivery.status === DeliveryStatus.QUEUED) {
    await tx.delivery.update({
      where: { id: delivery.id },
      data: { status: DeliveryStatus.READY },
    });
    await tx.deliveryEvent.create({
      data: {
        deliveryId: delivery.id,
        status: DeliveryStatus.READY,
        actorUserId: actorUserId ?? null,
      },
    });
    return 'ready';
  }
  return deliveryStatusToOrderStatus(delivery.status);
}

function deliveryStatusToOrderStatus(status: DeliveryStatus): string {
  switch (status) {
    case DeliveryStatus.QUEUED:
      return 'pending';
    case DeliveryStatus.READY:
      return 'ready';
    case DeliveryStatus.ASSIGNED:
      return 'assigned';
    case DeliveryStatus.PICKED_UP:
      return 'picked_up';
    case DeliveryStatus.DELIVERED:
      return 'delivered';
    case DeliveryStatus.FAILED:
      return 'failed';
    case DeliveryStatus.CANCELED:
      return 'canceled';
    default:
      return 'pending';
  }
}

async function writeStatus(
  tx: Tx,
  deliveryId: string,
  status: DeliveryStatus,
  extra: Prisma.DeliveryUpdateInput,
  actorUserId: string | null,
  note?: string | null
) {
  await tx.delivery.update({
    where: { id: deliveryId },
    data: { status, ...extra },
  });
  await tx.deliveryEvent.create({
    data: {
      deliveryId,
      status,
      actorUserId,
      note: note?.trim() || null,
    },
  });
}

export async function cancelOpenDelivery(
  tx: Tx,
  orderId: string,
  actorUserId?: string | null
) {
  const delivery = await tx.delivery.findUnique({ where: { orderId } });
  if (!delivery) return;
  if (
    delivery.status === DeliveryStatus.DELIVERED ||
    delivery.status === DeliveryStatus.CANCELED ||
    delivery.status === DeliveryStatus.FAILED
  ) {
    return;
  }
  await writeStatus(
    tx,
    delivery.id,
    DeliveryStatus.CANCELED,
    { closedAt: new Date() },
    actorUserId ?? null
  );
}

export async function assignDeliveryRider(input: {
  restaurantId: string;
  deliveryId: string;
  riderId: string;
  actorUserId: string;
}) {
  const delivery = await db.delivery.findFirst({
    where: { id: input.deliveryId, restaurantId: input.restaurantId },
  });
  if (!delivery) throw new Error('Delivery not found');
  if (
    delivery.status !== DeliveryStatus.READY &&
    delivery.status !== DeliveryStatus.ASSIGNED
  ) {
    throw new Error('This order is not ready to assign');
  }
  const rider = await db.rider.findFirst({
    where: {
      id: input.riderId,
      restaurantId: input.restaurantId,
      isActive: true,
    },
  });
  if (!rider) throw new Error('Rider not found');
  if (!rider.onShift) throw new Error('Rider is not on shift');

  await db.$transaction(async (tx) => {
    await writeStatus(
      tx,
      delivery.id,
      DeliveryStatus.ASSIGNED,
      { rider: { connect: { id: rider.id } }, assignedAt: new Date() },
      input.actorUserId
    );
    await tx.order.update({
      where: { id: delivery.orderId },
      data: { status: 'assigned' },
    });
  });
}

export async function riderAdvanceDelivery(input: {
  restaurantId: string;
  deliveryId: string;
  actorUserId: string;
  next: 'PICKED_UP' | 'DELIVERED' | 'FAILED';
  cashCollected?: number | null;
  note?: string | null;
}) {
  const rider = await db.rider.findFirst({
    where: {
      restaurantId: input.restaurantId,
      isActive: true,
      employee: { userId: input.actorUserId },
    },
  });
  const delivery = await db.delivery.findFirst({
    where: { id: input.deliveryId, restaurantId: input.restaurantId },
  });
  if (!delivery) throw new Error('Delivery not found');

  const isAssignedRider = rider != null && delivery.riderId === rider.id;
  if (!isAssignedRider) throw new Error('This stop is assigned to another rider');

  if (input.next === 'PICKED_UP') {
    if (delivery.status !== DeliveryStatus.ASSIGNED) {
      throw new Error('Pick up the order after it is assigned');
    }
    await db.$transaction(async (tx) => {
      await writeStatus(
        tx,
        delivery.id,
        DeliveryStatus.PICKED_UP,
        { pickedUpAt: new Date() },
        input.actorUserId
      );
      await tx.order.update({
        where: { id: delivery.orderId },
        data: { status: 'picked_up' },
      });
    });
    return;
  }

  if (delivery.status !== DeliveryStatus.PICKED_UP && input.next === 'DELIVERED') {
    throw new Error('Mark the order picked up before delivered');
  }
  if (
    input.next === 'FAILED' &&
    !ACTIVE_RIDER_STATUSES.includes(delivery.status)
  ) {
    throw new Error('This order can no longer be marked failed');
  }

  const cashDue = delivery.cashDue;
  let cashCollected: number | null = null;
  if (input.next === 'DELIVERED' && cashDue > 0) {
    const raw = input.cashCollected;
    if (raw == null || !Number.isFinite(raw) || raw < 0) {
      throw new Error('Enter the cash collected');
    }
    cashCollected = roundMoney(raw);
  }

  const nextStatus =
    input.next === 'DELIVERED' ? DeliveryStatus.DELIVERED : DeliveryStatus.FAILED;

  await db.$transaction(async (tx) => {
    await writeStatus(
      tx,
      delivery.id,
      nextStatus,
      {
        closedAt: new Date(),
        ...(cashCollected != null ? { cashCollected } : {}),
      },
      input.actorUserId,
      input.note
    );
    await tx.order.update({
      where: { id: delivery.orderId },
      data: { status: deliveryStatusToOrderStatus(nextStatus) },
    });
    if (input.next === 'DELIVERED' && cashDue > 0 && cashCollected != null) {
      const paymentStatus =
        cashCollected + 0.009 >= cashDue ? 'completed' : 'partial';
      await tx.payment.updateMany({
        where: {
          orderId: delivery.orderId,
          OR: [
            { method: { equals: CASH_ON_DELIVERY_METHOD, mode: 'insensitive' } },
            { method: { equals: 'Pay on delivery', mode: 'insensitive' } },
          ],
        },
        data: { status: paymentStatus },
      });
    }
  });
}

const COD_PAYMENT_WHERE = {
  OR: [
    { method: { equals: CASH_ON_DELIVERY_METHOD, mode: 'insensitive' as const } },
    { method: { equals: 'Pay on delivery', mode: 'insensitive' as const } },
  ],
};

/** Add cash collected after a short delivery, until the amount due is covered. */
export async function recordAdditionalDeliveryCash(input: {
  restaurantId: string;
  deliveryId: string;
  amount: number;
  actorUserId: string;
}) {
  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Enter an amount greater than zero');
  }
  const delivery = await db.delivery.findFirst({
    where: { id: input.deliveryId, restaurantId: input.restaurantId },
  });
  if (!delivery) throw new Error('Delivery not found');
  if (delivery.status !== DeliveryStatus.DELIVERED) {
    throw new Error('Record the rest after the order is delivered');
  }
  if (delivery.cashDue <= 0) throw new Error('This order is not cash on delivery');
  const already = delivery.cashCollected ?? 0;
  const remaining = roundMoney(Math.max(0, delivery.cashDue - already));
  if (remaining <= 0.009) throw new Error('The cash is already collected');
  if (amount > remaining + 0.009) {
    throw new Error('Amount is higher than the cash still due');
  }
  const cashCollected = roundMoney(already + amount);
  const paymentStatus =
    cashCollected + 0.009 >= delivery.cashDue ? 'completed' : 'partial';

  await db.$transaction(async (tx) => {
    await tx.delivery.update({
      where: { id: delivery.id },
      data: { cashCollected },
    });
    await tx.deliveryEvent.create({
      data: {
        deliveryId: delivery.id,
        status: DeliveryStatus.DELIVERED,
        actorUserId: input.actorUserId,
        note: `Cash collected ${cashCollected.toFixed(2)}`,
      },
    });
    await tx.payment.updateMany({
      where: { orderId: delivery.orderId, ...COD_PAYMENT_WHERE },
      data: {
        status: paymentStatus,
        ...(paymentStatus === 'completed' ? { amount: delivery.cashDue } : {}),
      },
    });
  });
}

export type RiderPaySummary = {
  owed: number;
  settled: number;
  remaining: number;
  status: 'unpaid' | 'partial' | 'paid';
};

export function summarizeRiderPay(
  deliveries: Array<{ payAmount: number | null; amountSettled: number; status: DeliveryStatus }>
): RiderPaySummary {
  let owed = 0;
  let settled = 0;
  for (const row of deliveries) {
    if (row.status !== DeliveryStatus.DELIVERED) continue;
    const pay = row.payAmount ?? 0;
    owed += pay;
    settled += Math.min(row.amountSettled, pay);
  }
  owed = roundMoney(owed);
  settled = roundMoney(settled);
  const remaining = roundMoney(Math.max(0, owed - settled));
  const status =
    owed <= 0 || remaining <= 0.009
      ? 'paid'
      : settled <= 0.009
        ? 'unpaid'
        : 'partial';
  return { owed, settled, remaining, status: owed <= 0 ? 'unpaid' : status };
}

export async function recordRiderPayment(input: {
  restaurantId: string;
  riderId: string;
  amount: number;
  actorUserId: string;
}) {
  const amount = roundMoney(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Enter an amount greater than zero');
  }
  const rider = await db.rider.findFirst({
    where: { id: input.riderId, restaurantId: input.restaurantId, isActive: true },
  });
  if (!rider) throw new Error('Rider not found');

  const open = await db.delivery.findMany({
    where: {
      restaurantId: input.restaurantId,
      riderId: rider.id,
      status: DeliveryStatus.DELIVERED,
    },
    orderBy: { closedAt: 'asc' },
    select: { id: true, payAmount: true, amountSettled: true },
  });
  const summary = summarizeRiderPay(
    open.map((row) => ({ ...row, status: DeliveryStatus.DELIVERED }))
  );
  if (amount > summary.remaining + 0.009) {
    throw new Error('Amount is higher than the remaining balance');
  }

  await db.$transaction(async (tx) => {
    await tx.riderPayment.create({
      data: {
        restaurantId: input.restaurantId,
        riderId: rider.id,
        amount,
        createdById: input.actorUserId,
      },
    });
    let left = amount;
    for (const row of open) {
      if (left <= 0.009) break;
      const pay = row.payAmount ?? 0;
      const room = roundMoney(Math.max(0, pay - row.amountSettled));
      if (room <= 0) continue;
      const applied = Math.min(room, left);
      await tx.delivery.update({
        where: { id: row.id },
        data: { amountSettled: roundMoney(row.amountSettled + applied) },
      });
      left = roundMoney(left - applied);
    }
  });
}
