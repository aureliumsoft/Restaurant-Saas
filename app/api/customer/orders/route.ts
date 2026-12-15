import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { OrderSourceType } from '@prisma/client';
import { z } from 'zod';

import { validateBranchForRestaurant } from '@/lib/branch/branch-scope';
import { db } from '@/lib/db';
import { isPersonalizeModifierMenuItemId } from '@/lib/menu/personalize-modifiers';
import { createOrderItemsWithModifiers } from '@/lib/pos-order-modifiers';
import {
  consumeIngredientsForOrder,
  isMajorIngredientOutOfStockError,
} from '@/lib/inventory/stock';
import { buildKitchenTicketItemRows } from '@/lib/kitchen-ticket-items';
import {
  isPrismaUniqueViolation,
  parseOrderIdempotencyKey,
  recoverOrderFromIdempotencyConflict,
  respondIfIdempotentOrderExists,
} from '@/lib/order-idempotency-server';
import {
  allocateTicketNumber,
  isTicketNumberConflict,
  utcTicketDateFromNow,
} from '@/lib/order-ticket-number';
import { publishOrderLifecycleUpdate } from '@/lib/realtime/publish';

import {
  computeCheckoutTotal,
  parseRestaurantServiceCharges,
  RESTAURANT_SERVICE_CHARGE_DB_SELECT,
  totalsMatch,
} from '@/lib/restaurant-service-charge';
import { resolveWebCustomerName } from '@/lib/web-customer';
import {
  CASH_ON_DELIVERY_METHOD,
  createQueuedDelivery,
  isCashOnDeliveryMethod,
} from '@/lib/delivery/service';
import { deliveryRadiusBlockMessage } from '@/lib/delivery/radius';

const SELECTED_MINUTES_ONLINE = 30;

const modifierSelectionSchema = z.object({
  menuItemId: z.string().min(1),
  name: z.string().min(1),
  unitPrice: z.number().finite().nonnegative(),
});

const modifierGroupSchema = z.object({
  attributeGroupId: z.string(),
  groupName: z.string(),
  selections: z.array(modifierSelectionSchema),
});

const lineSchema = z.object({
  menuItemId: z.string().min(1),
  quantity: z.number().int().positive(),
  /** Per-unit line price (base + modifiers), same convention as POS `OrderItem.price`. */
  unitPrice: z.number().finite().nonnegative(),
  productName: z.string().min(1),
  variationId: z.preprocess(
    (value) =>
      typeof value === 'string' && value.trim() === '' ? null : value,
    z.string().uuid().optional().nullable()
  ),
  modifiers: z.array(modifierGroupSchema).default([]),
});

const orderInfoSchema = z.object({
  mode: z.enum(['delivery', 'pickUp']),
  restaurantName: z.string().optional(),
  storeId: z.string().optional(),
  storeName: z.string().optional(),
  storeAddress: z.string().optional(),
  address: z.string().optional(),
  apartment: z.string().optional(),
  gateCode: z.string().optional(),
  addressName: z.string().optional(),
  customerPhone: z.string().optional(),
  restaurantSlug: z.string().optional(),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
});

const orderScheduleSchema = z.object({
  mode: z.enum(['asap', 'later']).optional().default('asap'),
  slot: z.string().max(60).optional(),
  slotDateTime: z.string().datetime().optional(),
});

const postSchema = z.object({
  restaurantSlug: z.string().min(1).max(200),
  orderType: z.enum(['delivery', 'pickUp']),
  orderInfo: orderInfoSchema,
  lines: z.array(lineSchema).min(1).max(200),
  subtotal: z.number().finite().nonnegative(),
  total: z.number().finite().nonnegative(),
  cutlery: z.boolean(),
  comment: z.string().max(2000).optional(),
  schedule: orderScheduleSchema.optional(),
  paymentStatus: z.enum(['pending', 'completed']).optional(),
  paymentMethod: z.string().min(1).max(100).optional(),
}).superRefine((data, ctx) => {
  const name = data.orderInfo.addressName?.trim() ?? '';
  const phone = data.orderInfo.customerPhone?.trim() ?? '';
  const address = data.orderInfo.address?.trim() ?? '';
  if (!name && data.orderType === 'delivery') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['orderInfo', 'addressName'],
      message: 'Customer name is required',
    });
  }
  if (data.orderType === 'delivery' && !address) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['orderInfo', 'address'],
      message: 'Delivery address is required',
    });
  }
  if (data.orderType === 'delivery' && !phone) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['orderInfo', 'customerPhone'],
      message: 'Customer phone is required for delivery',
    });
  }
  const storeId = data.orderInfo.storeId?.trim() ?? '';
  if (!storeId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['orderInfo', 'storeId'],
      message: 'Branch is required',
    });
  }
});

function buildAddressSnapshot(
  orderType: 'delivery' | 'pickUp',
  info: z.infer<typeof orderInfoSchema>,
  cutlery: boolean,
  comment?: string
): string {
  const lines: string[] = ['Source: Online', `Fulfillment: ${orderType === 'delivery' ? 'Delivery' : 'Pick-up'}`];

  if (info.restaurantName?.trim()) {
    lines.push(`Restaurant: ${info.restaurantName.trim()}`);
  }

  if (orderType === 'delivery') {
    if (info.addressName?.trim()) lines.push(`Name: ${info.addressName.trim()}`);
    if (info.customerPhone?.trim()) lines.push(`Phone: ${info.customerPhone.trim()}`);
    if (info.storeName?.trim()) lines.push(`Branch: ${info.storeName.trim()}`);
    if (info.storeAddress?.trim()) lines.push(`Branch address: ${info.storeAddress.trim()}`);
    if (info.apartment?.trim()) lines.push(`Apartment / door: ${info.apartment.trim()}`);
    if (info.gateCode?.trim()) lines.push(`Gate code: ${info.gateCode.trim()}`);
    if (info.address?.trim()) lines.push(`Address: ${info.address.trim()}`);
  } else {
    lines.push(`Name: ${resolveWebCustomerName(orderType, info.addressName)}`);
    if (info.customerPhone?.trim()) lines.push(`Phone: ${info.customerPhone.trim()}`);
    if (info.storeName?.trim()) lines.push(`Pickup location: ${info.storeName.trim()}`);
    if (info.storeAddress?.trim()) lines.push(`Store address: ${info.storeAddress.trim()}`);
  }

  if (cutlery) {
    lines.push('Cutlery requested: yes');
  }
  if (comment?.trim()) {
    lines.push(`Customer note: ${comment.trim()}`);
  }

  return lines.join('\n');
}

export async function POST(req: NextRequest) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = postSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const {
    restaurantSlug,
    orderType,
    orderInfo,
    lines,
    subtotal,
    total,
    cutlery,
    comment,
    schedule,
    paymentMethod,
  } =
    parsed.data;

  const slug = restaurantSlug.trim();
  const restaurant = await db.restaurant.findUnique({
    where: { slug },
    select: {
      id: true,
      codEnabled: true,
      riderPayPerKm: true,
      ...RESTAURANT_SERVICE_CHARGE_DB_SELECT,
    },
  });

  if (!restaurant) {
    return NextResponse.json({ error: 'Restaurant not found' }, { status: 404 });
  }

  const idempotencyKey = parseOrderIdempotencyKey(req);
  const idempotentHit = await respondIfIdempotentOrderExists(
    idempotencyKey,
    restaurant.id
  );
  if (idempotentHit) return idempotentHit;

  const computedSubtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  if (Math.abs(computedSubtotal - subtotal) > 0.02) {
    return NextResponse.json({ error: 'Subtotal does not match cart lines' }, { status: 400 });
  }

  const serviceCharges = parseRestaurantServiceCharges(restaurant);
  const { serviceChargeAmount, total: computedTotal } = computeCheckoutTotal(
    computedSubtotal,
    serviceCharges,
    'online'
  );
  if (!totalsMatch(computedTotal, total)) {
    return NextResponse.json(
      { error: 'Total does not match subtotal plus service charge' },
      { status: 400 }
    );
  }

  const menuIds = new Set<string>();
  for (const line of lines) {
    menuIds.add(line.menuItemId);
    for (const g of line.modifiers) {
      for (const s of g.selections) {
        if (!isPersonalizeModifierMenuItemId(s.menuItemId)) {
          menuIds.add(s.menuItemId);
        }
      }
    }
  }

  const branchId = orderInfo.storeId?.trim() || null;
  if (!branchId) {
    return NextResponse.json({ error: 'Invalid branch for this restaurant' }, { status: 400 });
  }

  const branch = await db.branch.findFirst({
    where: { id: branchId, restaurantId: restaurant.id, isActive: true },
    select: { id: true, latitude: true, longitude: true, deliveryRadiusKm: true },
  });

  if (!branch) {
    return NextResponse.json({ error: 'Invalid branch for this restaurant' }, { status: 400 });
  }

  if (orderType === 'delivery') {
    const { getRestaurantEntitlements, isPaidModule } = await import(
      '@/lib/entitlements'
    );
    const entitlements = await getRestaurantEntitlements(restaurant.id);
    if (isPaidModule(entitlements, 'delivery')) {
      return NextResponse.json(
        { error: 'Delivery is not included on your current plan.' },
        { status: 403 }
      );
    }
  }

  const cashOnDelivery =
    orderType === 'delivery' && isCashOnDeliveryMethod(paymentMethod);
  if (cashOnDelivery && !restaurant.codEnabled) {
    return NextResponse.json(
      { error: 'Cash on delivery is turned off' },
      { status: 403 }
    );
  }

  if (orderType === 'delivery') {
    const radiusError = deliveryRadiusBlockMessage({
      radiusKm: branch.deliveryRadiusKm,
      branchLat: branch.latitude,
      branchLng: branch.longitude,
      customerLat: orderInfo.latitude,
      customerLng: orderInfo.longitude,
    });
    if (radiusError) {
      return NextResponse.json({ error: radiusError }, { status: 400 });
    }
  }

  const menuRows = await db.menuItem.findMany({
    where: { restaurantId: restaurant.id, id: { in: [...menuIds] } },
    select: { id: true },
  });
  if (menuRows.length !== menuIds.size) {
    return NextResponse.json({ error: 'One or more menu items are invalid for this restaurant' }, { status: 400 });
  }

  const addressSnapshot = buildAddressSnapshot(orderType, orderInfo, cutlery, comment);
  const customerName = resolveWebCustomerName(orderType, orderInfo.addressName);
  const customerPhone =
    orderInfo.customerPhone?.trim() ||
    (orderType === 'pickUp' ? 'N/A' : '');

  try {
    const result = await db.$transaction(
      async (tx) => {
      const ticketDate = utcTicketDateFromNow();
      let ticketNumber = await allocateTicketNumber(tx, {
        restaurantId: restaurant.id,
        ticketDate,
        branchId,
      });

      const customer = await tx.customer.create({
        data: {
          restaurantId: restaurant.id,
          name: customerName,
          phone: customerPhone,
        },
        select: { id: true },
      });

      let order: Awaited<ReturnType<typeof tx.order.create>> | undefined;
      for (let attempt = 0; attempt < 8; attempt++) {
        try {
          order = await tx.order.create({
            data: {
              restaurantId: restaurant.id,
              branchId,
              customerId: customer.id,
              ticketDate,
              ticketNumber,
              status: 'pending',
              total: computedTotal,
              sourceType: OrderSourceType.ONLINE,
              address: addressSnapshot || null,
              cutleryRequested: cutlery,
              customerComment: comment?.trim() || null,
              orderScheduleMode: schedule?.mode ?? 'asap',
              orderScheduleSlot: schedule?.slot?.trim() || null,
              orderScheduleAt: schedule?.slotDateTime ? new Date(schedule.slotDateTime) : null,
              taxAmount: 0,
              discountAmount: 0,
              serviceChargeAmount,
              idempotencyKey: idempotencyKey ?? undefined,
            },
          });
          break;
        } catch (e) {
          if (!isTicketNumberConflict(e) || attempt >= 7) throw e;
          ticketNumber += 1;
        }
      }

      if (!order) {
        throw new Error('Failed to create order after ticket retries');
      }

      if (orderType === 'delivery') {
        const addressLine = [
          orderInfo.address?.trim(),
          orderInfo.apartment?.trim(),
          orderInfo.gateCode?.trim() ? `Gate ${orderInfo.gateCode.trim()}` : '',
        ]
          .filter(Boolean)
          .join(', ');
        await createQueuedDelivery(tx, {
          orderId: order.id,
          restaurantId: restaurant.id,
          branchId: branch.id,
          customerName,
          customerPhone,
          addressLine,
          branchLat: branch.latitude,
          branchLng: branch.longitude,
          customerLat: orderInfo.latitude ?? null,
          customerLng: orderInfo.longitude ?? null,
          payPerKm: restaurant.riderPayPerKm,
          cashDue: cashOnDelivery ? computedTotal : 0,
        });
      }

      await createOrderItemsWithModifiers(
        tx,
        order.id,
        lines.map((line) => ({
          menuItemId: line.menuItemId,
          productName: line.productName,
          quantity: line.quantity,
          price: line.unitPrice,
          variationId: line.variationId ?? null,
          modifiers: line.modifiers,
        }))
      );

      const ticket = await tx.kitchenTicket.create({
        data: {
          restaurantId: restaurant.id,
          orderId: order.id,
          status: 'pending',
          selectedMinutes: SELECTED_MINUTES_ONLINE,
        },
      });

      await tx.kitchenTicketItem.createMany({
        data: buildKitchenTicketItemRows(
          lines.map((line) => ({
            quantity: line.quantity,
            productName: line.productName,
            modifiers: line.modifiers.flatMap((group) =>
              group.selections.map((sel) => ({
                name: sel.name,
                quantity: 1,
                menuItemId: sel.menuItemId,
                groupName: group.groupName,
              }))
            ),
          }))
        ).map((row, sortOrder) => ({
          kitchenTicketId: ticket.id,
          productName: row.productName,
          quantity: row.quantity,
          sortOrder,
        })),
      });

      await tx.payment.create({
        data: {
          orderId: order.id,
          amount: computedTotal,
          status: 'pending',
          method: cashOnDelivery
            ? CASH_ON_DELIVERY_METHOD
            : paymentMethod?.trim() || 'Online checkout',
          restaurantId: restaurant.id,
        },
      });

      await consumeIngredientsForOrder(tx, {
        restaurantId: restaurant.id,
        branchId,
        orderId: order.id,
        lines: lines.map((line) => ({
          menuItemId: line.menuItemId,
          quantity: line.quantity,
          variationId: line.variationId,
          modifiers: line.modifiers,
        })),
      });

      return { order, ticketNumber };
      },
      { maxWait: 10_000, timeout: 30_000 }
    );

    publishOrderLifecycleUpdate({
      restaurantId: restaurant.id,
      branchId,
    });

    return NextResponse.json(
      {
        data: {
          orderId: result.order.id,
          shortOrderId: result.order.shortOrderId,
          restaurantId: restaurant.id,
          ticketNumber: result.ticketNumber,
        },
      },
      { status: 201 }
    );
  } catch (e) {
    if (isMajorIngredientOutOfStockError(e)) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    if (e instanceof Error && e.message.includes('Select a variation')) {
      return NextResponse.json({ error: e.message }, { status: 400 });
    }
    if (isPrismaUniqueViolation(e)) {
      const recovered = await recoverOrderFromIdempotencyConflict(
        idempotencyKey,
        restaurant.id
      );
      if (recovered) return recovered;
    }
    console.error(e);
    return NextResponse.json({ error: 'Failed to place order' }, { status: 500 });
  }
}
