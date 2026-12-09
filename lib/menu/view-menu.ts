import { db } from '@/lib/db';
import { encodeUrlId } from '@/lib/url-id';
import {
  CUSTOMER_MENU_CATEGORY_WHERE,
  categoryVisibleForBranch,
} from '@/lib/menu/category-visibility';
import {
  customerMenuItemImageUrl,
  resolveCategoryImageUrl,
} from '@/lib/menu/menu-item-image-utils';

export type ViewMenuVariation = {
  id: string;
  name: string;
  title: string;
  price: number;
};

export type ViewMenuItem = {
  id: string;
  /** Encrypted id for public URLs. */
  urlId: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  price: number;
  salePrice: number | null;
  variations: ViewMenuVariation[];
};

export type ViewMenuCategory = {
  id: string;
  name: string;
  imageUrl: string | null;
  items: ViewMenuItem[];
};

export type ViewMenuOptionGroup = {
  name: string;
  required: boolean;
  options: string[];
};

export type ViewMenuProduct = ViewMenuItem & {
  categoryName: string;
  optionGroups: ViewMenuOptionGroup[];
  preferences: { name: string; options: string[] }[];
};

export type ViewMenuCatalog = {
  restaurantName: string;
  branchId: string;
  /** Encrypted branch id for public URLs and QR codes. */
  branchUrlId: string;
  branchName: string;
  currencyCode: string;
  countryCode: string;
  categories: ViewMenuCategory[];
};

function itemImage(
  item: { id: string; imageUrl: string | null; updatedAt: Date },
  slug: string
) {
  const raw = item.imageUrl?.trim() ?? '';
  if (raw.startsWith('http')) return raw;
  if (!raw) return null;
  return customerMenuItemImageUrl(item.id, { slug, updatedAt: item.updatedAt });
}

/** Public view-only menu for a restaurant. Uses the requested branch when it is active. */
export async function viewMenuPathForSlug(
  slug: string,
  preferredBranchId?: string | null
): Promise<string | null> {
  const restaurant = await db.restaurant.findUnique({
    where: { slug },
    select: { id: true },
  });
  if (!restaurant) return null;

  const preferred = preferredBranchId?.trim();
  const branch = preferred
    ? await db.branch.findFirst({
        where: {
          id: preferred,
          restaurantId: restaurant.id,
          isActive: true,
        },
        select: { id: true },
      })
    : null;
  const fallback =
    branch ??
    (await db.branch.findFirst({
      where: { restaurantId: restaurant.id, isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true },
    }));
  if (!fallback) return null;
  return `/view-menu/${encodeURIComponent(slug)}/${encodeURIComponent(encodeUrlId(fallback.id))}`;
}

export async function loadViewMenuCatalog(
  slug: string,
  branchId: string
): Promise<ViewMenuCatalog | null> {
  const restaurant = await db.restaurant.findUnique({
    where: { slug },
    select: { id: true, name: true, currencyCode: true, countryCode: true },
  });
  if (!restaurant) return null;

  const branch = await db.branch.findFirst({
    where: { id: branchId, restaurantId: restaurant.id, isActive: true },
    select: { id: true, name: true },
  });
  if (!branch) return null;

  const categories = await db.menuCategory.findMany({
    where: {
      restaurantId: restaurant.id,
      ...CUSTOMER_MENU_CATEGORY_WHERE,
      ...categoryVisibleForBranch(branch.id),
    },
    orderBy: { sortOrder: 'asc' },
    select: { id: true, name: true, imageUrl: true, updatedAt: true },
  });
  const categoryIds = categories.map((category) => category.id);
  if (categoryIds.length === 0) {
    return {
      restaurantName: restaurant.name,
      branchId: branch.id,
      branchName: branch.name,
      currencyCode: restaurant.currencyCode,
      countryCode: restaurant.countryCode,
      branchUrlId: encodeUrlId(branch.id),
      categories: [],
    };
  }

  const items = await db.menuItem.findMany({
    where: {
      restaurantId: restaurant.id,
      isActive: true,
      OR: [
        { categoryId: { in: categoryIds } },
        { categoryLinks: { some: { categoryId: { in: categoryIds } } } },
      ],
    },
    select: {
      id: true,
      name: true,
      description: true,
      imageUrl: true,
      price: true,
      salePrice: true,
      categoryId: true,
      updatedAt: true,
      categoryLinks: {
        where: { categoryId: { in: categoryIds } },
        orderBy: { sortOrder: 'asc' },
        select: { categoryId: true },
      },
      variations: {
        where: {
          OR: [
            { restaurantVariationId: null },
            { restaurantVariation: { isActive: true } },
          ],
        },
        orderBy: { sortOrder: 'asc' },
        select: { id: true, name: true, title: true, priceDelta: true },
      },
    },
  });

  const byCategory = new Map<string, ViewMenuItem[]>();
  for (const item of items) {
    const viewItem: ViewMenuItem = {
      id: item.id,
      urlId: encodeUrlId(item.id),
      name: item.name,
      description: item.description,
      imageUrl: itemImage(item, slug),
      price: item.price,
      salePrice: item.salePrice,
      variations: item.variations.map((variation) => ({
        id: variation.id,
        name: variation.name,
        title: variation.title,
        price: variation.priceDelta,
      })),
    };
    const linked = item.categoryLinks.map((link) => link.categoryId);
    const homes = linked.length > 0 ? linked : [item.categoryId];
    for (const categoryId of homes) {
      if (!categoryIds.includes(categoryId)) continue;
      const list = byCategory.get(categoryId) ?? [];
      if (!list.some((row) => row.id === item.id)) list.push(viewItem);
      byCategory.set(categoryId, list);
    }
  }

  return {
    restaurantName: restaurant.name,
    branchId: branch.id,
    branchUrlId: encodeUrlId(branch.id),
    branchName: branch.name,
    currencyCode: restaurant.currencyCode,
    countryCode: restaurant.countryCode,
    categories: categories
      .map((category) => ({
        id: category.id,
        name: category.name,
        imageUrl: resolveCategoryImageUrl(category, { slug }),
        items: byCategory.get(category.id) ?? [],
      }))
      .filter((category) => category.items.length > 0),
  };
}

export async function loadViewMenuProduct(
  slug: string,
  branchId: string,
  itemId: string
): Promise<(ViewMenuProduct & Pick<ViewMenuCatalog, 'restaurantName' | 'branchName' | 'currencyCode' | 'countryCode'>) | null> {
  const catalog = await loadViewMenuCatalog(slug, branchId);
  if (!catalog) return null;

  let found: { item: ViewMenuItem; categoryName: string } | null = null;
  for (const category of catalog.categories) {
    const item = category.items.find((row) => row.id === itemId);
    if (item) {
      found = { item, categoryName: category.name };
      break;
    }
  }
  if (!found) return null;

  const [groups, preferences] = await Promise.all([
    db.menuItemAttributeGroup.findMany({
      where: { menuItemId: itemId },
      orderBy: { sortOrder: 'asc' },
      select: {
        name: true,
        required: true,
        linkedProduct: { select: { name: true, isActive: true } },
        linkedCategory: {
          select: {
            name: true,
            items: {
              where: { isActive: true },
              select: { name: true },
              take: 40,
            },
            itemLinks: {
              where: { menuItem: { isActive: true } },
              orderBy: { sortOrder: 'asc' },
              take: 40,
              select: { menuItem: { select: { name: true } } },
            },
          },
        },
      },
    }),
    db.menuItemPersonalizeGroup.findMany({
      where: { menuItemId: itemId },
      orderBy: { sortOrder: 'asc' },
      select: {
        parentName: true,
        options: {
          orderBy: { sortOrder: 'asc' },
          select: { name: true },
        },
      },
    }),
  ]);

  const optionGroups: ViewMenuOptionGroup[] = groups.map((group) => {
    const fromCategory = [
      ...(group.linkedCategory?.itemLinks.map((link) => link.menuItem.name) ?? []),
      ...(group.linkedCategory?.items.map((item) => item.name) ?? []),
    ];
    const unique = [...new Set(fromCategory.filter(Boolean))];
    const productName =
      group.linkedProduct?.isActive ? group.linkedProduct.name : null;
    return {
      name: group.name || group.linkedCategory?.name || productName || '',
      required: group.required,
      options: unique.length > 0 ? unique : productName ? [productName] : [],
    };
  }).filter((group) => group.name.trim().length > 0);

  return {
    restaurantName: catalog.restaurantName,
    branchName: catalog.branchName,
    currencyCode: catalog.currencyCode,
    countryCode: catalog.countryCode,
    categoryName: found.categoryName,
    ...found.item,
    optionGroups,
    preferences: preferences.map((group) => ({
      name: group.parentName,
      options: group.options.map((option) => option.name),
    })),
  };
}
