import { db } from '@/lib/db';
import {
  effectiveMenuItemUnitPrice,
  productUnitPriceWithVariation,
} from '@/lib/menu/recommendation-addon-price';

export type VoiceMenuSize = {
  id: string;
  name: string;
  price: number;
};

export type VoiceMenuItem = {
  id: string;
  name: string;
  category: string;
  description: string | null;
  price: number;
  sizes: VoiceMenuSize[];
};

function money(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function loadVoiceMenu(
  restaurantId: string,
  branchId: string
): Promise<VoiceMenuItem[]> {
  const hidden = await db.menuCategoryHiddenBranch.findMany({
    where: { branchId },
    select: { categoryId: true },
  });
  const hiddenIds = hidden.map((row) => row.categoryId);

  const items = await db.menuItem.findMany({
    where: {
      restaurantId,
      isActive: true,
      planQuotaLocked: false,
      ...(hiddenIds.length > 0 ? { categoryId: { notIn: hiddenIds } } : {}),
    },
    select: {
      id: true,
      name: true,
      description: true,
      price: true,
      salePrice: true,
      category: { select: { name: true } },
      variations: {
        orderBy: { sortOrder: 'asc' },
        select: { id: true, name: true, title: true, priceDelta: true },
      },
    },
    orderBy: { name: 'asc' },
    take: 400,
  });

  return items.map((item) => {
    const base = effectiveMenuItemUnitPrice(item.price, item.salePrice);
    const variations = item.variations.map((variation) => ({
      priceDelta: variation.priceDelta,
    }));
    const sizes = item.variations.map((variation) => ({
      id: variation.id,
      name: (variation.title || variation.name).trim(),
      price: money(
        productUnitPriceWithVariation(base, variation.priceDelta, variations)
      ),
    }));
    const price =
      sizes.length > 0
        ? money(productUnitPriceWithVariation(base, null, variations))
        : money(base);
    const description = item.description?.trim() || null;
    return {
      id: item.id,
      name: item.name.trim(),
      category: item.category?.name?.trim() || '',
      description:
        description && description.length > 180
          ? `${description.slice(0, 177)}...`
          : description,
      price,
      sizes,
    };
  });
}
