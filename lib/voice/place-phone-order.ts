import { z } from 'zod';

import { db } from '@/lib/db';
import {
  effectiveMenuItemUnitPrice,
  productUnitPriceWithVariation,
} from '@/lib/menu/recommendation-addon-price';
import {
  createCustomerOrder,
  type CreateCustomerOrderResult,
} from '@/lib/orders/create-customer-order';
import {
  computeCheckoutTotal,
  parseRestaurantServiceCharges,
  RESTAURANT_SERVICE_CHARGE_DB_SELECT,
} from '@/lib/restaurant-service-charge';

import type { VoiceCallTarget } from '@/lib/voice/resolve-call-target';

const lineSchema = z.object({
  menuItemId: z.string().uuid(),
  quantity: z.number().int().min(1).max(20),
  variationId: z.string().uuid().optional().nullable(),
});

export const phoneOrderBodySchema = z.object({
  restaurantSlug: z.string().min(1).max(200).optional(),
  calledNumber: z.string().min(3).max(40).optional(),
  customerName: z.string().trim().min(1).max(120),
  customerPhone: z.string().trim().min(5).max(40),
  orderType: z.enum(['delivery', 'pickUp']),
  address: z.string().trim().max(300).optional(),
  note: z.string().trim().max(500).optional(),
  lines: z.array(lineSchema).min(1).max(40),
});

export type PhoneOrderBody = z.infer<typeof phoneOrderBodySchema>;

export type PlacedPhoneOrder = {
  orderId: string;
  shortOrderId: string;
  ticketNumber: number | null;
  total: number;
  currencyCode: string;
  summary: string;
};

function money(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function placePhoneOrder(options: {
  target: VoiceCallTarget;
  body: PhoneOrderBody;
  idempotencyKey: string | null;
}): Promise<
  | { ok: true; order: PlacedPhoneOrder }
  | { ok: false; status: number; error: string; result?: CreateCustomerOrderResult }
> {
  const { target, body } = options;
  if (body.orderType === 'delivery' && !target.restaurant.deliveryEnabled) {
    return {
      ok: false,
      status: 403,
      error: 'Delivery is not available for this restaurant',
    };
  }
  if (body.orderType === 'delivery' && !body.address?.trim()) {
    return {
      ok: false,
      status: 400,
      error: 'A delivery address is required',
    };
  }

  const menuIds = [...new Set(body.lines.map((line) => line.menuItemId))];
  const items = await db.menuItem.findMany({
    where: {
      restaurantId: target.restaurant.id,
      id: { in: menuIds },
      isActive: true,
      planQuotaLocked: false,
    },
    select: {
      id: true,
      name: true,
      price: true,
      salePrice: true,
      variations: {
        select: { id: true, name: true, title: true, priceDelta: true },
      },
    },
  });
  const byId = new Map(items.map((item) => [item.id, item]));

  const priced: {
    menuItemId: string;
    quantity: number;
    unitPrice: number;
    productName: string;
    variationId: string | null;
  }[] = [];

  for (const line of body.lines) {
    const item = byId.get(line.menuItemId);
    if (!item) {
      return {
        ok: false,
        status: 400,
        error: 'One or more items are not on this restaurant menu',
      };
    }
    const base = effectiveMenuItemUnitPrice(item.price, item.salePrice);
    const variations = item.variations.map((variation) => ({
      priceDelta: variation.priceDelta,
    }));
    let variationId = line.variationId?.trim() || null;
    let unitPrice = productUnitPriceWithVariation(base, null, variations);
    let productName = item.name.trim();
    if (item.variations.length > 0) {
      const chosen = variationId
        ? item.variations.find((variation) => variation.id === variationId)
        : item.variations.length === 1
          ? item.variations[0]
          : null;
      if (!chosen) {
        const sizes = item.variations
          .map((variation) => variation.title || variation.name)
          .join(', ');
        return {
          ok: false,
          status: 400,
          error: `${item.name} needs a size. Choices: ${sizes}`,
        };
      }
      variationId = chosen.id;
      unitPrice = productUnitPriceWithVariation(
        base,
        chosen.priceDelta,
        variations
      );
      const sizeName = (chosen.title || chosen.name).trim();
      productName = `${productName} (${sizeName})`;
    } else if (variationId) {
      return {
        ok: false,
        status: 400,
        error: `${item.name} does not have that size`,
      };
    }
    priced.push({
      menuItemId: item.id,
      quantity: line.quantity,
      unitPrice: money(unitPrice),
      productName,
      variationId,
    });
  }

  const subtotal = money(
    priced.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0)
  );
  const chargeRow = await db.restaurant.findUnique({
    where: { id: target.restaurant.id },
    select: RESTAURANT_SERVICE_CHARGE_DB_SELECT,
  });
  if (!chargeRow) {
    return { ok: false, status: 404, error: 'Restaurant not found' };
  }
  const { total } = computeCheckoutTotal(
    subtotal,
    parseRestaurantServiceCharges(chargeRow),
    'online'
  );
  const paymentMethod =
    body.orderType === 'delivery' ? 'Pay on delivery' : 'Pay on pickup';
  const note = body.note?.trim();

  const result = await createCustomerOrder({
    origin: 'phone',
    idempotencyKey: options.idempotencyKey,
    data: {
      restaurantSlug: target.restaurant.slug,
      orderType: body.orderType,
      lines: priced.map((line) => ({
        menuItemId: line.menuItemId,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        productName: line.productName,
        variationId: line.variationId,
        modifiers: [],
      })),
      subtotal,
      total,
      cutlery: false,
      comment: note ? `Phone order. ${note}` : 'Phone order',
      paymentStatus: 'pending',
      paymentMethod,
      orderInfo: {
        mode: body.orderType,
        restaurantName: target.restaurant.name,
        restaurantSlug: target.restaurant.slug,
        storeId: target.branch.id,
        storeName: target.branch.name,
        storeAddress: target.branch.address,
        addressName: body.customerName.trim(),
        customerPhone: body.customerPhone.trim(),
        address: body.orderType === 'delivery' ? body.address?.trim() : null,
      },
    },
  });

  if (!result.ok) {
    if (result.status === 200 && result.response) {
      return { ok: false, status: 200, error: 'idempotent', result };
    }
    const error =
      typeof result.error === 'string' ? result.error : 'Failed to place order';
    return { ok: false, status: result.status, error };
  }

  const summary = priced
    .map((line) => `${line.quantity} ${line.productName}`)
    .join(', ');

  return {
    ok: true,
    order: {
      orderId: result.orderId,
      shortOrderId: result.shortOrderId,
      ticketNumber: result.ticketNumber,
      total,
      currencyCode: target.restaurant.currencyCode,
      summary,
    },
  };
}
