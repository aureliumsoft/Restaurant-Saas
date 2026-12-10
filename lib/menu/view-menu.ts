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
import {
  MENU_ITEM_CATEGORY_LINK_DATE_ORDER,
  MENU_ITEM_DATE_ORDER,
} from '@/lib/menu/product-order';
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

/** Progressive meta / browse payload (compatible with useProgressiveCustomerMenu). */
export type ViewMenuCategoriesMeta = {
  restaurantName: string;
  branchId: string;
  branchUrlId: string;
  branchName: string;
  currencyCode: string;
  countryCode: string;
  menus: Array<{
    id: string;
    name: string;
    imageUrl: string | null;
    items?: ViewMenuItem[];
  }>;
};

const VIEW_MENU_CACHE_MS = 60_000;
const VIEW_MENU_PRODUCT_CACHE_MS = 120_000;

type CacheEntry<T> = { at: number; data: T };

const metaCache = new Map<string, CacheEntry<ViewMenuCategoriesMeta>>();
const metaInflight = new Map<string, Promise<ViewMenuCategoriesMeta | null>>();
const browseCache = new Map<string, CacheEntry<ViewMenuCategoriesMeta>>();
const browseInflight = new Map<string, Promise<ViewMenuCategoriesMeta | null>>();
const categoryItemsCache = new Map<
  string,
  CacheEntry<{
    categoryId: string;
    items: ViewMenuItem[];
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  }>
>();
const categoryItemsInflight = new Map<
  string,
  Promise<{
    categoryId: string;
    items: ViewMenuItem[];
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  } | null>
>();
const productCache = new Map<
  string,
  CacheEntry<
    ViewMenuProduct &
      Pick<
        ViewMenuCatalog,
        'restaurantName' | 'branchName' | 'currencyCode' | 'countryCode'
      >
  >
>();
const productInflight = new Map<
  string,
  Promise<
    | (ViewMenuProduct &
        Pick<
          ViewMenuCatalog,
          'restaurantName' | 'branchName' | 'currencyCode' | 'countryCode'
        >)
    | null
  >
>();

function cacheKey(parts: Array<string | number>) {
  return parts.join('|');
}

function readCache<T>(map: Map<string, CacheEntry<T>>, key: string, ttl: number) {
  const hit = map.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at >= ttl) {
    map.delete(key);
    return null;
  }
  return hit.data;
}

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
    variations?: Array<{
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
    variations: (item.variations ?? []).map((variation) => ({
      id: variation.id,
      name: variation.name,
      title: variation.title,
      price: variation.priceDelta,
    })),
  };
}

/** Catalog cards — skip variations for faster browse / category pages. */
const itemBrowseSelect = {
  id: true,
  name: true,
  description: true,
  imageUrl: true,
  price: true,
  salePrice: true,
  categoryId: true,
  updatedAt: true,
} as const;

const itemDetailSelect = {
  ...itemBrowseSelect,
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

async function loadViewMenuCategoriesMetaUncached(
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

/** Categories shell only — items load per category. */
export async function loadViewMenuCategoriesMeta(
  slug: string,
  branchId: string
): Promise<ViewMenuCategoriesMeta | null> {
  const key = cacheKey(['meta', slug, branchId]);
  const hit = readCache(metaCache, key, VIEW_MENU_CACHE_MS);
  if (hit) return hit;
  const pending = metaInflight.get(key);
  if (pending) return pending;
  const request = loadViewMenuCategoriesMetaUncached(slug, branchId)
    .then((data) => {
      if (data) metaCache.set(key, { at: Date.now(), data });
      return data;
    })
    .finally(() => {
      metaInflight.delete(key);
    });
  metaInflight.set(key, request);
  return request;
}

async function loadViewMenuBrowseUncached(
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

  const categoryIds = categories.map((category) => category.id);
  const idsByCategory = new Map<string, string[]>();
  const seenByCategory = new Map<string, Set<string>>();
  const pushId = (categoryId: string, itemId: string) => {
    const seen = seenByCategory.get(categoryId) ?? new Set<string>();
    if (seen.has(itemId)) return;
    seen.add(itemId);
    seenByCategory.set(categoryId, seen);
    const list = idsByCategory.get(categoryId) ?? [];
    list.push(itemId);
    idsByCategory.set(categoryId, list);
  };

  if (categoryIds.length > 0) {
    const [links, legacyItems] = await Promise.all([
      db.menuItemCategory.findMany({
        where: {
          categoryId: { in: categoryIds },
          menuItem: { isActive: true },
        },
        orderBy: [...MENU_ITEM_CATEGORY_LINK_DATE_ORDER],
        select: { categoryId: true, menuItemId: true },
      }),
      db.menuItem.findMany({
        where: {
          restaurantId: restaurant.id,
          categoryId: { in: categoryIds },
          isActive: true,
        },
        orderBy: [...MENU_ITEM_DATE_ORDER],
        select: { id: true, categoryId: true },
      }),
    ]);
    for (const link of links) pushId(link.categoryId, link.menuItemId);
    for (const item of legacyItems) pushId(item.categoryId, item.id);
  }

  const pageIds = [...new Set([...idsByCategory.values()].flat())];
  const rows =
    pageIds.length === 0
      ? []
      : await db.menuItem.findMany({
          where: { id: { in: pageIds }, isActive: true },
          select: itemBrowseSelect,
        });
  const byId = new Map(
    rows.map((row) => [row.id, mapViewMenuItem(row, slug)] as const)
  );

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
      items: (idsByCategory.get(category.id) ?? [])
        .map((id) => byId.get(id))
        .filter((item): item is ViewMenuItem => Boolean(item)),
    })),
  };
}

/**
 * Whole view-menu catalog in one round of queries (website/kiosk style).
 * Progressive category fetches remain as fallback.
 */
export async function loadViewMenuBrowse(
  slug: string,
  branchId: string
): Promise<ViewMenuCategoriesMeta | null> {
  const key = cacheKey(['browse', slug, branchId]);
  const hit = readCache(browseCache, key, VIEW_MENU_CACHE_MS);
  if (hit) return hit;
  const pending = browseInflight.get(key);
  if (pending) return pending;
  const request = loadViewMenuBrowseUncached(slug, branchId)
    .then((data) => {
      if (data) browseCache.set(key, { at: Date.now(), data });
      return data;
    })
    .finally(() => {
      browseInflight.delete(key);
    });
  browseInflight.set(key, request);
  return request;
}

async function loadViewMenuCategoryItemsUncached(
  slug: string,
  branchId: string,
  categoryId: string,
  page = 1,
  limit = 200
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
  const safeLimit = Math.min(Math.max(1, limit), 200);
  const skip = (safePage - 1) * safeLimit;

  const where = {
    restaurantId: restaurant.id,
    isActive: true,
    OR: [{ categoryId }, { categoryLinks: { some: { categoryId } } }],
  };

  // Fetch limit+1 instead of a separate COUNT for faster pages.
  const rows = await db.menuItem.findMany({
    where,
    orderBy: [{ name: 'asc' }],
    skip,
    take: safeLimit + 1,
    select: itemBrowseSelect,
  });
  const hasMore = rows.length > safeLimit;
  const pageRows = hasMore ? rows.slice(0, safeLimit) : rows;
  const items = pageRows.map((row) => mapViewMenuItem(row, slug));

  return {
    categoryId,
    items,
    page: safePage,
    limit: safeLimit,
    total: skip + items.length + (hasMore ? 1 : 0),
    hasMore,
  };
}

/** Paginated products for one category. */
export async function loadViewMenuCategoryItems(
  slug: string,
  branchId: string,
  categoryId: string,
  page = 1,
  limit = 200
): Promise<{
  categoryId: string;
  items: ViewMenuItem[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
} | null> {
  const key = cacheKey(['cat', slug, branchId, categoryId, page, limit]);
  const hit = readCache(categoryItemsCache, key, VIEW_MENU_CACHE_MS);
  if (hit) return hit;
  const pending = categoryItemsInflight.get(key);
  if (pending) return pending;
  const request = loadViewMenuCategoryItemsUncached(
    slug,
    branchId,
    categoryId,
    page,
    limit
  )
    .then((data) => {
      if (data) categoryItemsCache.set(key, { at: Date.now(), data });
      return data;
    })
    .finally(() => {
      categoryItemsInflight.delete(key);
    });
  categoryItemsInflight.set(key, request);
  return request;
}

/** Full catalog (legacy / fallback) — prefers the one-shot browse path. */
export async function loadViewMenuCatalog(
  slug: string,
  branchId: string
): Promise<ViewMenuCatalog | null> {
  const browse = await loadViewMenuBrowse(slug, branchId);
  if (!browse) return null;
  return {
    restaurantName: browse.restaurantName,
    branchId: browse.branchId,
    branchUrlId: browse.branchUrlId,
    branchName: browse.branchName,
    currencyCode: browse.currencyCode,
    countryCode: browse.countryCode,
    categories: browse.menus
      .map((menu) => ({
        id: menu.id,
        name: menu.name,
        imageUrl: menu.imageUrl,
        items: menu.items ?? [],
      }))
      .filter((category) => category.items.length > 0),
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

async function loadViewMenuProductUncached(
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
      ...itemDetailSelect,
      category: {
        select: {
          id: true,
          name: true,
          showInFront: true,
          hiddenBranches: {
            where: { branchId: branch.id },
            select: { branchId: true },
          },
        },
      },
      categoryLinks: {
        orderBy: { sortOrder: 'asc' },
        select: {
          category: {
            select: {
              id: true,
              name: true,
              showInFront: true,
              hiddenBranches: {
                where: { branchId: branch.id },
                select: { branchId: true },
              },
            },
          },
        },
      },
    },
  });
  if (!item) return null;

  // Browse only lists showInFront categories. Detail pages and recommendation
  // deep-links must still open for any active product on this restaurant.
  // Prefer a front, branch-visible category name when available.
  const linkedCategories = [
    ...item.categoryLinks.map((link) => link.category),
    item.category,
  ].filter(
    (
      category
    ): category is {
      id: string;
      name: string;
      showInFront: boolean;
      hiddenBranches: Array<{ branchId: string }>;
    } => Boolean(category)
  );
  const branchVisible = linkedCategories.filter(
    (category) => category.hiddenBranches.length === 0
  );
  const homeCategory =
    branchVisible.find((category) => category.showInFront) ??
    branchVisible[0] ??
    linkedCategories[0] ??
    null;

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

  const categoryName = homeCategory?.name ?? item.category?.name ?? '';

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
  const key = cacheKey(['product', slug, branchId, itemId]);
  const hit = readCache(productCache, key, VIEW_MENU_PRODUCT_CACHE_MS);
  if (hit) return hit;
  const pending = productInflight.get(key);
  if (pending) return pending;
  const request = loadViewMenuProductUncached(slug, branchId, itemId)
    .then((data) => {
      if (data) productCache.set(key, { at: Date.now(), data });
      return data;
    })
    .finally(() => {
      productInflight.delete(key);
    });
  productInflight.set(key, request);
  return request;
}
