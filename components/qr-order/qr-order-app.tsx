'use client';

import { IconBrandGoogleFilled } from '@tabler/icons-react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  ClipboardList,
  Home,
  LayoutGrid,
  Loader2,
  Minus,
  Plus,
  QrCode,
  Receipt,
  Search,
  ShoppingBag,
  ShoppingCart,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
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
import { EasypaisaCheckoutButton } from '@/components/payments/easypaisa-checkout-button';
import { JazzCashCheckoutButton } from '@/components/payments/jazzcash-checkout-button';
import { PayPalCheckoutButtons } from '@/components/payments/paypal-checkout-buttons';
import { StripeCheckoutButton } from '@/components/payments/stripe-checkout-button';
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
  getThemePrimaryForeground,
  normalizeThemePrimaryColor,
} from '@/lib/restaurant-theme';
import {
  parseRestaurantServiceCharges,
  resolveServiceChargeAmount,
  type RestaurantServiceCharges,
} from '@/lib/restaurant-service-charge';
import type { TableOrderDisplayStatus } from '@/lib/table-guest-status';
import { cn } from '@/lib/utils';

type Screen =
  | 'gate'
  | 'signin'
  | 'home'
  | 'menu'
  | 'cart'
  | 'track'
  | 'staff'
  | 'bill'
  | 'success';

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

const PRODUCT_GRID = 'qr-order-product-grid';
const ALL_CATEGORY_ID = 'all';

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
  initial: { opacity: 1, x: 0 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 1, x: 0 },
  transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] },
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

function statusBadgeClass(status: TableOrderDisplayStatus): string {
  switch (status) {
    case 'held':
      return 'bg-amber-100 text-amber-800';
    case 'preparing':
      return 'bg-sky-100 text-sky-800';
    case 'ready':
      return 'bg-emerald-100 text-emerald-800';
    case 'served':
      return 'bg-slate-200 text-slate-700';
    case 'canceled':
      return 'bg-rose-100 text-rose-700';
    default:
      return 'bg-white text-[#111111]';
  }
}

function isOrderPaid(order: SessionOrder): boolean {
  const s = String(order.paymentStatus ?? '').trim().toLowerCase();
  return s === 'completed' || s === 'paid';
}

function isOrderUnpaid(order: SessionOrder): boolean {
  if (order.displayStatus === 'canceled') return false;
  const s = String(order.paymentStatus ?? '').trim().toLowerCase();
  return s === 'pending' || s === 'pedding' || s === '';
}

function isOrderInRecentSection(order: SessionOrder): boolean {
  return (
    order.displayStatus === 'served' ||
    order.displayStatus === 'canceled' ||
    isOrderPaid(order)
  );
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
  const {
    account,
    loading: accountLoading,
    restaurantSlug: accountSlug,
  } = useCustomerAccount();
  const sessionPending = !accountSlug || accountLoading;
  const tRef = useRef(t);
  tRef.current = t;
  const { formatMoney, regional } = useRestaurantRegional(slug);
  const cartKey = qrOrderCartStorageKey(slug, branchId, tableId || 'none');
  const cartBarRef = useRef<HTMLDivElement | null>(null);
  const cartFlyTargetRef = useRef<HTMLButtonElement | null>(null);
  const lastFlyOriginRef = useRef<DOMRect | null>(null);
  const flyGhostRef = useRef<HTMLDivElement | null>(null);
  const flyAnimRef = useRef<Animation | null>(null);
  const cartBumpTimerRef = useRef<number | null>(null);
  const landingRef = useRef<Screen | null>(null);

  const [screen, setScreen] = useState<Screen>('gate');
  const [session, setSession] = useState<TableSessionData | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [activeCategoryId, setActiveCategoryId] = useState<string>(ALL_CATEGORY_ID);
  const [menuQuery, setMenuQuery] = useState('');
  const [customizeProduct, setCustomizeProduct] = useState<QrMenuProduct | null>(
    null
  );
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [customizeLoading, setCustomizeLoading] = useState(false);
  const [customizeHydrating, setCustomizeHydrating] = useState(false);
  const customizeLoadTokenRef = useRef(0);
  const [placing, setPlacing] = useState(false);
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const [lastOrderCounterPay, setLastOrderCounterPay] = useState(false);
  const [paymentConfig, setPaymentConfig] = useState<{
    provider: 'NONE' | 'PAYPAL' | 'STRIPE' | 'WALLETS';
    ready: boolean;
    currencyCode?: string;
    wallets?: {
      jazzcash?: { ready: true };
      easypaisa?: { ready: true };
    };
  } | null>(null);
  const [paymentConfigLoading, setPaymentConfigLoading] = useState(false);
  const [paymentConfigLoaded, setPaymentConfigLoaded] = useState(false);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const paymentReturnHandledRef = useRef(false);
  const [sendingStaff, setSendingStaff] = useState(false);
  const [sendingBill, setSendingBill] = useState(false);
  const [staffSubmitted, setStaffSubmitted] = useState(false);
  const [billFlash, setBillFlash] = useState(false);
  const [bannerIndex, setBannerIndex] = useState(0);
  const [cartBump, setCartBump] = useState(false);

  useEffect(() => {
    return () => {
      flyAnimRef.current?.cancel();
      flyGhostRef.current?.remove();
      if (cartBumpTimerRef.current != null) {
        window.clearTimeout(cartBumpTimerRef.current);
      }
    };
  }, []);

  const signedIn = Boolean(account) && !sessionPending;
  const returningVisit =
    Boolean(tableId) && hasKioskQrTableVisit(slug, tableId);
  const activeScreen: Screen = sessionPending
    ? 'gate'
    : !account
      ? 'signin'
      : screen === 'gate' || screen === 'signin'
        ? (landingRef.current ??
          (returningVisit ? 'home' : 'menu'))
        : screen;
  const deferProducts =
    !signedIn ||
    activeScreen === 'signin' ||
    activeScreen === 'gate' ||
    activeScreen === 'home' ||
    activeScreen === 'track' ||
    activeScreen === 'staff' ||
    activeScreen === 'bill' ||
    activeScreen === 'success';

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

  const menuSearch = menuQuery.trim().toLowerCase();
  const visibleCategories = useMemo(() => {
    const scoped =
      activeCategoryId === ALL_CATEGORY_ID
        ? categories
        : categories.filter((category) => category.id === activeCategoryId);
    if (!menuSearch) return scoped;
    return scoped.map((category) => ({
      ...category,
      items: category.items.filter((item) =>
        resolveBilingualText(item.name, uiLang)
          .toLowerCase()
          .includes(menuSearch)
      ),
    }));
  }, [activeCategoryId, categories, menuSearch, uiLang]);

  const themePrimary =
    (restaurantMeta?.themePrimaryColor as string | null) ?? themePrimaryColor;
  const resolvedPrimary =
    normalizeThemePrimaryColor(themePrimary) ?? '#111111';
  const resolvedPrimaryFg = getThemePrimaryForeground(resolvedPrimary);
  const themeVars = {
    ...buildCustomerLightSurfaceVars(themePrimary),
    ...buildThemeCssVars(themePrimary),
    '--primary': resolvedPrimary,
    '--primary-foreground': resolvedPrimaryFg,
    '--qr-nav': resolvedPrimary,
    '--qr-nav-fg': resolvedPrimaryFg,
  } as CSSProperties;
  const menuBanners = useMemo(() => {
    const urls: string[] = [];
    const listed = restaurantMeta?.menuBannerUrls;
    if (Array.isArray(listed)) {
      for (const url of listed) {
        if (typeof url === 'string' && url.trim()) urls.push(url.trim());
      }
    }
    const main =
      typeof restaurantMeta?.mainBannerUrl === 'string'
        ? restaurantMeta.mainBannerUrl.trim()
        : '';
    if (main && !urls.includes(main)) urls.push(main);
    return urls;
  }, [restaurantMeta]);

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
    if (menuBanners.length <= 1) {
      setBannerIndex(0);
      return;
    }
    const id = window.setInterval(() => {
      setBannerIndex((prev) => (prev + 1) % menuBanners.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, [menuBanners.length]);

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
    try {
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
            : tRef.current('kiosk.tableHub.accessDenied')
        );
        return;
      }
      setAccessError(null);
      if (body.data) {
        setSession(body.data);
        if (body.data.staffRequestOpen) setStaffSubmitted(true);
        setBillFlash(Boolean(body.data.billRequestOpen));
      }
    } catch {
      setAccessError(tRef.current('kiosk.tableHub.accessDenied'));
    }
  }, [slug, tableId, branchId]);

  useEffect(() => {
    if (!tableId) {
      setScreen('signin');
      return;
    }
    if (sessionPending) {
      setScreen('gate');
      return;
    }
    if (!account) {
      setScreen('signin');
      return;
    }
    void loadSession();
  }, [account, sessionPending, loadSession, tableId]);

  const payBeforeKitchen = session?.dineInPaymentTiming === 'BEFORE_KITCHEN';
  const hasPayPal = Boolean(
    paymentConfig?.ready && paymentConfig.provider === 'PAYPAL'
  );
  const hasStripe = Boolean(
    paymentConfig?.ready && paymentConfig.provider === 'STRIPE'
  );
  const hasWallets = Boolean(
    paymentConfig?.ready &&
      paymentConfig.provider === 'WALLETS' &&
      (paymentConfig.wallets?.jazzcash?.ready ||
        paymentConfig.wallets?.easypaisa?.ready)
  );
  const hasOnlinePayment = hasPayPal || hasStripe || hasWallets;
  const tableBasePath = useMemo(
    () =>
      qrOrderTableDeepLink(slug, branchId, tableId, {
        branchUrlId,
        tableUrlId,
      }),
    [slug, branchId, tableId, branchUrlId, tableUrlId]
  );

  useEffect(() => {
    if (!slug || !payBeforeKitchen || paymentConfigLoaded) return;
    let cancelled = false;
    setPaymentConfigLoading(true);
    (async () => {
      try {
        const res = await fetch(
          `/api/customer/payment-config?restaurantSlug=${encodeURIComponent(slug)}`,
          { cache: 'no-store' }
        );
        const body = (await res.json().catch(() => ({}))) as {
          data?: {
            provider?: 'NONE' | 'PAYPAL' | 'STRIPE' | 'WALLETS';
            ready?: boolean;
            currencyCode?: string;
            wallets?: {
              jazzcash?: { ready: true };
              easypaisa?: { ready: true };
            };
          };
        };
        if (!cancelled) {
          setPaymentConfig(
            body.data
              ? {
                  provider: body.data.provider ?? 'NONE',
                  ready: body.data.ready === true,
                  currencyCode: body.data.currencyCode,
                  wallets: body.data.wallets,
                }
              : { provider: 'NONE', ready: false }
          );
          setPaymentConfigLoaded(true);
        }
      } catch {
        if (!cancelled) {
          setPaymentConfig({ provider: 'NONE', ready: false });
          setPaymentConfigLoaded(true);
        }
      } finally {
        if (!cancelled) setPaymentConfigLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, payBeforeKitchen, paymentConfigLoaded]);

  useEffect(() => {
    if (!signedIn || !tableId || paymentReturnHandledRef.current) return;
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const sessionId = url.searchParams.get('session_id')?.trim() || '';
    const provider = url.searchParams.get('paymentProvider')?.trim() || '';
    const returnedOrderId = url.searchParams.get('orderId')?.trim() || '';
    const paymentError = url.searchParams.get('paymentError')?.trim() || '';
    const paymentCancelled =
      url.searchParams.get('paymentCancelled')?.trim() === '1';

    if (
      !sessionId &&
      !provider &&
      !returnedOrderId &&
      !paymentError &&
      !paymentCancelled
    ) {
      return;
    }

    paymentReturnHandledRef.current = true;
    const cleanUrl = () => {
      url.searchParams.delete('session_id');
      url.searchParams.delete('paymentProvider');
      url.searchParams.delete('orderId');
      url.searchParams.delete('ticket');
      url.searchParams.delete('restaurantSlug');
      url.searchParams.delete('paymentError');
      url.searchParams.delete('paymentCancelled');
      window.history.replaceState({}, '', url.pathname + url.search);
    };

    if (paymentCancelled) {
      cleanUrl();
      landingRef.current = 'cart';
      setScreen('cart');
      toast.info(tRef.current('paymentCancelled'));
      return;
    }

    if (paymentError) {
      cleanUrl();
      landingRef.current = 'cart';
      setScreen('cart');
      toast.error(paymentError);
      return;
    }

    if (provider === 'wallet' && returnedOrderId) {
      cleanUrl();
      persistCart([]);
      setLastOrderId(returnedOrderId);
      setLastOrderCounterPay(false);
      landingRef.current = 'success';
      setScreen('success');
      toast.success(tRef.current('paymentReceivedOrderPlaced'));
      void loadSession();
      return;
    }

    if (sessionId) {
      setVerifyingPayment(true);
      landingRef.current = 'cart';
      setScreen('cart');
      void (async () => {
        try {
          const res = await fetch(
            `/api/stripe/verify-order-session?session_id=${encodeURIComponent(
              sessionId
            )}&restaurantSlug=${encodeURIComponent(slug)}`,
            { cache: 'no-store' }
          );
          const body = (await res.json().catch(() => ({}))) as {
            paid?: boolean;
            shortOrderId?: string;
            orderId?: string;
            error?: string;
          };
          cleanUrl();
          if (res.ok && body.paid) {
            persistCart([]);
            setLastOrderId(body.shortOrderId ?? body.orderId ?? null);
            setLastOrderCounterPay(false);
            landingRef.current = 'success';
            setScreen('success');
            toast.success(tRef.current('paymentReceivedOrderPlaced'));
            void loadSession();
          } else {
            toast.error(body.error || tRef.current('paymentFailed'));
          }
        } catch {
          cleanUrl();
          toast.error(tRef.current('paymentFailed'));
        } finally {
          setVerifyingPayment(false);
        }
      })();
    }
  }, [signedIn, tableId, slug, persistCart, loadSession]);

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
    if (
      activeCategoryId !== ALL_CATEGORY_ID &&
      categories.length > 0 &&
      !categories.some((category) => category.id === activeCategoryId)
    ) {
      setActiveCategoryId(ALL_CATEGORY_ID);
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

  const bumpCart = () => {
    setCartBump(true);
    if (cartBumpTimerRef.current != null) {
      window.clearTimeout(cartBumpTimerRef.current);
    }
    cartBumpTimerRef.current = window.setTimeout(() => {
      setCartBump(false);
      cartBumpTimerRef.current = null;
    }, 320);
  };

  const spawnFly = (product: QrMenuProduct, origin?: DOMRect | null) => {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      bumpCart();
      return;
    }

    const readTarget = () =>
      cartFlyTargetRef.current?.getBoundingClientRect() ?? null;

    const start = (attempt: number) => {
      const target = readTarget();
      if ((!target || target.width < 8 || target.height < 8) && attempt < 12) {
        window.requestAnimationFrame(() => start(attempt + 1));
        return;
      }
      if (!target || target.width < 8 || target.height < 8) {
        bumpCart();
        return;
      }

      const fromRect =
        origin && origin.width >= 8 && origin.height >= 8 ? origin : null;
      const size = fromRect
        ? Math.max(40, Math.min(72, Math.min(fromRect.width, fromRect.height) * 0.7))
        : 52;
      const startLeft = fromRect
        ? fromRect.left + fromRect.width / 2 - size / 2
        : Math.max(16, window.innerWidth * 0.5 - size / 2);
      const startTop = fromRect
        ? fromRect.top + fromRect.height / 2 - size / 2
        : Math.max(16, window.innerHeight * 0.38 - size / 2);
      const endLeft = target.left + target.width / 2 - size / 2;
      const endTop = target.top + target.height / 2 - size / 2;
      const dx = endLeft - startLeft;
      const dy = endTop - startTop;

      flyAnimRef.current?.cancel();
      flyGhostRef.current?.remove();

      const ghost = document.createElement('div');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.className = 'qr-order-fly-ghost';
      Object.assign(ghost.style, {
        position: 'fixed',
        left: `${startLeft}px`,
        top: `${startTop}px`,
        width: `${size}px`,
        height: `${size}px`,
        zIndex: '2147483000',
        borderRadius: '16px',
        overflow: 'hidden',
        pointerEvents: 'none',
        boxShadow: '0 12px 28px rgba(17,17,17,0.22)',
        background: '#ffffff',
        margin: '0',
        padding: '0',
        transform: 'translate3d(0,0,0) scale(1)',
        opacity: '1',
        willChange: 'transform, opacity',
      } as CSSStyleDeclaration);

      const imageUrl = productFlyImage(product);
      if (imageUrl) {
        const img = document.createElement('img');
        img.src = imageUrl;
        img.alt = '';
        img.draggable = false;
        Object.assign(img.style, {
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          display: 'block',
          background: '#ffffff',
        } as CSSStyleDeclaration);
        ghost.appendChild(img);
      }

      document.body.appendChild(ghost);
      flyGhostRef.current = ghost;
      void ghost.offsetWidth;

      const midX = dx * 0.42;
      const midY = dy * 0.28 - Math.min(72, Math.abs(dy) * 0.22 + 24);
      const anim = ghost.animate(
        [
          {
            transform: 'translate3d(0px, 0px, 0) scale(1)',
            opacity: 1,
          },
          {
            transform: `translate3d(${midX}px, ${midY}px, 0) scale(0.82)`,
            opacity: 1,
            offset: 0.55,
          },
          {
            transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.28)`,
            opacity: 0.15,
          },
        ],
        {
          duration: 680,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          fill: 'forwards',
        }
      );
      flyAnimRef.current = anim;
      anim.finished
        .then(() => {
          if (flyGhostRef.current === ghost) {
            ghost.remove();
            flyGhostRef.current = null;
            flyAnimRef.current = null;
          }
          bumpCart();
        })
        .catch(() => {
          ghost.remove();
          if (flyGhostRef.current === ghost) {
            flyGhostRef.current = null;
            flyAnimRef.current = null;
          }
        });
    };

    window.requestAnimationFrame(() => start(0));
  };

  const addToCart = (
    product: QrMenuProduct,
    modifiers: CartModifierSelection[],
    variation: SelectedProductVariation | null,
    origin?: DOMRect | null,
    opts?: { skipFly?: boolean }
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
    if (!opts?.skipFly) {
      spawnFly(product, origin ?? lastFlyOriginRef.current);
    }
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

  const buildPaidQrOrderPayload = (
    paymentMethod: 'PayPal' | 'Stripe' | 'JazzCash' | 'Easypaisa'
  ) => {
    if (!account || cart.length === 0) return null;
    return {
      restaurantSlug: slug,
      branchId,
      fulfillment: 'dine_in' as const,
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
      paymentStatus: 'completed' as const,
      paymentMethod,
    };
  };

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
      setLastOrderCounterPay(payBeforeKitchen && !hasOnlinePayment);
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
    if (type === 'BILL') setSendingBill(true);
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
      setSendingBill(false);
    }
  };

  const allOrders = session?.orders ?? [];
  const inProgressOrders = allOrders.filter(
    (order) => !isOrderInRecentSection(order)
  );
  const recentOrders = allOrders.filter((order) =>
    isOrderInRecentSection(order)
  );
  const unpaidOrders = allOrders.filter((order) => isOrderUnpaid(order));
  const unpaidBillTotal = unpaidOrders.reduce(
    (sum, order) => sum + order.total,
    0
  );
  const renderOrderCard = (order: SessionOrder) => {
    const paid = isOrderPaid(order);
    const canceled = order.displayStatus === 'canceled';
    return (
      <div
        key={order.id}
        className="overflow-hidden rounded-[1.8rem] bg-[#f6f6f4] p-4 ring-1 ring-[#ecece8]"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="rounded-full bg-white px-3 py-1.5">
            <p className="text-sm font-semibold">#{order.shortOrderId}</p>
            <p className="text-[11px] text-[#6b7280]">
              {order.itemCount} {t('kiosk.tableHub.items')}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <span
              className={cn(
                'rounded-full px-3 py-1 text-xs font-semibold',
                statusBadgeClass(order.displayStatus)
              )}
            >
              {statusLabel(order.displayStatus, t)}
            </span>
            {!canceled ? (
              <span
                className={cn(
                  'rounded-full px-2.5 py-1 text-xs font-semibold',
                  paid
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                )}
              >
                {paid ? t('qrOrder.paid') : t('qrOrder.unpaid')}
              </span>
            ) : null}
          </div>
        </div>
        <ul className="mt-4 space-y-1 rounded-[1.2rem] bg-white/90 px-3 py-3 text-sm text-[#3f3f46]">
          {order.items.map((item, index) => (
            <li key={`${order.id}-${index}`}>
              {item.quantity}× {item.name}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-right text-sm font-bold">
          {formatMoney(order.total)}
        </p>
      </div>
    );
  };
  const showInnerHeader =
    activeScreen === 'cart' ||
    activeScreen === 'track' ||
    activeScreen === 'staff' ||
    activeScreen === 'bill' ||
    activeScreen === 'success';

  const header = (
    <header className="qr-order-safe-top qr-order-header bg-white pb-3">
      {showInnerHeader ? (
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f3f3f1]"
            onClick={() =>
              setScreen(
                activeScreen === 'success'
                  ? returningVisit
                    ? 'home'
                    : 'menu'
                  : 'menu'
              )
            }
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <p className="min-w-0 flex-1 text-center text-base font-semibold">
            {activeScreen === 'cart'
              ? t('cart')
              : activeScreen === 'track'
                ? t('qrOrder.navOrders')
                : activeScreen === 'staff'
                  ? t('kiosk.tableHub.staffRequest')
                  : activeScreen === 'bill'
                    ? t('kiosk.tableHub.billTitle')
                    : t('qrOrder.orderPlaced')}
          </p>
          <LanguageSwitcher variant="inline" tone="light" />
        </div>
      ) : (
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {displayLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={displayLogo}
              alt={displayName}
              className="h-10 w-auto max-w-[min(11rem,46vw)] object-contain object-left sm:h-11"
            />
          ) : (
            <span className="min-w-0 truncate text-sm font-bold">
              {displayName}
            </span>
          )}
          <div className="min-w-0 flex-1" />
          <LanguageSwitcher variant="inline" tone="light" />
          <button
            ref={cartFlyTargetRef}
            type="button"
            className={cn(
              'relative flex h-10 w-10 items-center justify-center rounded-full bg-[#f3f3f1]',
              cartBump && 'qr-order-cart-bump'
            )}
            onClick={() => setScreen('cart')}
            aria-label={t('cart')}
          >
            <ShoppingCart className="h-5 w-5" />
            {cartCount > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#ef4444] px-1 text-[10px] font-bold text-white">
                {cartCount}
              </span>
            ) : null}
          </button>
        </div>
      )}
    </header>
  );

  if (!tableId) {
    return (
      <div className="qr-order-shell min-w-0 items-center justify-center bg-white p-6 text-center text-[#111111]">
        <p className="text-base font-semibold">{t('qrOrder.missingTable')}</p>
        <p className="mt-2 text-sm text-[#64748b]">{t('tableQrNotAvailable')}</p>
      </div>
    );
  }

  if (accessError) {
    return (
      <div className="qr-order-shell min-w-0 bg-white text-[#111111]" style={themeVars}>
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
    <div className="qr-order-shell relative min-w-0 bg-white text-[#111111]" style={themeVars}>
      {activeScreen !== 'signin' && activeScreen !== 'gate' ? header : null}

      <AnimatePresence>
        {activeScreen === 'gate' ? (
          <motion.div
            key="gate"
            className="flex flex-1 flex-col items-center justify-center gap-3 p-6"
            {...PAGE_MOTION}
          >
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-[#64748b]">{t('kioskSignInCheckingSession')}</p>
          </motion.div>
        ) : null}

        {activeScreen === 'signin' ? (
          <motion.div
            key="signin"
            className="qr-order-screen-pad flex min-w-0 flex-1 flex-col pb-8 pt-10"
            {...PAGE_MOTION}
          >
            <div className="mx-auto flex w-full max-w-md flex-col items-center text-center">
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

        {activeScreen === 'home' ? (
          <motion.div
            key="home"
            className="qr-order-screen-pad qr-order-nav-pad min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto py-4"
            {...PAGE_MOTION}
          >
            <div>
              <h1 className="max-w-[20rem] text-[clamp(1.55rem,6vw,2.15rem)] font-extrabold leading-[1.12] tracking-tight sm:max-w-xl">
                {t('kiosk.tableHub.homeTitle')}
              </h1>
              <p className="mt-1 text-sm text-[#6b7280]">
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
                  className="flex h-32 flex-col items-start justify-between rounded-[1.6rem] bg-[#f6f6f4] p-4 text-left ring-1 ring-[#ecece8]"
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
                  'flex h-32 flex-col items-start justify-between rounded-[1.6rem] p-4 text-left',
                  staffSubmitted ? 'bg-emerald-50' : 'bg-[#f6f6f4] ring-1 ring-[#ecece8]'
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
                  'flex h-32 flex-col items-start justify-between rounded-[1.6rem] p-4 text-left',
                  billFlash ? 'bg-emerald-50' : 'bg-[#f6f6f4] ring-1 ring-[#ecece8]'
                )}
                onClick={() => setScreen('bill')}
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

        {activeScreen === 'menu' ? (
          <motion.div
            key="menu"
            className="flex min-h-0 min-w-0 flex-1 flex-col"
            {...PAGE_MOTION}
          >
            <div className="qr-order-menu-pad min-h-0 min-w-0 flex-1 overflow-y-auto qr-order-nav-pad">
              <h1 className="max-w-[20rem] text-[clamp(1.55rem,6vw,2.15rem)] font-extrabold leading-[1.12] tracking-tight text-[#111111] sm:max-w-xl">
                {t('qrOrder.menuHeadline')}
              </h1>
              <label className="qr-order-search mt-4">
                <Search className="h-4 w-4 text-[#9ca3af]" />
                <input
                  value={menuQuery}
                  onChange={(event) => setMenuQuery(event.target.value)}
                  placeholder={t('qrOrder.search')}
                  aria-label={t('searchProducts')}
                />
              </label>
              {menuBanners.length > 0 ? (
                <div className="qr-order-banner mt-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={menuBanners[bannerIndex] ?? menuBanners[0]}
                    alt={t('restaurantBannerAlt', { name: displayName })}
                    className="h-36 w-full object-cover sm:h-44"
                  />
                  {menuBanners.length > 1 ? (
                    <div className="flex justify-center gap-1.5 py-2">
                      {menuBanners.map((url, index) => (
                        <button
                          key={`${url}-${index}`}
                          type="button"
                          aria-label={`${index + 1}`}
                          className={cn(
                            'h-1.5 rounded-full transition-all',
                            index === bannerIndex
                              ? 'w-5 bg-primary'
                              : 'w-1.5 bg-[#d4d4d0]'
                          )}
                          onClick={() => setBannerIndex(index)}
                        />
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="mt-5 flex items-end justify-between gap-3">
                <h2 className="text-base font-bold">{t('qrOrder.category')}</h2>
                <button
                  type="button"
                  className="text-xs font-medium text-[#9ca3af]"
                  onClick={() => setActiveCategoryId(ALL_CATEGORY_ID)}
                >
                  {t('qrOrder.seeAll')}
                </button>
              </div>
              <div className="qr-order-category-strip mt-3">
                {categoriesLoading && categories.length === 0 ? (
                  <>
                    <CategoryPillSkeleton />
                    <CategoryPillSkeleton />
                    <CategoryPillSkeleton />
                    <CategoryPillSkeleton />
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveCategoryId(ALL_CATEGORY_ID)}
                      className={cn(
                        'qr-order-cat-chip',
                        activeCategoryId === ALL_CATEGORY_ID && 'is-active'
                      )}
                    >
                      <span className="qr-order-cat-icon">
                        <LayoutGrid className="h-4 w-4" />
                      </span>
                      {t('allCategories')}
                    </button>
                    {categories.map((category) => {
                      const name = resolveBilingualText(category.name, uiLang);
                      const isActive = activeCategoryId === category.id;
                      return (
                        <button
                          key={category.id}
                          type="button"
                          onClick={() => setActiveCategoryId(category.id)}
                          className={cn(
                            'qr-order-cat-chip',
                            isActive && 'is-active'
                          )}
                        >
                          <span className="qr-order-cat-icon">
                            {category.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={category.imageUrl}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              name.charAt(0).toUpperCase()
                            )}
                          </span>
                          {name}
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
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
                visibleCategories.map((category) => {
                  const isCategoryLoading =
                    category.loading ||
                    (!category.loaded && category.items.length === 0 && !menuSearch);
                  if (
                    menuSearch &&
                    category.loaded &&
                    category.items.length === 0
                  ) {
                    return null;
                  }
                  return (
                    <section key={category.id} className="mb-6">
                      <div className="mb-3 flex items-end justify-between gap-3">
                        <h2 className="text-base font-bold">
                          {activeCategoryId === ALL_CATEGORY_ID
                            ? resolveBilingualText(category.name, uiLang)
                            : t('qrOrder.popularFood')}
                        </h2>
                      </div>
                      {isCategoryLoading ? (
                        <ProductCardSkeletonGrid
                          count={4}
                          variant="online"
                          gridClassName={PRODUCT_GRID}
                        />
                      ) : category.items.length === 0 ? (
                        <p className="py-8 text-center text-sm text-[#6b7280]">
                          {t('noProductsInCategory')}
                        </p>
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
                                className="qr-order-product-card text-[#111111]"
                                onClick={(event) => {
                                  const photo =
                                    event.currentTarget.querySelector(
                                      '.qr-order-product-photo'
                                    );
                                  const rect = (
                                    photo ?? event.currentTarget
                                  ).getBoundingClientRect();
                                  void openProduct(product, rect);
                                }}
                              >
                                <div className="qr-order-product-photo relative">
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
                                    className="h-full w-full bg-transparent object-contain"
                                  />
                                  {qty > 0 ? (
                                    <motion.span
                                      key={qty}
                                      initial={{ scale: 0.6 }}
                                      animate={{ scale: 1 }}
                                      className="absolute right-3 top-3 flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground"
                                    >
                                      {qty}
                                    </motion.span>
                                  ) : null}
                                </div>
                                <div className="flex items-end justify-between gap-2 px-3 pb-3 pt-1">
                                  <div className="min-w-0">
                                    <p className="line-clamp-2 text-sm font-semibold">
                                      {resolveBilingualText(product.name, uiLang)}{' '}
                                      <ArrowRight className="mb-0.5 inline h-3.5 w-3.5" />
                                    </p>
                                    <p className="mt-0.5 text-xs font-semibold text-[#3f3f46]">
                                      {formatMoney(
                                        effectiveUnitPrice(
                                          product.price,
                                          product.salePrice
                                        )
                                      )}
                                    </p>
                                  </div>
                                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                    <ShoppingCart className="h-4 w-4" />
                                  </span>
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
              {menuSearch &&
              visibleCategories.every(
                (category) =>
                  category.loaded && category.items.length === 0
              ) ? (
                <p className="py-8 text-center text-sm text-[#6b7280]">
                  {t('noProductsInCategory')}
                </p>
              ) : null}
            </div>
          </motion.div>
        ) : null}

        {activeScreen === 'cart' ? (
          <motion.div
            key="cart"
            className="qr-order-screen-pad qr-order-nav-pad min-h-0 min-w-0 flex-1 overflow-y-auto py-4"
            {...PAGE_MOTION}
          >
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
              <p className="text-xs text-[#64748b]">
                {payBeforeKitchen
                  ? hasOnlinePayment
                    ? t('kiosk.tableHub.payBeforeHint')
                    : t('qrOrder.payAtCounterNotice')
                  : t('tableQrCashOnlyHint')}
              </p>
            </div>
            {payBeforeKitchen && (paymentConfigLoading || verifyingPayment) ? (
              <div className="mt-4 flex items-center justify-center rounded-2xl border border-[#e2e8f0] bg-white py-5">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
              </div>
            ) : payBeforeKitchen && hasOnlinePayment && cart.length > 0 ? (
              <div className="mt-4 space-y-2">
                {hasPayPal ? (
                  <PayPalCheckoutButtons
                    amount={cartGrandTotal}
                    currency={
                      paymentConfig?.currencyCode ?? regional.currencyCode
                    }
                    restaurantSlug={slug}
                    title={`Table QR order`}
                    source="kiosk"
                    endpoint="/api/kiosk/orders"
                    payload={buildPaidQrOrderPayload('PayPal')}
                    metadata={{
                      source: 'kiosk',
                      restaurantSlug: slug,
                      tableId,
                      branchId,
                    }}
                    disabled={placing}
                    onProcessingChange={setPlacing}
                    onApproved={async ({ capture }) => {
                      const ref =
                        capture.shortOrderId ?? capture.orderId ?? null;
                      persistCart([]);
                      setLastOrderId(ref);
                      setLastOrderCounterPay(false);
                      setScreen('success');
                      toast.success(t('paymentReceivedOrderPlaced'));
                      void loadSession();
                    }}
                    onError={(msg) => toast.error(msg)}
                    onCancel={() => toast.info(t('paymentCancelled'))}
                  />
                ) : null}
                {hasStripe ? (
                  <StripeCheckoutButton
                    amount={cartGrandTotal}
                    currency={
                      paymentConfig?.currencyCode ?? regional.currencyCode
                    }
                    restaurantSlug={slug}
                    title={`Table QR order`}
                    source="kiosk"
                    endpoint="/api/kiosk/orders"
                    payload={buildPaidQrOrderPayload('Stripe')}
                    metadata={{
                      source: 'kiosk',
                      restaurantSlug: slug,
                      tableId,
                      branchId,
                    }}
                    successPath={`${tableBasePath}?paymentProvider=stripe&session_id={CHECKOUT_SESSION_ID}`}
                    cancelPath={`${tableBasePath}?paymentCancelled=1`}
                    disabled={placing}
                    onProcessingChange={setPlacing}
                    onError={(msg) => toast.error(msg)}
                  />
                ) : null}
                {hasWallets ? (
                  <div className="flex flex-col gap-2">
                    {paymentConfig?.wallets?.jazzcash?.ready ? (
                      <JazzCashCheckoutButton
                        amount={cartGrandTotal}
                        currency={
                          paymentConfig?.currencyCode ?? regional.currencyCode
                        }
                        restaurantSlug={slug}
                        title={`Table QR order`}
                        source="kiosk"
                        endpoint="/api/kiosk/orders"
                        payload={buildPaidQrOrderPayload('JazzCash')}
                        metadata={{
                          source: 'kiosk',
                          restaurantSlug: slug,
                          tableId,
                          branchId,
                        }}
                        successPath={`${tableBasePath}?paymentProvider=wallet`}
                        cancelPath={`${tableBasePath}?paymentCancelled=1`}
                        disabled={placing}
                        onProcessingChange={setPlacing}
                        onError={(msg) => toast.error(msg)}
                      />
                    ) : null}
                    {paymentConfig?.wallets?.easypaisa?.ready ? (
                      <EasypaisaCheckoutButton
                        amount={cartGrandTotal}
                        currency={
                          paymentConfig?.currencyCode ?? regional.currencyCode
                        }
                        restaurantSlug={slug}
                        title={`Table QR order`}
                        source="kiosk"
                        endpoint="/api/kiosk/orders"
                        payload={buildPaidQrOrderPayload('Easypaisa')}
                        metadata={{
                          source: 'kiosk',
                          restaurantSlug: slug,
                          tableId,
                          branchId,
                        }}
                        successPath={`${tableBasePath}?paymentProvider=wallet`}
                        cancelPath={`${tableBasePath}?paymentCancelled=1`}
                        disabled={placing}
                        onProcessingChange={setPlacing}
                        onError={(msg) => toast.error(msg)}
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : (
              <>
                {payBeforeKitchen && !hasOnlinePayment && cart.length > 0 ? (
                  <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                    {t('qrOrder.payAtCounterNotice')}
                  </p>
                ) : null}
                <Button
                  type="button"
                  className="mt-4 h-12 w-full rounded-2xl"
                  disabled={placing || cart.length === 0}
                  onClick={() => void placeOrder()}
                >
                  {placing ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : null}
                  {t('qrOrder.placeOrder')}
                </Button>
              </>
            )}
          </motion.div>
        ) : null}

        {activeScreen === 'track' ? (
          <motion.div
            key="track"
            className="qr-order-screen-pad qr-order-nav-pad min-h-0 min-w-0 flex-1 space-y-5 overflow-y-auto py-4"
            {...PAGE_MOTION}
          >
            {allOrders.length === 0 ? (
              <p className="rounded-[1.6rem] border border-dashed border-[#ecece8] bg-[#f7f7f5] p-6 text-center text-sm text-[#6b7280]">
                {t('kiosk.tableHub.noOrders')}
              </p>
            ) : (
              <>
                {inProgressOrders.length > 0 ? (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between px-1">
                      <h2 className="text-sm font-bold text-[#111111]">
                        {t('qrOrder.activeOrders')}
                      </h2>
                      <span className="rounded-full bg-[#f3f3f1] px-2.5 py-0.5 text-xs font-semibold text-[#52525b]">
                        {inProgressOrders.length}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {inProgressOrders.map(renderOrderCard)}
                    </div>
                  </section>
                ) : null}

                {recentOrders.length > 0 ? (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between px-1">
                      <h2 className="text-sm font-bold text-[#111111]">
                        {t('qrOrder.recentOrders')}
                      </h2>
                      <span className="rounded-full bg-[#f3f3f1] px-2.5 py-0.5 text-xs font-semibold text-[#52525b]">
                        {recentOrders.length}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {recentOrders.map(renderOrderCard)}
                    </div>
                  </section>
                ) : null}
              </>
            )}
          </motion.div>
        ) : null}

        {activeScreen === 'staff' ? (
          <motion.div
            key="staff"
            className="qr-order-screen-pad qr-order-nav-pad min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto py-4"
            {...PAGE_MOTION}
          >
            <p className="text-sm text-[#6b7280]">
              {t('kiosk.tableHub.servicesSubtitle')}
            </p>
            {staffSubmitted ? (
              <p className="flex items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                <Check className="h-4 w-4" />
                {t('kiosk.tableHub.staffRequestSubmitted')}
              </p>
            ) : null}
            <button
              type="button"
              disabled={sendingStaff || staffSubmitted}
              onClick={() => void sendRequest('SERVICE')}
              className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-60"
            >
              {sendingStaff ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : staffSubmitted ? (
                <Check className="h-4 w-4" />
              ) : (
                <Bell className="h-4 w-4" />
              )}
              {sendingStaff
                ? t('kiosk.tableHub.sending')
                : staffSubmitted
                  ? t('kiosk.tableHub.staffRequestSubmitted')
                  : t('kiosk.tableHub.callStaff')}
            </button>
          </motion.div>
        ) : null}

        {activeScreen === 'bill' ? (
          <motion.div
            key="bill"
            className="qr-order-screen-pad qr-order-nav-pad min-h-0 min-w-0 flex-1 space-y-3 overflow-y-auto py-4"
            {...PAGE_MOTION}
          >
            {billFlash ? (
              <motion.p
                initial={{ scale: 0.96, opacity: 1 }}
                animate={{ scale: 1, opacity: 1 }}
                className="flex items-center gap-2 rounded-2xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
              >
                <Check className="h-4 w-4" />
                {t('qrOrder.billRequested')}
              </motion.p>
            ) : (
              <p className="text-sm text-[#6b7280]">{t('qrOrder.requestBillHint')}</p>
            )}
            <button
              type="button"
              disabled={
                sendingBill || billFlash || unpaidOrders.length === 0
              }
              onClick={() => void sendRequest('BILL')}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-60"
            >
              {sendingBill ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : billFlash ? (
                <Check className="h-4 w-4" />
              ) : (
                <Receipt className="h-4 w-4" />
              )}
              {sendingBill
                ? t('kiosk.tableHub.sending')
                : billFlash
                  ? t('kiosk.tableHub.billRequest')
                  : t('kiosk.tableHub.requestBill')}
            </button>
            {unpaidOrders.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[#e2e8f0] bg-white p-6 text-center text-sm text-[#64748b]">
                {allOrders.length > 0
                  ? t('kiosk.tableHub.billNothingDue')
                  : t('kiosk.tableHub.billEmpty')}
              </p>
            ) : (
              <>
                {unpaidOrders.map((order) => (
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
                      {formatMoney(unpaidBillTotal)}
                    </span>
                  </div>
                </div>
              </>
            )}
          </motion.div>
        ) : null}

        {activeScreen === 'success' ? (
          <motion.div
            key="success"
            className="qr-order-nav-pad flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center"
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
            {lastOrderCounterPay ? (
              <div className="w-full max-w-xs rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
                {t('qrOrder.payAtCounterNotice')}
              </div>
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

      {signedIn &&
      activeScreen !== 'gate' &&
      activeScreen !== 'signin' ? (
        <div
          ref={cartBarRef}
          className="qr-order-bottom-nav qr-order-safe-bottom"
        >
          <motion.nav
            className="qr-order-bottom-nav-inner"
            aria-label={t('qrOrder.navHome')}
          >
            <button
              type="button"
              className={cn(
                'qr-order-nav-btn',
                (activeScreen === 'menu' || activeScreen === 'home') &&
                  'is-active'
              )}
              onClick={() => setScreen('menu')}
            >
              <Home className="h-5 w-5" />
              {activeScreen === 'menu' || activeScreen === 'home' ? (
                <span className="text-xs font-semibold">{t('qrOrder.navHome')}</span>
              ) : null}
            </button>
            <button
              type="button"
              className={cn(
                'qr-order-nav-btn',
                activeScreen === 'cart' && 'is-active'
              )}
              onClick={() => setScreen('cart')}
            >
              <span className="relative flex h-5 w-5 items-center justify-center">
                <ShoppingBag className="h-5 w-5" />
                {cartCount > 0 ? (
                  <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#ef4444] px-1 text-[10px] font-bold text-white">
                    {cartCount}
                  </span>
                ) : null}
              </span>
              {activeScreen === 'cart' ? (
                <span className="text-xs font-semibold">{t('cart')}</span>
              ) : null}
            </button>
            <button
              type="button"
              className={cn(
                'qr-order-nav-btn',
                activeScreen === 'staff' && 'is-active'
              )}
              onClick={() => setScreen('staff')}
              aria-label={t('kiosk.tableHub.staffRequest')}
            >
              <Bell className="h-5 w-5" />
              {activeScreen === 'staff' ? (
                <span className="text-xs font-semibold">
                  {t('qrOrder.navStaff')}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              className={cn(
                'qr-order-nav-btn',
                activeScreen === 'track' && 'is-active'
              )}
              onClick={() => setScreen('track')}
            >
              <ClipboardList className="h-5 w-5" />
              {activeScreen === 'track' ? (
                <span className="text-xs font-semibold">
                  {t('qrOrder.navOrders')}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              className={cn(
                'qr-order-nav-btn',
                activeScreen === 'bill' && 'is-active'
              )}
              onClick={() => setScreen('bill')}
            >
              <Receipt className="h-5 w-5" />
            </button>
          </motion.nav>
        </div>
      ) : (
        <div ref={cartBarRef} className="hidden" />
      )}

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
          const product = customizeProduct;
          const origin = lastFlyOriginRef.current;
          setCustomizeOpen(false);
          setCustomizeProduct(null);
          setCustomizeLoading(false);
          setCustomizeHydrating(false);
          window.setTimeout(() => {
            addToCart(product, mapped, variation ?? null, origin);
            for (let i = 1; i < times; i += 1) {
              addToCart(product, mapped, variation ?? null, origin, {
                skipFly: true,
              });
            }
          }, 220);
        }}
      />
    </div>
  );
}
