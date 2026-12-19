'use client';

import { IconBrandGoogleFilled } from '@tabler/icons-react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Bell,
  Check,
  ClipboardList,
  Loader2,
  Minus,
  Plus,
  QrCode,
  Receipt,
  ShoppingBag,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';

import { useCustomerAccount } from '@/components/customer-app/customer-account-context';
import { LanguageSwitcher } from '@/components/main/language-switcher';
import { LazyMenuProductImage } from '@/components/menu/lazy-menu-product-image';
import {
  CategoryPillSkeleton,
  ProductCardSkeletonGrid,
} from '@/components/menu/product-card-skeleton';
import {
  ProductCustomizeDialog,
  type AttributeGroup,
  type SelectedProductVariation,
} from '@/components/order/product-customize-dialog';
import type { PersonalizeGroup } from '@/components/order/personalize-options-section';
import { Button } from '@/components/ui/button';
import { useProgressiveCustomerMenu } from '@/hooks/use-progressive-customer-menu';
import { useRestaurantRegional } from '@/hooks/use-restaurant-regional';
import {
  cartLineTotal,
  cartLineUnitTotal,
} from '@/lib/cart-normalize';
import { compactCartImageUrl } from '@/lib/cart-storage';
import {
  buildKioskMenuCategoriesUrl,
  buildKioskMenuCategoryItemsUrl,
} from '@/lib/customer-menu-client';
import { normalizeUiLanguage } from '@/lib/i18n/language-cookie';
import {
  hasKioskQrTableVisit,
  markKioskQrTableVisit,
} from '@/lib/kiosk-qr-context-storage';
import { resolveBilingualText } from '@/lib/menu/bilingual-text';
import { buildCustomerAttributeGroup } from '@/lib/menu/build-customer-attribute-group';
import {
  loadCustomerMenuProductDetailProgressive,
  overlayLiveCatalogPrices,
  WEBSITE_DETAIL_CACHE_TTL_MS,
} from '@/lib/menu/fetch-menu-product-detail';
import { customerMenuItemImageUrl } from '@/lib/menu/menu-item-image-utils';
import { productNeedsCustomizeDialog } from '@/lib/menu/personalize-options';
import { effectiveUnitPrice } from '@/lib/menu-item-pricing';
import { submitKioskOrder } from '@/lib/offline/submit-order';
import { qrOrderCartStorageKey, qrOrderTableDeepLink } from '@/lib/qr-order-path';
import {
  buildCustomerLightSurfaceVars,
  buildThemeCssVars,
} from '@/lib/restaurant-theme';
import {
  parseRestaurantServiceCharges,
  resolveServiceChargeAmount,
  type RestaurantServiceCharges,
} from '@/lib/restaurant-service-charge';
import type { TableOrderDisplayStatus } from '@/lib/table-guest-status';
import { cn } from '@/lib/utils';

type Screen = 'gate' | 'signin' | 'home' | 'menu' | 'cart' | 'track' | 'bill' | 'success';

type CartModifierSelection = {
  attributeGroupId: string;
  groupName: string;
  parentSelectionKey?: string;
  selections: { menuItemId: string; name: string; unitPrice: number }[];
};

type CartLine = {
  lineId: string;
  menuItemId: string;
  productName: string;
  description: string | null;
  imageUrl: string | null;
  baseUnitPrice: number;
  quantity: number;
  variationId: string | null;
  variationName: string | null;
  variationPriceDelta: number;
  modifiers: CartModifierSelection[];
  modifiersSignature: string;
};

type QrMenuProduct = {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  hasImage?: boolean;
  price: number;
  salePrice: number | null;
  categoryId: string;
  variations?: {
    id: string;
    name?: string;
    title?: string;
    imageUrl?: string | null;
    swatchHex: string | null;
    priceDelta: number;
    sortOrder: number;
    restaurantVariationId?: string | null;
    variationShortLabel?: string | null;
  }[];
  attributeGroups?: {
    id: string;
    name?: string;
    selectionType?: 'SINGLE' | 'MULTIPLE';
    sourceType?: 'CATEGORY' | 'PRODUCT' | string | null;
    required?: boolean;
    minItems?: number | null;
    maxItems?: number | null;
    linkedProduct?: {
      id?: string;
      name?: string;
      description?: string | null;
      imageUrl?: string | null;
      price?: number;
      salePrice?: number | null;
      attributeGroups?: unknown[] | null;
      needsNestedSheet?: boolean;
    } | null;
    linkedCategory?: {
      id?: string;
      name?: string;
      items?: {
        id: string;
        name: string;
        description: string | null;
        imageUrl: string | null;
        price: number;
        salePrice: number | null;
      }[] | null;
    } | null;
    sortOrder?: number;
  }[];
  personalizeGroups?: PersonalizeGroup[];
};

type SessionOrder = {
  id: string;
  shortOrderId: string;
  ticketNumber: number | null;
  displayStatus: TableOrderDisplayStatus;
  total: number;
  paymentStatus: string;
  itemCount: number;
  items: { quantity: number; name: string; unitPrice?: number }[];
  createdAt: string;
};

type TableSessionData = {
  table: {
    id: string;
    name: string;
    status: string;
    branchId: string | null;
    guestEmail?: string | null;
  };
  dineInPaymentTiming: 'ON_LEAVE' | 'BEFORE_KITCHEN';
  unpaidTotal: number;
  billTotal: number;
  canRequestBill: boolean;
  staffRequestOpen: boolean;
  billRequestOpen: boolean;
  orders: SessionOrder[];
};

type FlyRect = { left: number; top: number; width: number; height: number };

type FlyPiece = {
  id: string;
  from: FlyRect;
  to: FlyRect;
  imageUrl: string | null;
};

const PRODUCT_GRID = 'qr-order-product-grid';

type Props = {
  slug: string;
  restaurantName: string;
  branchId: string;
  branchUrlId: string;
  tableId: string;
  tableUrlId: string;
  themePrimaryColor: string | null;
  logoUrl: string | null;
};

const PAGE_MOTION = {
  initial: { opacity: 1, x: 28 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 1, x: -20 },
  transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
};

function modifiersSignature(
  mods: CartModifierSelection[],
  variationId: string | null
) {
  return [...mods]
    .sort((a, b) => a.attributeGroupId.localeCompare(b.attributeGroupId))
    .map(
      (m) =>
        `${m.attributeGroupId}:${m.selections
          .map((s) => `${s.menuItemId}:${s.name}`)
          .sort()
          .join(',')}`
    )
    .join('|')
    .concat(`::v:${variationId ?? ''}`);
}

function loadCart(key: string): CartLine[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as CartLine[]) : [];
  } catch {
    return [];
  }
}

function saveCart(key: string, cart: CartLine[]) {
  try {
    localStorage.setItem(key, JSON.stringify(cart));
  } catch {
    // ignore quota
  }
}

function tableLabel(name: string | undefined, fallback: string) {
  const raw = name?.trim() ?? '';
  if (!raw) return fallback;
  return /^(table|mesa)\b/i.test(raw) ? raw : `${fallback} ${raw}`;
}

function statusLabel(
  status: TableOrderDisplayStatus,
  t: (key: string) => string
) {
  switch (status) {
    case 'held':
      return t('kiosk.tableHub.statusHeld');
    case 'preparing':
      return t('kiosk.tableHub.statusPreparing');
    case 'ready':
      return t('kiosk.tableHub.statusReady');
    case 'served':
      return t('kiosk.tableHub.statusServed');
    case 'canceled':
      return t('kiosk.tableHub.statusCanceled');
    default:
      return status;
  }
}

export function QrOrderApp({
  slug,
  restaurantName,
  branchId,
  branchUrlId,
  tableId,
  tableUrlId,
  themePrimaryColor,
  logoUrl,
}: Props) {
  const { t, i18n } = useTranslation();
  const uiLang = normalizeUiLanguage(i18n.resolvedLanguage ?? i18n.language);
  const { account, loading: accountLoading } = useCustomerAccount();
  const { formatMoney } = useRestaurantRegional(slug);
  const cartKey = qrOrderCartStorageKey(slug, branchId, tableId || 'none');
  const cartBarRef = useRef<HTMLDivElement | null>(null);
  const cartFlyTargetRef = useRef<HTMLSpanElement | null>(null);
  const lastFlyOriginRef = useRef<DOMRect | null>(null);
  const landingRef = useRef<Screen | null>(null);

  const [screen, setScreen] = useState<Screen>('gate');
  const [session, setSession] = useState<TableSessionData | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [customizeProduct, setCustomizeProduct] = useState<QrMenuProduct | null>(
    null
  );
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [customizeLoading, setCustomizeLoading] = useState(false);
  const [customizeHydrating, setCustomizeHydrating] = useState(false);
  const customizeLoadTokenRef = useRef(0);
  const [placing, setPlacing] = useState(false);
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const [sendingStaff, setSendingStaff] = useState(false);
  const [staffSubmitted, setStaffSubmitted] = useState(false);
  const [billFlash, setBillFlash] = useState(false);
  const [fly, setFly] = useState<FlyPiece | null>(null);
  const [cartBump, setCartBump] = useState(false);
  const [flyMounted, setFlyMounted] = useState(false);

  useEffect(() => {
    setFlyMounted(true);
  }, []);

  const signedIn = Boolean(account);
  const returningVisit =
    Boolean(tableId) && hasKioskQrTableVisit(slug, tableId);
  const deferProducts =
    !signedIn ||
    screen === 'signin' ||
    screen === 'gate' ||
    screen === 'home' ||
    screen === 'track' ||
    screen === 'bill' ||
    screen === 'success';

  const categoryItemsUrl = useCallback(
    (id: string, page: number, limit: number) =>
      buildKioskMenuCategoryItemsUrl(slug, id, branchId, { page, limit }),
    [slug, branchId]
  );

  const {
    restaurantMeta,
    categories,
    categoriesLoading,
    error: menuError,
  } = useProgressiveCustomerMenu<QrMenuProduct>({
    categoriesUrl: buildKioskMenuCategoriesUrl(slug, branchId),
    categoryItemsUrl,
    enabled: Boolean(slug && branchId && signedIn && tableId),
    batchSize: 200,
    categoryConcurrency: 4,
    retainKey: slug && branchId ? `qr-order-chunks:${slug}:${branchId}` : null,
    deferProducts,
  });

  const products = useMemo(
    () =>
      categories.flatMap((category) =>
        category.items.map((item) => ({ ...item, categoryId: category.id }))
      ),
    [categories]
  );

  const themePrimary =
    (restaurantMeta?.themePrimaryColor as string | null) ?? themePrimaryColor;
  const themeVars = {
    ...buildCustomerLightSurfaceVars(themePrimary),
    ...buildThemeCssVars(themePrimary),
  } as CSSProperties;

  const serviceCharges = (restaurantMeta?.serviceCharges ??
    parseRestaurantServiceCharges(undefined)) as RestaurantServiceCharges;
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const cartSubtotal = cart.reduce((sum, line) => sum + cartLineTotal(line), 0);
  const serviceChargeAmount = resolveServiceChargeAmount(serviceCharges, 'kiosk');
  const cartGrandTotal = cartSubtotal + (cart.length > 0 ? serviceChargeAmount : 0);
  const displayName =
    String(restaurantMeta?.name ?? restaurantName) || restaurantName;
  const displayLogo =
    (restaurantMeta?.logoUrl as string | null) ?? logoUrl;

  useEffect(() => {
    setCart(loadCart(cartKey));
  }, [cartKey]);

  const persistCart = useCallback(
    (next: CartLine[]) => {
      setCart(next);
      saveCart(cartKey, next);
    },
    [cartKey]
  );

  const loadSession = useCallback(async () => {
    if (!slug || !tableId) return;
    const qs = new URLSearchParams({
      restaurantSlug: slug,
      tableId,
      branchId,
      auth: '1',
    });
    const res = await fetch(`/api/kiosk/table-session?${qs.toString()}`, {
      cache: 'no-store',
    });
    const body = (await res.json().catch(() => ({}))) as {
      data?: TableSessionData;
      error?: string;
    };
    if (!res.ok) {
      setAccessError(
        typeof body.error === 'string'
          ? body.error
          : t('kiosk.tableHub.accessDenied')
      );
      return;
    }
    setAccessError(null);
    if (body.data) {
      setSession(body.data);
      if (body.data.staffRequestOpen) setStaffSubmitted(true);
    }
  }, [slug, tableId, branchId, t]);

  useEffect(() => {
    if (!tableId) {
      setScreen('signin');
      return;
    }
    if (accountLoading) {
      setScreen('gate');
      return;
    }
    if (!account) {
      setScreen('signin');
      return;
    }
    void loadSession();
  }, [account, accountLoading, loadSession, tableId]);

  useEffect(() => {
    if (!tableId || !account || accessError) return;
    if (screen === 'gate' || screen === 'signin') {
      const next =
        landingRef.current ??
        (returningVisit || hasKioskQrTableVisit(slug, tableId) ? 'home' : 'menu');
      landingRef.current = next;
      if (next === 'menu') {
        markKioskQrTableVisit(slug, tableId);
      }
      setScreen(next);
    }
  }, [account, accessError, returningVisit, screen, slug, tableId]);

  useEffect(() => {
    if (!account || !tableId) return;
    const id = window.setInterval(() => void loadSession(), 7000);
    return () => window.clearInterval(id);
  }, [account, loadSession, tableId]);

  useEffect(() => {
    if (!activeCategoryId && categories[0]?.id) {
      setActiveCategoryId(categories[0].id);
    }
  }, [activeCategoryId, categories]);

  const startGoogleSignIn = () => {
    const returnTo = tableId
      ? qrOrderTableDeepLink(slug, branchId, tableId, { branchUrlId, tableUrlId })
      : window.location.pathname + window.location.search;
    const params = new URLSearchParams({
      restaurantSlug: slug,
      returnTo,
    });
    window.location.assign(
      `/api/customer-auth/google/start?${params.toString()}`
    );
  };

  const productFlyImage = (product: QrMenuProduct) =>
    product.imageUrl ||
    (product.hasImage ? customerMenuItemImageUrl(product.id, { slug }) : null) ||
    customerMenuItemImageUrl(product.id, { slug });

  const spawnFly = (product: QrMenuProduct, origin?: DOMRect | null) => {
    const bump = () => {
      setCartBump(true);
      window.setTimeout(() => setCartBump(false), 320);
    };
    const flySize = 56;
    const readTarget = () =>
      cartFlyTargetRef.current?.getBoundingClientRect() ??
      cartBarRef.current?.getBoundingClientRect() ??
      null;

    const start = (attempt: number) => {
      const target = readTarget();
      if (
        (!target || target.width < 8 || target.height < 8) &&
        attempt < 8
      ) {
        window.requestAnimationFrame(() => start(attempt + 1));
        return;
      }
      if (!origin || !target || origin.width < 8 || origin.height < 8) {
        bump();
        return;
      }
      const fromSize = Math.min(88, Math.max(48, Math.min(origin.width, origin.height)));
      setFly({
        id: `${product.id}-${Date.now()}`,
        from: {
          left: origin.left + origin.width / 2 - fromSize / 2,
          top: origin.top + origin.height / 2 - fromSize / 2,
          width: fromSize,
          height: fromSize,
        },
        to: {
          left: target.left + target.width / 2 - flySize / 2,
          top: target.top + target.height / 2 - flySize / 2,
          width: flySize,
          height: flySize,
        },
        imageUrl: productFlyImage(product),
      });
      window.setTimeout(() => {
        setFly(null);
        bump();
      }, 620);
    };

    window.requestAnimationFrame(() => start(0));
  };

  const addToCart = (
    product: QrMenuProduct,
    modifiers: CartModifierSelection[],
    variation: SelectedProductVariation | null,
    origin?: DOMRect | null
  ) => {
    const variationId = variation?.id ?? null;
    const signature = modifiersSignature(modifiers, variationId);
    const existing = cart.find(
      (line) =>
        line.menuItemId === product.id && line.modifiersSignature === signature
    );
    let next: CartLine[];
    if (existing) {
      next = cart.map((line) =>
        line.lineId === existing.lineId
          ? { ...line, quantity: line.quantity + 1 }
          : line
      );
    } else {
      next = [
        ...cart,
        {
          lineId:
            typeof crypto !== 'undefined' && 'randomUUID' in crypto
              ? crypto.randomUUID()
              : `l${Date.now()}`,
          menuItemId: product.id,
          productName: resolveBilingualText(product.name, uiLang),
          description: product.description
            ? resolveBilingualText(product.description, uiLang)
            : null,
          imageUrl: compactCartImageUrl(product.imageUrl),
          baseUnitPrice: effectiveUnitPrice(product.price, product.salePrice),
          quantity: 1,
          variationId,
          variationName: variation?.name
            ? resolveBilingualText(variation.name, uiLang)
            : null,
          variationPriceDelta: variation?.priceDelta ?? 0,
          modifiers,
          modifiersSignature: signature,
        },
      ];
    }
    persistCart(next);
    spawnFly(product, origin ?? lastFlyOriginRef.current);
  };

  const openProduct = async (
    product: QrMenuProduct,
    origin?: DOMRect | null
  ) => {
    lastFlyOriginRef.current = origin ?? null;
    if (!productNeedsCustomizeDialog(product)) {
      addToCart(product, [], null, origin);
      return;
    }
    const token = ++customizeLoadTokenRef.current;
    setCustomizeProduct(product);
    setCustomizeOpen(true);
    setCustomizeLoading(true);
    setCustomizeHydrating(true);
    const full = await loadCustomerMenuProductDetailProgressive<QrMenuProduct>(
      product.id,
      { slug, branchId },
      {
        ttlMs: WEBSITE_DETAIL_CACHE_TTL_MS,
        signal: { cancelled: () => token !== customizeLoadTokenRef.current },
        onShell: (shell) => {
          if (token !== customizeLoadTokenRef.current) return;
          setCustomizeProduct({ ...shell, categoryId: product.categoryId });
        },
        onGroup: (partial) => {
          if (token !== customizeLoadTokenRef.current) return;
          setCustomizeProduct({ ...partial, categoryId: product.categoryId });
        },
        onRequiredComplete: (partial) => {
          if (token !== customizeLoadTokenRef.current) return;
          setCustomizeProduct({ ...partial, categoryId: product.categoryId });
          setCustomizeLoading(false);
        },
      }
    );
    if (token !== customizeLoadTokenRef.current) return;
    if (full) {
      setCustomizeProduct({ ...full, categoryId: product.categoryId });
      setCustomizeLoading(false);
      setCustomizeHydrating(false);
      return;
    }
    setCustomizeHydrating(false);
    setCustomizeLoading(true);
    toast.error(t('productNotFoundToModify'));
  };

  const attributeGroupsForDialog: AttributeGroup[] = useMemo(() => {
    if (!customizeProduct) return [];
    const priceById = new Map<
      string,
      { price: number; salePrice: number | null }
    >();
    for (const product of products) {
      priceById.set(product.id, {
        price: product.price,
        salePrice: product.salePrice,
      });
    }
    const ordered = [...(customizeProduct.attributeGroups ?? [])].sort(
      (a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0)
    );
    const built = ordered
      .filter((group) => Boolean(group.id) && Boolean(group.selectionType))
      .map((group) =>
      buildCustomerAttributeGroup(
        group as Parameters<typeof buildCustomerAttributeGroup>[0],
        customizeProduct.id,
        (id) => customerMenuItemImageUrl(id, { slug }),
        uiLang
      )
    );
    return overlayLiveCatalogPrices(built, priceById);
  }, [customizeProduct, products, slug, uiLang]);

  const placeOrder = async () => {
    if (!account) {
      toast.warn(t('signInGoogleBeforeOrder'));
      return;
    }
    if (cart.length === 0) return;
    setPlacing(true);
    try {
      const result = await submitKioskOrder({
        restaurantSlug: slug,
        branchId,
        fulfillment: 'dine_in',
        tableId,
        lines: cart.map((line) => ({
          menuItemId: line.menuItemId,
          quantity: line.quantity,
          unitPrice: cartLineUnitTotal(line),
          productName: line.productName,
          variationId: line.variationId,
          modifiers: line.modifiers,
        })),
        subtotal: cartSubtotal,
        total: cartGrandTotal,
        customerName: account.name.trim() || undefined,
        customerEmail: account.email.trim() || undefined,
        mobileTableQr: true,
        paymentStatus: 'pending',
        paymentMethod: 'Cash',
      });
      if (result.status === 'queued') {
        toast.info(t('qrOrder.offlineQueued'));
        return;
      }
      persistCart([]);
      setLastOrderId(result.data.shortOrderId ?? result.data.orderId);
      setScreen('success');
      void loadSession();
    } catch (error: unknown) {
      const body = (error as { body?: { error?: unknown } }).body;
      toast.error(
        typeof body?.error === 'string' ? body.error : t('couldNotPlaceOrder')
      );
    } finally {
      setPlacing(false);
    }
  };

  const sendRequest = async (type: 'SERVICE' | 'BILL') => {
    if (type === 'SERVICE') setSendingStaff(true);
    try {
      const res = await fetch('/api/kiosk/table-service-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantSlug: slug,
          tableId,
          branchId,
          type,
          requireAuth: true,
          message: type === 'SERVICE' ? 'Staff needed' : undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(
          typeof body.error === 'string'
            ? body.error
            : t('kiosk.tableHub.requestFailed')
        );
        return false;
      }
      if (type === 'SERVICE') setStaffSubmitted(true);
      if (type === 'BILL') setBillFlash(true);
      await loadSession();
      return true;
    } catch {
      toast.error(t('kiosk.tableHub.requestFailed'));
      return false;
    } finally {
      setSendingStaff(false);
    }
  };

  const activeOrders = (session?.orders ?? []).filter(
    (order) => order.displayStatus !== 'canceled'
  );
  const tableName = tableLabel(session?.table?.name, t('table'));

  const header = (
    <header className="qr-order-safe-top qr-order-header sticky top-0 z-20 border-b border-[#e2e8f0]/80 bg-white/90 pb-3 backdrop-blur">
      <div className="flex items-center gap-3">
        {screen !== 'home' &&
        screen !== 'menu' &&
        screen !== 'signin' &&
        screen !== 'gate' ? (
          <button
            type="button"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f1f5f9]"
            onClick={() =>
              setScreen(screen === 'cart' ? 'menu' : returningVisit ? 'home' : 'menu')
            }
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        ) : null}
        {displayLogo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={displayLogo}
            alt=""
            className="h-10 w-10 rounded-xl object-cover"
          />
        ) : (
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <QrCode className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{displayName}</p>
          <p className="truncate text-xs text-[#64748b]">
            {tableName || t('qrOrder.scanTable')}
          </p>
        </div>
        <LanguageSwitcher variant="inline" tone="light" />
      </div>
    </header>
  );

  if (!tableId) {
    return (
      <div className="qr-order-shell min-w-0 items-center justify-center bg-[#f4f6f8] p-6 text-center text-[#0f172a]">
        <p className="text-base font-semibold">{t('qrOrder.missingTable')}</p>
        <p className="mt-2 text-sm text-[#64748b]">{t('tableQrNotAvailable')}</p>
      </div>
    );
  }

  if (accessError) {
    return (
      <div className="qr-order-shell min-w-0 bg-[#f4f6f8] text-[#0f172a]" style={themeVars}>
        {header}
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-base font-semibold">
            {t('kiosk.tableHub.accessDeniedTitle')}
          </p>
          <p className="text-sm text-[#64748b]">{accessError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="qr-order-shell relative min-w-0 bg-[#f4f6f8] text-[#0f172a]" style={themeVars}>
      {screen !== 'signin' && screen !== 'gate' ? header : null}

      <AnimatePresence mode="wait">
        {screen === 'gate' ? (
          <motion.div
            key="gate"
            className="flex flex-1 flex-col items-center justify-center gap-3 p-6"
            {...PAGE_MOTION}
          >
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-[#64748b]">{t('kioskSignInCheckingSession')}</p>
          </motion.div>
        ) : null}

        {screen === 'signin' ? (
          <motion.div
            key="signin"
            className="qr-order-screen-pad flex min-w-0 flex-1 flex-col pb-8 pt-10"
            {...PAGE_MOTION}
          >
            <div className="mx-auto w-full max-w-md">
              <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-3xl bg-primary text-primary-foreground shadow-lg shadow-primary/25">
                <QrCode className="h-8 w-8" />
              </div>
              <h1 className="text-3xl font-bold tracking-tight">
                {t('kioskSignInTitle')}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#64748b]">
                {t('qrOrder.signInHint')}
              </p>
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={startGoogleSignIn}
                className="mt-8 flex h-14 w-full items-center justify-center rounded-2xl border border-[#dadce0] bg-white text-base font-semibold text-[#3c4043] shadow-sm"
              >
                <IconBrandGoogleFilled className="mr-3 h-5 w-5 text-[#ea4335]" />
                {t('customerAuthContinueWithGoogle')}
              </motion.button>
              <p className="mt-4 text-center text-xs text-[#94a3b8]">
                {t('kioskSignInFooterHint')}
              </p>
            </div>
          </motion.div>
        ) : null}

        {screen === 'home' ? (
          <motion.div
            key="home"
            className="qr-order-screen-pad min-w-0 flex-1 space-y-4 overflow-y-auto py-4 pb-10"
            {...PAGE_MOTION}
          >
            <div>
              <h1 className="text-2xl font-bold">{t('kiosk.tableHub.homeTitle')}</h1>
              <p className="mt-1 text-sm text-[#64748b]">
                {t('kiosk.tableHub.homeSubtitle')}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  {
                    key: 'new',
                    label: t('kiosk.tableHub.newOrder'),
                    icon: Plus,
                    tone: 'bg-primary/10 text-primary',
                    onClick: () => setScreen('menu'),
                  },
                  {
                    key: 'track',
                    label: t('kiosk.tableHub.trackOrder'),
                    icon: ClipboardList,
                    tone: 'bg-sky-50 text-sky-700',
                    onClick: () => setScreen('track'),
                  },
                ] as const
              ).map((item) => (
                <motion.button
                  key={item.key}
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  className="flex h-32 flex-col items-start justify-between rounded-3xl border border-[#e2e8f0] bg-white p-4 text-left shadow-sm"
                  onClick={item.onClick}
                >
                  <span
                    className={cn(
                      'flex h-11 w-11 items-center justify-center rounded-2xl',
                      item.tone
                    )}
                  >
                    <item.icon className="h-5 w-5" />
                  </span>
                  <span className="text-sm font-semibold">{item.label}</span>
                </motion.button>
              ))}
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={sendingStaff}
                className={cn(
                  'flex h-32 flex-col items-start justify-between rounded-3xl border p-4 text-left shadow-sm',
                  staffSubmitted
                    ? 'border-emerald-200 bg-emerald-50'
                    : 'border-[#e2e8f0] bg-white'
                )}
                onClick={() => void sendRequest('SERVICE')}
              >
                <span
                  className={cn(
                    'flex h-11 w-11 items-center justify-center rounded-2xl',
                    staffSubmitted
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  )}
                >
                  {staffSubmitted ? (
                    <Check className="h-5 w-5" />
                  ) : (
                    <Bell className="h-5 w-5" />
                  )}
                </span>
                <span className="text-sm font-semibold">
                  {sendingStaff
                    ? t('kiosk.tableHub.sending')
                    : staffSubmitted
                      ? t('kiosk.tableHub.staffRequestSubmitted')
                      : t('kiosk.tableHub.staffRequest')}
                </span>
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                className={cn(
                  'flex h-32 flex-col items-start justify-between rounded-3xl border p-4 text-left shadow-sm',
                  billFlash
                    ? 'border-emerald-200 bg-emerald-50'
                    : 'border-[#e2e8f0] bg-white'
                )}
                onClick={() => {
                  setScreen('bill');
                  if (
                    session?.dineInPaymentTiming === 'ON_LEAVE' &&
                    (session.unpaidTotal ?? 0) > 0
                  ) {
                    void sendRequest('BILL');
                  }
                }}
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-50 text-violet-700">
                  {billFlash ? (
                    <Check className="h-5 w-5 text-emerald-700" />
                  ) : (
                    <Receipt className="h-5 w-5" />
                  )}
                </span>
                <span className="text-sm font-semibold">
                  {t('kiosk.tableHub.billRequest')}
                </span>
              </motion.button>
            </div>
          </motion.div>
        ) : null}

        {screen === 'menu' ? (
          <motion.div
            key="menu"
            className="flex min-h-0 min-w-0 flex-1 flex-col"
            {...PAGE_MOTION}
          >
            {returningVisit ? (
              <button
                type="button"
                className="px-4 py-2 text-left text-sm font-medium text-[#475569]"
                onClick={() => setScreen('home')}
              >
                {t('kiosk.tableHub.backToHome')}
              </button>
            ) : null}
            <div className="qr-order-category-strip qr-order-menu-pad">
              {categoriesLoading && categories.length === 0 ? (
                <>
                  <CategoryPillSkeleton />
                  <CategoryPillSkeleton />
                  <CategoryPillSkeleton />
                  <CategoryPillSkeleton />
                </>
              ) : (
                categories.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => setActiveCategoryId(category.id)}
                    className={cn(
                      'shrink-0 rounded-full px-4 py-2 text-sm font-medium',
                      activeCategoryId === category.id
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-white text-[#334155] ring-1 ring-[#e2e8f0]'
                    )}
                  >
                    {resolveBilingualText(category.name, uiLang)}
                  </button>
                ))
              )}
            </div>
            <div className="qr-order-menu-pad min-h-0 min-w-0 flex-1 overflow-y-auto pb-28">
              {menuError ? (
                <p className="py-10 text-center text-sm text-red-600">{menuError}</p>
              ) : null}
              {categoriesLoading && categories.length === 0 ? (
                <ProductCardSkeletonGrid
                  count={6}
                  variant="online"
                  gridClassName={PRODUCT_GRID}
                />
              ) : (
                categories
                  .filter(
                    (category) =>
                      !activeCategoryId || category.id === activeCategoryId
                  )
                  .map((category) => {
                    const isCategoryLoading =
                      category.loading ||
                      (!category.loaded && category.items.length === 0);
                    return (
                      <section key={category.id} className="mb-6">
                        <h2 className="mb-3 text-base font-bold text-primary">
                          {resolveBilingualText(category.name, uiLang)}
                        </h2>
                        {isCategoryLoading ? (
                          <ProductCardSkeletonGrid
                            count={4}
                            variant="online"
                            gridClassName={PRODUCT_GRID}
                          />
                        ) : (
                          <div className={PRODUCT_GRID}>
                            {category.items.map((item) => {
                              const product = {
                                ...item,
                                categoryId: category.id,
                              };
                              const qty = cart
                                .filter((line) => line.menuItemId === product.id)
                                .reduce((sum, line) => sum + line.quantity, 0);
                              return (
                                <motion.button
                                  key={product.id}
                                  type="button"
                                  whileTap={{ scale: 0.98 }}
                                  className="qr-order-product-card overflow-hidden rounded-3xl border border-[#e2e8f0] bg-white text-left text-[#0f172a] shadow-sm"
                                  onClick={(event) => {
                                    const rect = (
                                      event.currentTarget.querySelector('img') ??
                                      event.currentTarget
                                    ).getBoundingClientRect();
                                    void openProduct(product, rect);
                                  }}
                                >
                                  <div className="relative aspect-[4/3] bg-[#f1f5f9]">
                                    <LazyMenuProductImage
                                      src={
                                        product.imageUrl ||
                                        (product.hasImage
                                          ? customerMenuItemImageUrl(
                                              product.id,
                                              { slug }
                                            )
                                          : null)
                                      }
                                      hasImage={product.hasImage}
                                      alt={resolveBilingualText(
                                        product.name,
                                        uiLang
                                      )}
                                      className="h-full w-full object-cover"
                                    />
                                    {qty > 0 ? (
                                      <motion.span
                                        key={qty}
                                        initial={{ scale: 0.6 }}
                                        animate={{ scale: 1 }}
                                        className="absolute right-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground"
                                      >
                                        {qty}
                                      </motion.span>
                                    ) : null}
                                  </div>
                                  <div className="p-3">
                                    <p className="line-clamp-2 text-sm font-semibold">
                                      {resolveBilingualText(product.name, uiLang)}
                                    </p>
                                    <p className="mt-1 text-sm font-bold text-primary">
                                      {formatMoney(
                                        effectiveUnitPrice(
                                          product.price,
                                          product.salePrice
                                        )
                                      )}
                                    </p>
                                  </div>
                                </motion.button>
                              );
                            })}
                            {category.loading ? (
                              <ProductCardSkeletonGrid
                                count={2}
                                variant="online"
                                gridClassName="contents"
                              />
                            ) : null}
                          </div>
                        )}
                      </section>
                    );
                  })
              )}
            </div>
          </motion.div>
        ) : null}

        {screen === 'cart' ? (
          <motion.div
            key="cart"
            className="qr-order-screen-pad min-w-0 flex-1 overflow-y-auto py-4 pb-32"
            {...PAGE_MOTION}
          >
            <h1 className="text-xl font-bold">{t('cart')}</h1>
            {cart.length === 0 ? (
              <p className="mt-8 text-center text-sm text-[#64748b]">
                {t('qrOrder.cartEmpty')}
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {cart.map((line) => (
                  <li
                    key={line.lineId}
                    className="flex items-center gap-3 rounded-2xl border border-[#e2e8f0] bg-white p-3"
                  >
                    <div className="h-14 w-14 overflow-hidden rounded-xl bg-[#f1f5f9]">
                      <LazyMenuProductImage
                        src={line.imageUrl}
                        hasImage={Boolean(line.imageUrl)}
                        alt={line.productName}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {line.productName}
                      </p>
                      {line.variationName ? (
                        <p className="text-xs text-[#64748b]">{line.variationName}</p>
                      ) : null}
                      <p className="text-sm font-bold">
                        {formatMoney(cartLineTotal(line))}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f1f5f9]"
                        onClick={() =>
                          persistCart(
                            cart
                              .map((row) =>
                                row.lineId === line.lineId
                                  ? { ...row, quantity: row.quantity - 1 }
                                  : row
                              )
                              .filter((row) => row.quantity > 0)
                          )
                        }
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="w-5 text-center text-sm font-semibold">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground"
                        onClick={() =>
                          persistCart(
                            cart.map((row) =>
                              row.lineId === line.lineId
                                ? { ...row, quantity: row.quantity + 1 }
                                : row
                            )
                          )
                        }
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-6 space-y-2 rounded-2xl bg-white p-4 ring-1 ring-[#e2e8f0]">
              <div className="flex justify-between text-sm text-[#64748b]">
                <span>{t('orderSummary')}</span>
                <span>{formatMoney(cartSubtotal)}</span>
              </div>
              {serviceChargeAmount > 0 ? (
                <div className="flex justify-between text-sm text-[#64748b]">
                  <span>{t('serviceCharge')}</span>
                  <span>{formatMoney(serviceChargeAmount)}</span>
                </div>
              ) : null}
              <div className="flex justify-between text-base font-bold">
                <span>{t('totalDue')}</span>
                <span>{formatMoney(cartGrandTotal)}</span>
              </div>
              <p className="text-xs text-[#64748b]">{t('tableQrCashOnlyHint')}</p>
            </div>
            <Button
              type="button"
              className="mt-4 h-12 w-full rounded-2xl"
              disabled={placing || cart.length === 0}
              onClick={() => void placeOrder()}
            >
              {placing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {t('qrOrder.placeOrder')}
            </Button>
          </motion.div>
        ) : null}

        {screen === 'track' ? (
          <motion.div
            key="track"
            className="qr-order-screen-pad min-w-0 flex-1 space-y-3 overflow-y-auto py-4 pb-10"
            {...PAGE_MOTION}
          >
            <h1 className="text-xl font-bold">{t('kiosk.tableHub.trackOrder')}</h1>
            {activeOrders.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[#e2e8f0] bg-white p-6 text-center text-sm text-[#64748b]">
                {t('kiosk.tableHub.noOrders')}
              </p>
            ) : (
              activeOrders.map((order) => (
                <div
                  key={order.id}
                  className="rounded-2xl border border-[#e2e8f0] bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">#{order.shortOrderId}</p>
                      <p className="text-xs text-[#64748b]">
                        {order.itemCount} {t('kiosk.tableHub.items')}
                      </p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium">
                      {statusLabel(order.displayStatus, t)}
                    </span>
                  </div>
                  <ul className="mt-2 space-y-0.5 text-sm text-[#475569]">
                    {order.items.map((item, index) => (
                      <li key={`${order.id}-${index}`}>
                        {item.quantity}× {item.name}
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </motion.div>
        ) : null}

        {screen === 'bill' ? (
          <motion.div
            key="bill"
            className="qr-order-screen-pad min-w-0 flex-1 space-y-3 overflow-y-auto py-4 pb-10"
            {...PAGE_MOTION}
          >
            <h1 className="text-xl font-bold">{t('kiosk.tableHub.billTitle')}</h1>
            {billFlash ? (
              <motion.p
                initial={{ scale: 0.96, opacity: 1 }}
                animate={{ scale: 1, opacity: 1 }}
                className="flex items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
              >
                <Check className="h-4 w-4" />
                {t('qrOrder.billRequested')}
              </motion.p>
            ) : null}
            {activeOrders.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[#e2e8f0] bg-white p-6 text-center text-sm text-[#64748b]">
                {t('kiosk.tableHub.billEmpty')}
              </p>
            ) : (
              <>
                {activeOrders.map((order) => (
                  <div
                    key={order.id}
                    className="rounded-2xl border border-[#e2e8f0] bg-white p-4"
                  >
                    <div className="flex justify-between">
                      <p className="font-semibold">#{order.shortOrderId}</p>
                      <p className="font-semibold tabular-nums">
                        {formatMoney(order.total)}
                      </p>
                    </div>
                    <ul className="mt-2 space-y-1 text-sm text-[#475569]">
                      {order.items.map((item, index) => (
                        <li
                          key={`${order.id}-bill-${index}`}
                          className="flex justify-between gap-2"
                        >
                          <span>
                            {item.quantity}× {item.name}
                          </span>
                          {item.unitPrice != null ? (
                            <span>{formatMoney(item.unitPrice * item.quantity)}</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                <div className="rounded-2xl bg-white p-4 ring-1 ring-[#e2e8f0]">
                  <div className="flex justify-between text-sm text-[#64748b]">
                    <span>{t('kiosk.tableHub.billTotal')}</span>
                    <span className="text-lg font-bold text-[#0f172a]">
                      {formatMoney(session?.billTotal ?? 0)}
                    </span>
                  </div>
                </div>
              </>
            )}
          </motion.div>
        ) : null}

        {screen === 'success' ? (
          <motion.div
            key="success"
            className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center"
            {...PAGE_MOTION}
          >
            <motion.span
              initial={{ scale: 0.4, opacity: 1 }}
              animate={{ scale: 1, opacity: 1 }}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"
            >
              <Check className="h-8 w-8" />
            </motion.span>
            <h1 className="text-2xl font-bold">{t('qrOrder.orderPlaced')}</h1>
            {lastOrderId ? (
              <p className="text-sm text-[#64748b]">#{lastOrderId}</p>
            ) : null}
            <Button
              type="button"
              className="mt-2 h-12 w-full max-w-xs rounded-2xl"
              onClick={() => setScreen('home')}
            >
              {t('kiosk.tableHub.backToHome')}
            </Button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {screen === 'menu' ? (
        <motion.div
          ref={cartBarRef}
          initial={{ y: 16, opacity: 1 }}
          animate={{ y: 0, opacity: 1 }}
          className="qr-order-cart-bar qr-order-safe-bottom"
        >
          <motion.button
            type="button"
            animate={cartBump ? { scale: [1, 1.04, 1] } : { scale: 1 }}
            className="qr-order-cart-inner h-14 rounded-2xl bg-primary px-4 text-primary-foreground shadow-lg"
            onClick={() => setScreen('cart')}
          >
            <span className="flex items-center gap-2 text-sm font-semibold">
              <span
                ref={cartFlyTargetRef}
                className="flex h-8 w-8 items-center justify-center"
              >
                <ShoppingBag className="h-5 w-5" />
              </span>
              <motion.span
                key={cartCount}
                initial={{ scale: 0.6 }}
                animate={{ scale: 1 }}
              >
                {cartCount}
              </motion.span>
              {t('viewCart')}
            </span>
            <span className="text-sm font-bold">{formatMoney(cartGrandTotal)}</span>
          </motion.button>
        </motion.div>
      ) : (
        <div ref={cartBarRef} className="hidden" />
      )}

      {flyMounted
        ? createPortal(
            <AnimatePresence>
              {fly ? (
                <motion.div
                  key={fly.id}
                  className="pointer-events-none fixed left-0 top-0 z-[80] overflow-hidden rounded-2xl bg-white shadow-lg"
                  initial={{
                    x: fly.from.left,
                    y: fly.from.top,
                    width: fly.from.width,
                    height: fly.from.height,
                    opacity: 1,
                    scale: 1,
                  }}
                  animate={{
                    x: fly.to.left,
                    y: fly.to.top,
                    width: fly.to.width,
                    height: fly.to.height,
                    opacity: 0.2,
                    scale: 0.55,
                  }}
                  transition={{ duration: 0.58, ease: [0.22, 1, 0.36, 1] }}
                >
                  {fly.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={fly.imageUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full bg-primary" />
                  )}
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body
          )
        : null}

      <ProductCustomizeDialog
        open={customizeOpen}
        isLoading={customizeLoading}
        isHydrating={customizeHydrating}
        menuQuery={{ slug, branchId }}
        optionImageUrlForItem={(id) => customerMenuItemImageUrl(id, { slug })}
        onOpenChange={(open) => {
          setCustomizeOpen(open);
          if (!open) {
            customizeLoadTokenRef.current += 1;
            setCustomizeProduct(null);
            setCustomizeLoading(false);
            setCustomizeHydrating(false);
          }
        }}
        productName={
          customizeProduct
            ? resolveBilingualText(customizeProduct.name, uiLang)
            : t('productFallback')
        }
        productImageUrl={customizeProduct?.imageUrl ?? null}
        productDescription={
          customizeProduct?.description
            ? resolveBilingualText(customizeProduct.description, uiLang)
            : null
        }
        themePrimaryColor={
          (restaurantMeta?.themePrimaryColor as string | null) ??
          themePrimaryColor
        }
        productBaseUnitPrice={
          customizeProduct
            ? effectiveUnitPrice(
                customizeProduct.price,
                customizeProduct.salePrice
              )
            : 0
        }
        attributeGroups={attributeGroupsForDialog}
        personalizeGroups={customizeProduct?.personalizeGroups ?? []}
        variations={(customizeProduct?.variations ?? []).map((variation) => ({
          id: variation.id,
          name:
            (variation.name && resolveBilingualText(variation.name, uiLang)) ||
            (variation.title &&
              resolveBilingualText(variation.title, uiLang)) ||
            t('variationLabel'),
          imageUrl: variation.imageUrl ?? null,
          swatchHex: variation.swatchHex ?? null,
          priceDelta: variation.priceDelta,
          restaurantVariationId: variation.restaurantVariationId ?? null,
          variationShortLabel: variation.variationShortLabel ?? null,
        }))}
        onConfirm={(mods, variation, quantity = 1) => {
          if (!customizeProduct) return;
          const mapped: CartModifierSelection[] = mods.map((mod) => ({
            attributeGroupId: mod.attributeGroupId,
            groupName: mod.groupName,
            parentSelectionKey: mod.parentSelectionKey,
            selections: mod.selections.map((selection) => ({
              menuItemId: selection.menuItemId,
              name: String(selection.name ?? 'Option'),
              unitPrice: Number.isFinite(Number(selection.unitPrice))
                ? Number(selection.unitPrice)
                : 0,
            })),
          }));
          const times = Math.max(1, Math.floor(quantity));
          for (let i = 0; i < times; i += 1) {
            addToCart(customizeProduct, mapped, variation ?? null);
          }
          setCustomizeOpen(false);
          setCustomizeProduct(null);
          setCustomizeLoading(false);
          setCustomizeHydrating(false);
        }}
      />
    </div>
  );
}
