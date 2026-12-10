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
import { MENU_ITEM_VARIATION_SELLABLE_WHERE } from '@/lib/menu/variation-sellable';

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

export type ViewMenuRecommendedItem = {
  id: string;
  urlId: string;
  name: string;
  imageUrl: string | null;
  price: number;
  salePrice: number | null;
};

export type ViewMenuOptionGroup = {
  name: string;
  required: boolean;
  /** Linked recommendation products (category / single product). */
  items: ViewMenuRecommendedItem[];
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

/** Progressive meta payload (compatible with useProgressiveCustomerMenu). */
export type ViewMenuCategoriesMeta = {
  restaurantName: string;
  branchId: string;
  branchUrlId: string;
  branchName: string;
  currencyCode: string;
  countryCode: string;
  menus: Array<{ id: string; name: string; imageUrl: string | null }>;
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

function mapViewMenuItem(
  item: {
    id: string;
    name: string;
    description: string | null;
    imageUrl: string | null;
    price: number;
    salePrice: number | null;
    updatedAt: Date;
    variations: Array<{
      id: string;
      name: string;
      title: string;
      priceDelta: number;
    }>;
  },
  slug: string
): ViewMenuItem {
  return {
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
}

const itemListSelect = {
  id: true,
  name: true,
  description: true,
  imageUrl: true,
  price: true,
  salePrice: true,
  categoryId: true,
  updatedAt: true,
  categoryLinks: {
    orderBy: { sortOrder: 'asc' as const },
    select: { categoryId: true },
  },
  variations: {
    where: MENU_ITEM_VARIATION_SELLABLE_WHERE,
    orderBy: { sortOrder: 'asc' as const },
    select: { id: true, name: true, title: true, priceDelta: true },
  },
};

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

async function resolveViewMenuContext(slug: string, branchId: string) {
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

  return { restaurant, branch, slug };
}

/** Categories shell only — items load per category. */
export async function loadViewMenuCategoriesMeta(
  slug: string,
  branchId: string
): Promise<ViewMenuCategoriesMeta | null> {
  const ctx = await resolveViewMenuContext(slug, branchId);
  if (!ctx) return null;
  const { restaurant, branch } = ctx;

  const categories = await db.menuCategory.findMany({
    where: {
      restaurantId: restaurant.id,
      ...CUSTOMER_MENU_CATEGORY_WHERE,
      ...categoryVisibleForBranch(branch.id),
    },
    orderBy: { sortOrder: 'asc' },
    select: { id: true, name: true, imageUrl: true, updatedAt: true },
  });

  return {
    restaurantName: restaurant.name,
    branchId: branch.id,
    branchUrlId: encodeUrlId(branch.id),
    branchName: branch.name,
    currencyCode: restaurant.currencyCode,
    countryCode: restaurant.countryCode,
    menus: categories.map((category) => ({
      id: category.id,
      name: category.name,
      imageUrl: resolveCategoryImageUrl(category, { slug }),
    })),
  };
}

/** Paginated products for one category. */
export async function loadViewMenuCategoryItems(
  slug: string,
  branchId: string,
  categoryId: string,
  page = 1,
  limit = 24
): Promise<{
  categoryId: string;
  items: ViewMenuItem[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
} | null> {
  const ctx = await resolveViewMenuContext(slug, branchId);
  if (!ctx) return null;
  const { restaurant, branch } = ctx;

  const category = await db.menuCategory.findFirst({
    where: {
      id: categoryId,
      restaurantId: restaurant.id,
      ...CUSTOMER_MENU_CATEGORY_WHERE,
      ...categoryVisibleForBranch(branch.id),
    },
    select: { id: true },
  });
  if (!category) return null;

  const safePage = Math.max(1, page);
  const safeLimit = Math.min(Math.max(1, limit), 48);
  const skip = (safePage - 1) * safeLimit;

  const where = {
    restaurantId: restaurant.id,
    isActive: true,
    OR: [
      { categoryId },
      { categoryLinks: { some: { categoryId } } },
    ],
  };

  const [total, rows] = await Promise.all([
    db.menuItem.count({ where }),
    db.menuItem.findMany({
      where,
      orderBy: [{ name: 'asc' }],
      skip,
      take: safeLimit,
      select: itemListSelect,
    }),
  ]);

  const items = rows.map((row) => mapViewMenuItem(row, slug));
  return {
    categoryId,
    items,
    page: safePage,
    limit: safeLimit,
    total,
    hasMore: skip + rows.length < total,
  };
}

/** Full catalog (legacy / fallback). */
export async function loadViewMenuCatalog(
  slug: string,
  branchId: string
): Promise<ViewMenuCatalog | null> {
  const meta = await loadViewMenuCategoriesMeta(slug, branchId);
  if (!meta) return null;
  if (meta.menus.length === 0) {
    return {
      restaurantName: meta.restaurantName,
      branchId: meta.branchId,
      branchUrlId: meta.branchUrlId,
      branchName: meta.branchName,
      currencyCode: meta.currencyCode,
      countryCode: meta.countryCode,
      categories: [],
    };
  }

  const categories: ViewMenuCategory[] = [];
  for (const menu of meta.menus) {
    const page = await loadViewMenuCategoryItems(
      slug,
      branchId,
      menu.id,
      1,
      200
    );
    const items = page?.items ?? [];
    if (items.length === 0) continue;
    categories.push({
      id: menu.id,
      name: menu.name,
      imageUrl: menu.imageUrl,
      items,
    });
  }

  return {
    restaurantName: meta.restaurantName,
    branchId: meta.branchId,
    branchUrlId: meta.branchUrlId,
    branchName: meta.branchName,
    currencyCode: meta.currencyCode,
    countryCode: meta.countryCode,
    categories,
  };
}

function mapRecommendedItem(
  item: {
    id: string;
    name: string;
    imageUrl: string | null;
    price: number;
    salePrice: number | null;
    updatedAt: Date;
  },
  slug: string
): ViewMenuRecommendedItem {
  return {
    id: item.id,
    urlId: encodeUrlId(item.id),
    name: item.name,
    imageUrl: itemImage(item, slug),
    price: item.price,
    salePrice: item.salePrice,
  };
}

export async function loadViewMenuProduct(
  slug: string,
  branchId: string,
  itemId: string
): Promise<
  | (ViewMenuProduct &
      Pick<
        ViewMenuCatalog,
        'restaurantName' | 'branchName' | 'currencyCode' | 'countryCode'
      >)
  | null
> {
  const ctx = await resolveViewMenuContext(slug, branchId);
  if (!ctx) return null;
  const { restaurant, branch } = ctx;

  const item = await db.menuItem.findFirst({
    where: {
      id: itemId,
      restaurantId: restaurant.id,
      isActive: true,
    },
    select: {
      ...itemListSelect,
      category: { select: { id: true, name: true } },
      categoryLinks: {
        orderBy: { sortOrder: 'asc' },
        take: 1,
        select: { category: { select: { id: true, name: true } } },
      },
    },
  });
  if (!item) return null;

  // Ensure item is visible for this branch (via its category).
  const homeCategory =
    item.categoryLinks[0]?.category ?? item.category ?? null;
  if (homeCategory) {
    const visible = await db.menuCategory.findFirst({
      where: {
        id: homeCategory.id,
        restaurantId: restaurant.id,
        ...CUSTOMER_MENU_CATEGORY_WHERE,
        ...categoryVisibleForBranch(branch.id),
      },
      select: { id: true },
    });
    if (!visible) return null;
  }

  const [groups, preferences] = await Promise.all([
    db.menuItemAttributeGroup.findMany({
      where: { menuItemId: itemId },
      orderBy: { sortOrder: 'asc' },
      select: {
        name: true,
        required: true,
        linkedProduct: {
          select: {
            id: true,
            name: true,
            imageUrl: true,
            price: true,
            salePrice: true,
            updatedAt: true,
            isActive: true,
          },
        },
        linkedCategory: {
          select: {
            name: true,
            items: {
              where: { isActive: true },
              orderBy: [{ name: 'asc' }],
              take: 24,
              select: {
                id: true,
                name: true,
                imageUrl: true,
                price: true,
                salePrice: true,
                updatedAt: true,
              },
            },
            itemLinks: {
              where: { menuItem: { isActive: true } },
              orderBy: { sortOrder: 'asc' },
              take: 24,
              select: {
                menuItem: {
                  select: {
                    id: true,
                    name: true,
                    imageUrl: true,
                    price: true,
                    salePrice: true,
                    updatedAt: true,
                  },
                },
              },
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

  const optionGroups: ViewMenuOptionGroup[] = groups
    .map((group) => {
      const byId = new Map<string, ViewMenuRecommendedItem>();
      for (const link of group.linkedCategory?.itemLinks ?? []) {
        byId.set(link.menuItem.id, mapRecommendedItem(link.menuItem, slug));
      }
      for (const row of group.linkedCategory?.items ?? []) {
        if (!byId.has(row.id)) byId.set(row.id, mapRecommendedItem(row, slug));
      }
      if (group.linkedProduct?.isActive) {
        byId.set(
          group.linkedProduct.id,
          mapRecommendedItem(group.linkedProduct, slug)
        );
      }
      // Don't recommend the product itself.
      byId.delete(itemId);

      const productName =
        group.linkedProduct?.isActive ? group.linkedProduct.name : null;
      const name =
        group.name || group.linkedCategory?.name || productName || '';
      return {
        name,
        required: group.required,
        items: [...byId.values()],
      };
    })
    .filter((group) => group.name.trim().length > 0);

  const categoryName =
    homeCategory?.name ??
    item.category?.name ??
    '';

  return {
    restaurantName: restaurant.name,
    branchName: branch.name,
    currencyCode: restaurant.currencyCode,
    countryCode: restaurant.countryCode,
    categoryName,
    ...mapViewMenuItem(item, slug),
    optionGroups,
    preferences: preferences.map((group) => ({
      name: group.parentName,
      options: group.options.map((option) => option.name),
    })),
  };
}
