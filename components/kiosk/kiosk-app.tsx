'use client';

import {
  ArrowLeft,
  Banknote,
  CheckCircle,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  Settings,
  ShoppingCart,
  Store,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { useRestaurantRegional } from '@/hooks/use-restaurant-regional';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';

import { MenuOfferChoiceDialog } from '@/components/order/menu-offer-choice-dialog';
import { TableFloorPickerDialog } from '@/components/dashboard/tables/table-floor-picker';
import {
  type AttributeGroup,
  type SelectedProductVariation,
} from '@/components/order/product-customize-dialog';
import { KioskItemFlow } from '@/components/kiosk/kiosk-item-flow';
import { getCategoryDisplayImageUrl } from '@/lib/menu/category-display-image';
import { findBundleParentProducts } from '@/lib/menu/find-bundle-parent-products';
import {
  fetchCustomerMenuProductDetail,
  KIOSK_DETAIL_CACHE_TTL_MS,
  overlayLiveCatalogPrices,
  peekCustomerMenuProductDetail,
  persistKioskDetailCache,
  restoreKioskDetailCache,
} from '@/lib/menu/fetch-menu-product-detail';
import { warmKioskCatalog } from '@/lib/kiosk/warm-kiosk-catalog';
import { LazyMenuProductImage } from '@/components/menu/lazy-menu-product-image';
import { LanguageSwitcher } from '@/components/main/language-switcher';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { buildCustomerAttributeGroup } from '@/lib/menu/build-customer-attribute-group';
import { customerMenuItemImageUrl } from '@/lib/menu/menu-item-image-utils';
import { ProductLineDetails } from '@/components/orders/product-line-details';
import {
  buildProductImageByIdMap,
  cartLineDisplayName,
  cartLineTitle,
  resolveCartLineImageUrl,
} from '@/lib/cart-line-display';
import {
  cartLineTotal,
  cartLineUnitTotal,
  normalizeCartModifiers,
} from '@/lib/cart-normalize';
import {
  compactCartImageUrl,
  writeCartToLocalStorage,
} from '@/lib/cart-storage';
import { cn } from '@/lib/utils';
import { buildThemeCssVars } from '@/lib/restaurant-theme';
import { normalizeUiLanguage } from '@/lib/i18n/language-cookie';
import type { UiLanguage } from '@/lib/i18n/resources';
import { resolveBilingualText } from '@/lib/menu/bilingual-text';
import { getMenuItemDisplayPrice } from '@/lib/menu-item-pricing';
import { productNeedsCustomizeDialog } from '@/lib/menu/personalize-options';
import {
  kioskBasePath,
  kioskCartStorageKey,
  kioskCheckoutDraftKey,
  kioskSuccessPath,
  parseKioskDeepLinkParams,
} from '@/lib/kiosk-path';
import { submitKioskOrder } from '@/lib/offline/submit-order';
import { useCustomerAccountOptional } from '@/components/customer-app/customer-account-context';
import { KioskQrSignInDialog } from '@/components/kiosk/kiosk-qr-sign-in-dialog';
import { KioskIdleCountdown } from '@/components/kiosk/kiosk-idle-countdown';
import { useKioskIdleHome } from '@/components/kiosk/use-kiosk-idle-home';
import { startBizumHostedCheckout } from '@/components/payments/bizum-checkout-button';
import {
  KioskTableHubGate,
  type TableHubTab,
} from '@/components/kiosk/kiosk-table-hub';
import {
  clearKioskTableQrCookie,
  setKioskTableQrCookie,
} from '@/lib/kiosk-qr-cookie';
import {
  loadKioskQrContext,
  saveKioskQrContext,
} from '@/lib/kiosk-qr-context-storage';
import {
  buildKioskMenuBrowseUrl,
  buildKioskMenuCategoriesUrl,
  buildKioskMenuCategoryItemsUrl,
} from '@/lib/customer-menu-client';
import { useProgressiveCustomerMenu } from '@/hooks/use-progressive-customer-menu';
import {
  ProductCardSkeletonGrid,
  CategoryPillSkeleton,
} from '@/components/menu/product-card-skeleton';
import {
  parseRestaurantServiceCharges,
  resolveServiceChargeAmount,
  type RestaurantServiceCharges,
} from '@/lib/restaurant-service-charge';
import {
  parseRestaurantFulfillmentSettings,
  type RestaurantFulfillmentSettings,
} from '@/lib/restaurant-fulfillment-settings';
import {
  CardPaymentDialogs,
  useCardPaymentFlow,
} from '../payments/card-payment-flow';
import { KioskKeyboard } from '@/components/kiosk/kiosk-keyboard';
import { saveKioskReceiptSnapshot } from '@/lib/kiosk-print-receipt';
import { formatBranchDateTime } from '@/lib/branch-timezone';
import { receiptLinesFromCartLine } from '@/lib/receipt-item-lines';
import { publicId } from '@/lib/public-id';
import { FeatureDisabledScreen } from '@/components/common/feature-disabled-screen';

/** Fixed light product tiles — kiosk stays light like online storefront (no dark mode). */
const KIOSK_PRODUCT_CARD =
  'cursor-pointer overflow-hidden rounded-lg border border-[#e2e8f0] bg-white text-[#0f172a] shadow-sm transition hover:shadow-md active:scale-[0.99] dark:border-[#e2e8f0] dark:bg-white dark:text-[#0f172a] dark:shadow-sm';

/** Responsive product grid — matches POS column breakpoints. */
const KIOSK_PRODUCT_GRID =
  'grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6';

type KioskKeyboardField = 'name' | 'phone' | 'instructions';

function titleCaseKioskName(raw: string) {
  return raw.replace(
    /(^|\s)([a-z])/g,
    (_, gap: string, letter: string) => gap + letter.toUpperCase()
  );
}

function applyKioskKey(prev: string, key: string, maxLength: number) {
  if (key === 'del') return prev.slice(0, -1);
  if (prev.length >= maxLength) return prev;
  if (key === ' ' && (prev.length === 0 || prev.endsWith(' '))) return prev;
  return prev + key;
}

function formatKioskOrderApiError(
  body: unknown,
  t: (key: string) => string
): string {
  if (!body || typeof body !== 'object') {
    return t('couldNotPlaceOrder');
  }
  const err = (body as { error?: unknown }).error;
  if (typeof err === 'string') return err;
  return t('couldNotPlaceOrder');
}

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

type CustomerMenuProduct = {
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
  }[];
  attributeGroups: {
    id: string;
    name: string;
    selectionType: 'SINGLE' | 'MULTIPLE';
    sourceType?: 'CATEGORY' | 'PRODUCT';
    required: boolean;
    minItems: number | null;
    maxItems: number | null;
    linkedProduct?: {
      id: string;
      name: string;
      description: string | null;
      imageUrl: string | null;
      price: number;
      salePrice: number | null;
    } | null;
    linkedCategory: {
      id: string;
      name: string;
      items: {
        id: string;
        name: string;
        description: string | null;
        imageUrl: string | null;
        price: number;
        salePrice: number | null;
        variations?: {
          id: string;
          name?: string;
          title?: string;
          imageUrl?: string | null;
          swatchHex?: string | null;
          priceDelta: number;
          sortOrder?: number;
        }[];
      }[];
    };
  }[];
  personalizeGroups?: {
    id: string;
    parentName: string;
    maxItems: number;
    options: Array<{
      id: string;
      name: string;
      imageUrl?: string | null;
    }>;
  }[];
  offersFromThis?: {
    id: string;
    sortOrder: number;
    offeredItem: {
      id: string;
      name: string;
      description: string | null;
      imageUrl: string | null;
      price: number;
      salePrice: number | null;
    };
  }[];
  dealsFromThis?: Array<{
    id: string;
    dealItemId: string;
    dealItem: {
      id: string;
      name: string;
      description?: string | null;
      imageUrl: string | null;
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
      }[];
    };
  }>;
};

type CustomerMenuCategory = {
  id: string;
  name: string;
  imageUrl?: string | null;
  items: CustomerMenuProduct[];
};

type MenuRestaurant = {
  id: string;
  name: string;
  logoUrl: string | null;
  mainBannerUrl: string | null;
  themePrimaryColor?: string | null;
  slug: string;
  menus: CustomerMenuCategory[];
  serviceCharges?: RestaurantServiceCharges;
};

type DiningTableOption = {
  id: string;
  name: string;
  sortOrder: number;
};

function effectiveUnitPrice(price: number, salePrice: number | null) {
  if (salePrice != null && salePrice > 0 && salePrice < price) return salePrice;
  return price;
}

type KioskProductCardProps = {
  p: CustomerMenuProduct;
  uiLang: UiLanguage;
  formatMoney: (n: number) => string;
  qty: number;
  onTap: (p: CustomerMenuProduct) => void;
  onBumpQty: (productId: string, delta: number) => void;
  cardRef?: (el: HTMLDivElement | null) => void;
  onCaptureFlyOrigin?: (productId: string, el: HTMLElement) => void;
};

/** Stable outside KioskApp so cart updates do not remount every tile (image blink). */
const KioskProductCard = memo(function KioskProductCard({
  p,
  uiLang,
  formatMoney,
  qty,
  onTap,
  onBumpQty,
  cardRef,
  onCaptureFlyOrigin,
}: KioskProductCardProps) {
  const { t } = useTranslation();
  const priceDisplay = getMenuItemDisplayPrice(p);
  const showStrike = priceDisplay.compareAt != null;
  const displayName = resolveBilingualText(p.name, uiLang);
  const actionLabel = productNeedsCustomizeDialog(p)
    ? t('customizePlus')
    : t('addPlus');

  const captureOrigin = (el: HTMLElement | null) => {
    if (!el || !onCaptureFlyOrigin) return;
    onCaptureFlyOrigin(p.id, el);
  };

  return (
    <Card
      ref={cardRef}
      role="button"
      tabIndex={0}
      className={cn(KIOSK_PRODUCT_CARD, 'rounded-lg border')}
      onPointerDown={(e) => {
        captureOrigin(e.currentTarget);
      }}
      onClick={() => onTap(p)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          captureOrigin(e.currentTarget);
          onTap(p);
        }
      }}
    >
      <CardContent className="p-3">
        <LazyMenuProductImage
          src={p.imageUrl}
          hasImage={p.hasImage ?? Boolean(p.imageUrl)}
          alt={displayName}
          className="aspect-square w-full rounded-lg pointer-events-none"
        />
        <h3 className="mt-2 line-clamp-2 text-sm font-semibold leading-tight text-[#0f172a]">
          {displayName}
        </h3>
        <div className="mt-1 flex items-baseline gap-2">
          {priceDisplay.hasFromPrefix ? (
            <span className="text-xs font-normal text-[#94a3b8]">
              {t('priceFromLabel')}
            </span>
          ) : null}
          <span className="text-sm font-bold text-primary">
            {formatMoney(priceDisplay.amount)}
          </span>
          {showStrike && priceDisplay.compareAt != null ? (
            <span className="text-xs text-[#94a3b8] line-through">
              {formatMoney(priceDisplay.compareAt)}
            </span>
          ) : null}
        </div>
        <div
          className="mt-3 flex items-center gap-2"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            e.stopPropagation();
            captureOrigin(e.currentTarget.closest('[role="button"]') as HTMLElement | null);
          }}
        >
          {qty > 0 ? (
            <>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="h-9 w-9 shrink-0"
                onClick={() => onBumpQty(p.id, -1)}
                aria-label={t('decreaseProductQuantity', { name: displayName })}
              >
                <Minus className="h-4 w-4" /> 
              </Button>
              <span className="min-w-[2ch] text-center text-sm font-medium">
                {qty}
              </span>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="h-9 w-9 shrink-0"
                onClick={() => onTap(p)}
                aria-label={t('increaseProductQuantity', { name: displayName })}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </>
          ) : (
            <Button
              type="button"
              className="w-full bg-primary font-semibold text-primary-foreground hover:brightness-95"
              onClick={() => onTap(p)}
            >
              {actionLabel}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
});

type KioskHorizontalRowProps = {
  title: string;
  products: CustomerMenuProduct[];
  uiLang: UiLanguage;
  formatMoney: (n: number) => string;
  qtyOnMenu: (productId: string) => number;
  onTap: (p: CustomerMenuProduct) => void;
  onBumpQty: (productId: string, delta: number) => void;
  setProductCardRef: (productId: string, el: HTMLDivElement | null) => void;
  onCaptureFlyOrigin: (productId: string, el: HTMLElement) => void;
};

const KioskHorizontalRow = memo(function KioskHorizontalRow({
  title,
  products,
  uiLang,
  formatMoney,
  qtyOnMenu,
  onTap,
  onBumpQty,
  setProductCardRef,
  onCaptureFlyOrigin,
}: KioskHorizontalRowProps) {
  if (products.length === 0) return null;
  return (
    <section className="mb-6">
      <h2 className="mb-3 text-lg font-bold text-[#0f172a]">{title}</h2>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {products.map((p) => (
          <div key={p.id} className="w-[140px] shrink-0">
            <KioskProductCard
              p={p}
              uiLang={uiLang}
              formatMoney={formatMoney}
              qty={qtyOnMenu(p.id)}
              onTap={onTap}
              onBumpQty={onBumpQty}
              cardRef={(el) => setProductCardRef(p.id, el)}
              onCaptureFlyOrigin={onCaptureFlyOrigin}
            />
          </div>
        ))}
      </div>
    </section>
  );
});

function getSignature(
  mods: CartModifierSelection[],
  variationId: string | null
): string {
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

function lineUnitTotal(line: CartLine) {
  return cartLineUnitTotal(line);
}

function lineTotal(line: CartLine) {
  return cartLineTotal(line);
}

function loadCart(
  slug: string,
  branchId: string,
  itemFallback: string
): CartLine[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(kioskCartStorageKey(slug, branchId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
      (row): row is CartLine =>
        !!row &&
        typeof row === 'object' &&
        typeof (row as CartLine).lineId === 'string' &&
        typeof (row as CartLine).menuItemId === 'string'
      )
      .map((row) => ({
        ...row,
        productName: String(row.productName ?? itemFallback),
        baseUnitPrice: Number.isFinite(Number(row.baseUnitPrice))
          ? Number(row.baseUnitPrice)
          : 0,
        quantity:
          Number.isFinite(Number(row.quantity)) && Number(row.quantity) > 0
            ? Number(row.quantity)
            : 1,
        variationPriceDelta: Number.isFinite(Number(row.variationPriceDelta))
          ? Number(row.variationPriceDelta)
          : 0,
        modifiers: normalizeCartModifiers(row.modifiers),
      }));
  } catch {
    return [];
  }
}

function saveCart(slug: string, branchId: string, lines: CartLine[]) {
  writeCartToLocalStorage(kioskCartStorageKey(slug, branchId), lines);
}

function kioskCartLineLabel(line: CartLine): string {
  return cartLineDisplayName(
    line.productName,
    line.variationName,
    line.modifiers
  );
}

function cartSummaryLines(cart: CartLine[], maxLines: number): string[] {
  return cart
    .slice(0, maxLines)
    .map((l) => `${l.quantity}× ${kioskCartLineLabel(l)}`);
}

type Step = 'mode' | 'menu' | 'cart' | 'checkout' | 'done';

function KioskStartSlideshow({ urls }: { urls: string[] }) {
  const [index, setIndex] = useState(0);
  const [hidden, setHidden] = useState<Record<string, true>>({});
  const visible = urls.filter((url) => !hidden[url]);
  const safeIndex = visible.length === 0 ? 0 : index % visible.length;

  useEffect(() => {
    setIndex(0);
  }, [visible.length]);

  useEffect(() => {
    if (visible.length < 2) return;
    const id = window.setInterval(() => {
      setIndex((current) => current + 1);
    }, 4000);
    return () => window.clearInterval(id);
  }, [visible.length]);

  if (visible.length === 0) return null;

  return (
    <>
      <div
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        aria-hidden
      >
        <div
          className="flex h-full transition-transform duration-700 ease-out"
          style={{ transform: `translateX(-${safeIndex * 100}vw)` }}
        >
          {visible.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element -- menu and banner URLs
            <img
              key={src}
              src={src}
              alt=""
              className="h-full w-screen shrink-0 object-cover"
              onError={() =>
                setHidden((current) =>
                  current[src] ? current : { ...current, [src]: true }
                )
              }
            />
          ))}
        </div>
      </div>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-[1] bg-black/40"
      />
    </>
  );
}

export function KioskApp({
  slug,
  branchId,
  branchUrlId,
}: {
  slug: string;
  branchId: string;
  branchUrlId?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { formatMoney, regional } = useRestaurantRegional(slug);
  const kioskPublicBranchId = publicId(branchId, branchUrlId);
  const kioskPath = kioskBasePath(slug, kioskPublicBranchId);
  const [step, setStep] = useState<Step>('mode');
  const [fulfillment, setFulfillment] = useState<
    'dine_in' | 'take_away' | null
  >(null);
  const [categoryId, setCategoryId] = useState<string>('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customizeProduct, setCustomizeProduct] =
    useState<CustomerMenuProduct | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [customizeLoading, setCustomizeLoading] = useState(false);
  const [customizeHydrating, setCustomizeHydrating] = useState(false);
  const customizeLoadTokenRef = useRef(0);
  const productCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const cartFlyTargetRef = useRef<HTMLElement | null>(null);
  const lastFlyFromRef = useRef<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [cartBump, setCartBump] = useState(false);
  const cartBumpTimerRef = useRef<number | null>(null);
  const [menuOfferOpen, setMenuOfferOpen] = useState(false);
  const [menuOfferProduct, setMenuOfferProduct] =
    useState<CustomerMenuProduct | null>(null);
  const [menuOfferBundles, setMenuOfferBundles] = useState<
    CustomerMenuProduct[]
  >([]);
  const [cookingNote, setCookingNote] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [selectedTableId, setSelectedTableId] = useState('');
  const [diningTables, setDiningTables] = useState<DiningTableOption[]>([]);
  const [diningTablesLoaded, setDiningTablesLoaded] = useState(false);
  const [isMobileScan, setIsMobileScan] = useState(false);
  const [fromTableQr, setFromTableQr] = useState(false);
  const [tableHubTab, setTableHubTab] = useState<TableHubTab>('menu');
  const deepLinkAppliedRef = useRef(false);

  const [pendingFulfillment, setPendingFulfillment] = useState<
    'dine_in' | null
  >(null);
  const [fulfillmentChangeOpen, setFulfillmentChangeOpen] = useState(false);
  const [changeDraftFulfillment, setChangeDraftFulfillment] = useState<
    'dine_in' | 'take_away' | null
  >(null);
  const [changeDraftTableId, setChangeDraftTableId] = useState('');
  const [changeDraftTableName, setChangeDraftTableName] = useState('');
  const [changeFloorPickerOpen, setChangeFloorPickerOpen] = useState(false);
  const [keyboardField, setKeyboardField] = useState<KioskKeyboardField | null>(
    null
  );
  const [placing, setPlacing] = useState(false);
  const [paymentMode, setPaymentMode] = useState<'cash' | 'card' | 'bizum'>('cash');
  const [bizumReady, setBizumReady] = useState(false);
  const [paymentPicked, setPaymentPicked] = useState(false);
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const [lastTicketNumber, setLastTicketNumber] = useState<number | null>(null);
  const [branchName, setBranchName] = useState<string | null>(null);
  const [branchTimeZone, setBranchTimeZone] = useState<string | null>(null);
  const [branchValid, setBranchValid] = useState<boolean | null>(null);
  const { t, i18n } = useTranslation();
  const uiLang = normalizeUiLanguage(i18n.resolvedLanguage ?? i18n.language);
  const customerAccount = useCustomerAccountOptional();
  const requiresMobileQrSignIn = fromTableQr && isMobileScan;
  const qrCustomerReady =
    !requiresMobileQrSignIn || Boolean(customerAccount?.account);

  useEffect(() => {
    if (step !== 'cart') setKeyboardField(null);
  }, [step]);

  useEffect(() => {
    let cancelled = false;
    void fetch(
      `/api/customer/payment-config?restaurantSlug=${encodeURIComponent(slug)}`
    )
      .then((res) => res.json())
      .then((body: { data?: { bizum?: { ready?: boolean } } }) => {
        if (!cancelled) setBizumReady(Boolean(body.data?.bizum?.ready));
      })
      .catch(() => {
        if (!cancelled) setBizumReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    deepLinkAppliedRef.current = false;
    const { mobile, method, tableId } = parseKioskDeepLinkParams(searchParams);
    if (method === 'dine_in' || tableId) {
      setFromTableQr(true);
      if (mobile !== null) setIsMobileScan(mobile);
      if (tableId) setSelectedTableId(tableId);
      setFulfillment('dine_in');
      setStep('menu');
      if (mobile !== false) setPaymentMode('cash');
      if (tableId) {
        setKioskTableQrCookie({
          slug,
          branchId,
          tableId,
          mobile: mobile !== false,
        });
      }
    } else {
      const saved = loadKioskQrContext(slug, branchId);
      if (saved) {
        setFromTableQr(true);
        setIsMobileScan(saved.isMobileScan);
        setSelectedTableId(saved.tableId);
        setFulfillment('dine_in');
        setStep('menu');
        if (saved.isMobileScan) {
          setPaymentMode('cash');
        }
        setKioskTableQrCookie({
          slug,
          branchId,
          tableId: saved.tableId,
          mobile: saved.isMobileScan,
        });
      } else {
        setFromTableQr(false);
        clearKioskTableQrCookie();
      }
    }
  }, [slug, branchId, searchParams]);

  useEffect(() => {
    const account = customerAccount?.account;
    if (!account) return;
    setCustomerName(account.name.trim());
    setCustomerEmail(account.email.trim());
  }, [customerAccount?.account]);

  const categoryItemsUrl = useCallback(
    (id: string, page: number, limit: number) =>
      buildKioskMenuCategoryItemsUrl(slug, id, branchId, { page, limit }),
    [slug, branchId]
  );

  const {
    restaurantMeta,
    categories: progressiveCategories,
    categoriesLoading,
    menuComplete,
    error: menuError,
  } = useProgressiveCustomerMenu<CustomerMenuProduct>({
    categoriesUrl: buildKioskMenuCategoriesUrl(slug, branchId),
    browseUrl: slug && branchId ? buildKioskMenuBrowseUrl(slug, branchId) : null,
    categoryItemsUrl,
    enabled: Boolean(slug),
    batchSize: 100,
    categoryConcurrency: 4,
    retainKey: slug && branchId ? `kiosk:${slug}:${branchId}` : null,
  });

  const menu = useMemo((): MenuRestaurant | null => {
    if (!restaurantMeta) return null;
    const menus: CustomerMenuCategory[] = progressiveCategories.map((c) => ({
      id: c.id,
      name: resolveBilingualText(c.name, uiLang),
      imageUrl: c.imageUrl,
      items: c.items.map((item) => ({ ...item, categoryId: c.id })),
    }));
    return {
      id: String(restaurantMeta.id ?? ''),
      name: String(restaurantMeta.name ?? ''),
      logoUrl: (restaurantMeta.logoUrl as string | null) ?? null,
      mainBannerUrl: (restaurantMeta.mainBannerUrl as string | null) ?? null,
      themePrimaryColor:
        (restaurantMeta.themePrimaryColor as string | null) ?? null,
      slug: String(restaurantMeta.slug ?? slug),
      menus,
      serviceCharges: restaurantMeta.serviceCharges as
        | RestaurantServiceCharges
        | undefined,
    };
  }, [restaurantMeta, progressiveCategories, slug, uiLang]);

  const catalogCategories = useMemo(
    () =>
      progressiveCategories.map((category) => ({
        id: category.id,
        productIds: category.items.map((item) => item.id),
      })),
    [progressiveCategories]
  );
  const [catalogWarm, setCatalogWarm] = useState({
    loaded: 0,
    total: 0,
    done: false,
  });

  useLayoutEffect(() => {
    if (!slug || !menuComplete) {
      setCatalogWarm({ loaded: 0, total: 0, done: false });
      return;
    }
    if (catalogCategories.length === 0) {
      setCatalogWarm({ loaded: 0, total: 0, done: true });
      return;
    }

    restoreKioskDetailCache(slug);
    const detailQuery = { slug };
    const alreadyWarm = catalogCategories.every((category) =>
      category.productIds.every((id) =>
        peekCustomerMenuProductDetail(id, detailQuery)
      )
    );
    if (alreadyWarm) {
      setCatalogWarm({
        loaded: catalogCategories.length,
        total: catalogCategories.length,
        done: true,
      });
      return;
    }

    let cancelled = false;
    setCatalogWarm({
      loaded: 0,
      total: catalogCategories.length,
      done: false,
    });
    void warmKioskCatalog({
      categories: catalogCategories,
      query: { slug },
      signal: { cancelled: () => cancelled },
      onProgress: (progress) => {
        if (!cancelled) setCatalogWarm({ ...progress, done: false });
      },
    }).finally(() => {
      if (!cancelled) {
        persistKioskDetailCache(slug);
        setCatalogWarm((current) => ({ ...current, done: true }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [branchId, catalogCategories, menuComplete, slug]);

  const catalogReady = Boolean(menuComplete && catalogWarm.done && !menuError);
  const catalogFraction =
    progressiveCategories.length === 0
      ? 0
      : progressiveCategories.filter((category) => category.loaded).length /
        progressiveCategories.length;
  const startupStatus =
    catalogWarm.total > 0
      ? t('kioskProductsLoaded', {
          loaded: catalogWarm.loaded,
          total: catalogWarm.total,
        })
      : catalogCategories.length > 0
        ? t('kioskCategoriesFound', {
            loaded: progressiveCategories.filter((category) => category.loaded)
              .length,
            total: catalogCategories.length,
          })
        : '';
  const startupPercent = !menuComplete
    ? Math.round(catalogFraction * 40)
    : catalogWarm.total === 0
      ? 100
      : Math.min(
          100,
          40 + Math.round((catalogWarm.loaded / catalogWarm.total) * 60)
        );

  const fulfillmentSettings = useMemo(
    (): RestaurantFulfillmentSettings =>
      parseRestaurantFulfillmentSettings(
        (restaurantMeta?.fulfillmentSettings as
          | RestaurantFulfillmentSettings
          | undefined) ?? undefined
      ),
    [restaurantMeta?.fulfillmentSettings]
  );

  const onscreenKeyboardEnabled = fulfillmentSettings.onscreenKeyboardEnabled;

  useEffect(() => {
    if (!onscreenKeyboardEnabled) setKeyboardField(null);
  }, [onscreenKeyboardEnabled]);

  const openKeyboardField = (field: KioskKeyboardField) => {
    if (!onscreenKeyboardEnabled) return;
    setKeyboardField(field);
  };

  const renderKioskKeyboard = (field: KioskKeyboardField) => {
    if (step !== 'cart' || !onscreenKeyboardEnabled || keyboardField !== field) {
      return null;
    }
    return (
      <div className="kiosk-keys-wrap">
        <KioskKeyboard
          mode={field === 'phone' ? 'phone' : 'text'}
          onKey={(key) => {
            const maxLength = field === 'phone' ? 40 : field === 'name' ? 120 : 500;
            if (field === 'name') {
              setCustomerName((prev) =>
                titleCaseKioskName(applyKioskKey(prev, key, maxLength))
              );
            } else if (field === 'phone') {
              setCustomerPhone((prev) =>
                applyKioskKey(prev, key, maxLength).replace(/\D/g, '')
              );
            } else {
              setCookingNote((prev) => applyKioskKey(prev, key, maxLength));
            }
          }}
        />
      </div>
    );
  };

  useEffect(() => {
    if (!restaurantMeta || fromTableQr || !catalogReady) return;
    if (!fulfillmentSettings.dineInEnabled && step === 'mode') {
      setFulfillment('take_away');
      setStep('menu');
    }
  }, [
    restaurantMeta,
    fromTableQr,
    catalogReady,
    fulfillmentSettings.dineInEnabled,
    step,
  ]);

  useEffect(() => {
    if (!restaurantMeta || !fromTableQr) return;
    if (!fulfillmentSettings.dineInEnabled) {
      toast.error(t('dineInNotAvailable'));
      setFromTableQr(false);
      setSelectedTableId('');
      setFulfillment('take_away');
      setStep('menu');
    }
  }, [restaurantMeta, fromTableQr, fulfillmentSettings.dineInEnabled]);

  const menuLoading = categoriesLoading && progressiveCategories.length === 0;

  useEffect(() => {
    const sessionId = searchParams.get('session_id')?.trim();
    if (sessionId) {
      (async () => {
        let paid = false;
        for (let i = 0; i < 6; i += 1) {
          try {
            const res = await fetch(
              `/api/stripe/verify-session?session_id=${encodeURIComponent(sessionId)}`
            );
            const body = (await res.json().catch(() => ({}))) as {
              paid?: boolean;
            };
            if (res.ok && body.paid === true) {
              paid = true;
              break;
            }
          } catch {
            // retry
          }
          await new Promise((resolve) => setTimeout(resolve, 1200));
        }

        if (paid) {
          try {
            localStorage.removeItem(kioskCartStorageKey(slug, branchId));
            localStorage.removeItem(kioskCheckoutDraftKey(slug, branchId));
          } catch {
            // ignore storage errors
          }
          setCart([]);
          setStep('menu');
          toast.success(t('paymentReceivedOrderSent'));
        } else {
          toast.info(t('paymentProcessingSyncSoon'));
        }
        router.replace(kioskPath);
      })();
      return;
    }
    setCart(loadCart(slug, branchId, t('itemFallback')));
  }, [slug, branchId, kioskPath, searchParams, router, t]);

  useEffect(() => {
    if (step !== 'checkout') return;
    if (cart.length > 0) return;
    const restored = loadCart(slug, branchId, t('itemFallback'));
    if (restored.length > 0) {
      setCart(restored);
    }
  }, [step, cart.length, slug, branchId, t]);

  const persistCart = useCallback(
    (next: CartLine[]) => {
      setCart(next);
      saveCart(slug, branchId, next);
    },
    [slug, branchId]
  );

  useEffect(() => {
    const name = branchName?.trim();
    if (!name) return;
    try {
      sessionStorage.setItem('foodluk-kiosk-branch-name', name);
    } catch {
      // ignore private-mode storage failures
    }
  }, [branchName]);

  useEffect(() => {
    let cancelled = false;
    const slow = window.setTimeout(() => {
      if (!cancelled) {
        setBranchValid((current) => (current == null ? true : current));
      }
    }, 8000);
    (async () => {
      try {
        const res = await fetch(
          `/api/customer/branches?slug=${encodeURIComponent(slug)}`
        );
        const json = (await res.json().catch(() => ({}))) as {
          data?: {
            id: string;
            urlId?: string;
            name: string;
            timeZone?: string | null;
          }[];
        };
        if (cancelled) return;
        const match = (json.data ?? []).find(
          (b) =>
            b.id === branchId ||
            b.urlId === branchId ||
            b.urlId === branchUrlId
        );
        if (match) {
          setBranchValid(true);
          setBranchName(match.name);
          setBranchTimeZone(match.timeZone?.trim() || null);
        } else {
          setBranchValid(false);
          setBranchName(null);
          setBranchTimeZone(null);
        }
      } catch {
        if (!cancelled) {
          setBranchValid(false);
          setBranchName(null);
        }
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(slow);
    };
  }, [slug, branchId, branchUrlId]);

  useEffect(() => {
    let cancelled = false;
    setDiningTablesLoaded(false);
    (async () => {
      try {
        const tableParams = new URLSearchParams({ slug });
        if (branchId?.trim()) {
          tableParams.set('branchId', branchId.trim());
        }
        const res = await fetch(
          `/api/customer/tables?${tableParams.toString()}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const body = (await res.json().catch(() => ({}))) as {
          data?: DiningTableOption[];
        };
        if (!cancelled) {
          const list = Array.isArray(body.data) ? body.data : [];
          setDiningTables(list);
          setSelectedTableId((prev) =>
            prev && list.some((t) => t.id === prev) ? prev : ''
          );
        }
      } catch {
        if (!cancelled) {
          setDiningTables([]);
          setSelectedTableId('');
        }
      } finally {
        if (!cancelled) setDiningTablesLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, branchId]);

  useEffect(() => {
    if (deepLinkAppliedRef.current) return;
    if (searchParams.get('session_id')?.trim()) return;
    if (!diningTablesLoaded) return;

    const { mobile, method, tableId } = parseKioskDeepLinkParams(searchParams);
    if (mobile !== null) setIsMobileScan(mobile);

    const hasDeepLinkParams =
      mobile !== null || method !== null || Boolean(tableId);
    if (!hasDeepLinkParams) return;

    if (method === 'dine_in' && tableId) {
      const matched = diningTables.find(
        (t) =>
          t.id === tableId ||
          (t as { urlId?: string }).urlId === tableId
      );
      if (matched) {
        setSelectedTableId(matched.id);
        setFulfillment('dine_in');
        setFromTableQr(true);
        setPaymentMode('cash');
        setStep('menu');
        const isMobile = mobile !== false;
        saveKioskQrContext(slug, branchId, {
          fromTableQr: true,
          isMobileScan: isMobile,
          tableId: matched.id,
          fulfillment: 'dine_in',
        });
        setKioskTableQrCookie({
          slug,
          branchId,
          tableId: matched.id,
          mobile: isMobile,
        });
        deepLinkAppliedRef.current = true;
        // Keep table QR query until Google sign-in finishes so OAuth returnTo
        // and the server plan gate still see tableID.
        const needsSignIn = isMobile && !customerAccount?.account;
        if (!needsSignIn) {
          router.replace(kioskPath);
        }
        return;
      }
      toast.warn(t('tableQrNotAvailable'));
    }

    deepLinkAppliedRef.current = true;
    router.replace(kioskPath);
  }, [
    customerAccount?.account,
    diningTables,
    diningTablesLoaded,
    kioskPath,
    router,
    searchParams,
    slug,
    branchId,
    t,
  ]);

  // After mobile QR Google sign-in, clean the URL (cookie still bypasses upgrade).
  useEffect(() => {
    if (!fromTableQr || !isMobileScan) return;
    if (!customerAccount?.account) return;
    if (!selectedTableId) return;
    const { tableId } = parseKioskDeepLinkParams(searchParams);
    if (!tableId) return;
    router.replace(kioskPath);
  }, [
    customerAccount?.account,
    fromTableQr,
    isMobileScan,
    kioskPath,
    router,
    searchParams,
    selectedTableId,
  ]);

  const allProducts = useMemo(() => {
    if (!menu) return [];
    return menu.menus.flatMap((c) =>
      c.items.map((p) => ({ ...p, categoryName: c.name }))
    );
  }, [menu]);

  const startSlideUrls = useMemo(() => {
    const urls: string[] = [];
    const push = (value: unknown) => {
      if (typeof value !== 'string') return;
      const trimmed = value.trim();
      if (!trimmed || urls.includes(trimmed)) return;
      urls.push(trimmed);
    };
    push(restaurantMeta?.mainBannerUrl);
    const banners = restaurantMeta?.menuBannerUrls;
    if (Array.isArray(banners)) {
      for (const banner of banners) push(banner);
    }
    for (const product of allProducts) {
      if (urls.length >= 12) break;
      push(product.imageUrl);
    }
    return urls;
  }, [allProducts, restaurantMeta]);

  const productImageById = useMemo(
    () => buildProductImageByIdMap(allProducts),
    [allProducts]
  );

  const displayedProducts = useMemo(() => {
    if (!menu) return [];
    if (categoryId === 'all') return allProducts;
    return menu.menus.find((c) => c.id === categoryId)?.items ?? [];
  }, [menu, categoryId, allProducts]);

  const recommended = useMemo(() => {
    const withDeal = allProducts.filter(
      (p) => p.salePrice != null && p.salePrice > 0 && p.salePrice < p.price
    );
    return withDeal.slice(0, 10);
  }, [allProducts]);

  const offeredPool = useMemo(() => {
    const byId = new Map<string, CustomerMenuProduct>();
    for (const p of allProducts) {
      for (const o of p.offersFromThis ?? []) {
        const it = o.offeredItem;
        if (!it?.id) continue;
        const full = allProducts.find((x) => x.id === it.id);
        const candidate: CustomerMenuProduct = full ?? {
          id: it.id,
          name: it.name,
          description: it.description ?? null,
          imageUrl: it.imageUrl ?? null,
          price: it.price,
          salePrice: it.salePrice ?? null,
          categoryId: p.categoryId,
          attributeGroups: [],
          offersFromThis: undefined,
        };
        if (!byId.has(candidate.id)) byId.set(candidate.id, candidate);
      }
    }
    return [...byId.values()].slice(0, 12);
  }, [allProducts]);

  const cartCount = useMemo(
    () => cart.reduce((s, l) => s + l.quantity, 0),
    [cart]
  );
  const cartSubtotal = useMemo(
    () => cart.reduce((s, l) => s + lineTotal(l), 0),
    [cart]
  );
  const serviceChargeAmount = useMemo(
    () =>
      resolveServiceChargeAmount(
        menu?.serviceCharges ?? parseRestaurantServiceCharges(undefined),
        'kiosk'
      ),
    [menu?.serviceCharges]
  );
  const cartGrandTotal = cartSubtotal + serviceChargeAmount;

  const cardPayment = useCardPaymentFlow({
    amount: cartGrandTotal,
    orderIdPrefix: 'KIOSK-PRE',
    formatMoney,
    currency: regional.currencyCode,
    beforeCharge: async () => {
      if (cart.length === 0) return t('cartEmpty');
      try {
        const res = await fetch('/api/kiosk/orders/check-stock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            restaurantSlug: slug,
            branchId,
            lines: cart.map((line) => ({
              menuItemId: line.menuItemId,
              quantity: line.quantity,
              variationId: line.variationId,
              modifiers: line.modifiers,
            })),
          }),
        });
        if (res.ok) return null;
        const body: unknown = await res.json().catch(() => null);
        return formatKioskOrderApiError(body, t);
      } catch {
        return t('couldNotCheckIngredientStock');
      }
    },
    onChargeBlocked: (msg) => toast.error(msg),
  });

  const attributeGroupsForDialog: AttributeGroup[] = useMemo(() => {
    if (!customizeProduct) return [];
    const priceById = new Map<
      string,
      { price: number; salePrice: number | null }
    >();
    for (const p of allProducts) {
      priceById.set(p.id, { price: p.price, salePrice: p.salePrice });
    }
    const ordered = [...customizeProduct.attributeGroups].sort(
      (a, b) =>
        Number((a as { sortOrder?: number }).sortOrder ?? 0) -
        Number((b as { sortOrder?: number }).sortOrder ?? 0)
    );
    const built = ordered.map((g) =>
      buildCustomerAttributeGroup(
        g,
        customizeProduct.id,
        (id) => customerMenuItemImageUrl(id, { slug }),
        uiLang
      )
    );
    return overlayLiveCatalogPrices(built, priceById);
  }, [allProducts, customizeProduct, slug, uiLang]);

  const captureFlyOrigin = useCallback(
    (productId: string, el: HTMLElement) => {
      const img = el.querySelector('img');
      const rect = (img ?? el).getBoundingClientRect();
      lastFlyFromRef.current = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
      productCardRefs.current[productId] = el as HTMLDivElement;
    },
    []
  );

  const setProductCardRef = useCallback(
    (productId: string, el: HTMLDivElement | null) => {
      productCardRefs.current[productId] = el;
    },
    []
  );

  const spawnFlyToCart = useCallback(
    (product: { id: string; name: string; imageUrl: string | null }) => {
      if (typeof document === 'undefined' || typeof window === 'undefined') {
        return;
      }
      const bumpCart = () => {
        setCartBump(true);
        if (cartBumpTimerRef.current != null) {
          window.clearTimeout(cartBumpTimerRef.current);
        }
        cartBumpTimerRef.current = window.setTimeout(() => {
          setCartBump(false);
          cartBumpTimerRef.current = null;
        }, 280);
      };
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        bumpCart();
        return;
      }

      const toEl = cartFlyTargetRef.current;
      const fromEl = productCardRefs.current[product.id];
      const fromImg = fromEl?.querySelector('img') ?? null;
      const captured = lastFlyFromRef.current;
      lastFlyFromRef.current = null;

      const fromRect =
        captured ??
        fromImg?.getBoundingClientRect() ??
        fromEl?.getBoundingClientRect() ??
        null;
      const toRect = toEl?.getBoundingClientRect() ?? null;
      if (!toRect || toRect.width < 2 || toRect.height < 2) {
        bumpCart();
        return;
      }

      const size = fromRect
        ? Math.max(
            36,
            Math.min(64, Math.min(fromRect.width, fromRect.height) * 0.75)
          )
        : 48;
      const startLeft = fromRect
        ? fromRect.left + fromRect.width / 2 - size / 2
        : Math.max(16, window.innerWidth * 0.35 - size / 2);
      const startTop = fromRect
        ? fromRect.top + fromRect.height / 2 - size / 2
        : Math.max(16, window.innerHeight * 0.4 - size / 2);
      const endLeft = toRect.left + toRect.width / 2 - size / 2;
      const endTop = toRect.top + toRect.height / 2 - size / 2;
      const dx = endLeft - startLeft;
      const dy = endTop - startTop;

      if (Math.hypot(dx, dy) < 24) {
        bumpCart();
        return;
      }

      const ghost = document.createElement('div');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.className = 'kiosk-fly-to-cart-ghost';
      Object.assign(ghost.style, {
        position: 'fixed',
        left: `${startLeft}px`,
        top: `${startTop}px`,
        width: `${size}px`,
        height: `${size}px`,
        zIndex: '2147483000',
        borderRadius: '12px',
        overflow: 'hidden',
        pointerEvents: 'none',
        boxShadow: '0 12px 32px rgba(0,0,0,0.35)',
        background: '#2a2a2a',
        margin: '0',
        padding: '0',
        transform: 'translate3d(0,0,0) scale(1)',
        opacity: '1',
        willChange: 'transform, opacity',
      } as CSSStyleDeclaration);

      if (product.imageUrl) {
        const img = document.createElement('img');
        img.src = product.imageUrl;
        img.alt = '';
        img.draggable = false;
        Object.assign(img.style, {
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          display: 'block',
        } as CSSStyleDeclaration);
        ghost.appendChild(img);
      } else {
        ghost.style.display = 'flex';
        ghost.style.alignItems = 'center';
        ghost.style.justifyContent = 'center';
        ghost.style.fontWeight = '700';
        ghost.style.fontSize = `${Math.round(size * 0.36)}px`;
        ghost.style.color = '#f5f5f5';
        ghost.textContent = (product.name || '?').charAt(0).toUpperCase();
      }

      document.body.appendChild(ghost);
      void ghost.offsetWidth;

      const midX = dx * 0.45;
      const midY = dy * 0.35 - Math.min(80, Math.abs(dy) * 0.25 + 28);
      const anim = ghost.animate(
        [
          {
            transform: 'translate3d(0px, 0px, 0) scale(1)',
            opacity: 1,
          },
          {
            transform: `translate3d(${midX}px, ${midY}px, 0) scale(0.85)`,
            opacity: 1,
            offset: 0.55,
          },
          {
            transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.28)`,
            opacity: 0.2,
          },
        ],
        {
          duration: 700,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          fill: 'forwards',
        }
      );

      anim.finished.then(() => {
        ghost.remove();
        bumpCart();
      }).catch(() => {
        ghost.remove();
      });
    },
    []
  );

  useEffect(() => {
    return () => {
      if (cartBumpTimerRef.current != null) {
        window.clearTimeout(cartBumpTimerRef.current);
      }
    };
  }, []);

  const addToCart = (
    product: CustomerMenuProduct,
    modifiers: CartModifierSelection[],
    variation?: SelectedProductVariation | null,
    opts?: { skipFly?: boolean }
  ) => {
    if (!opts?.skipFly) {
      spawnFlyToCart({
        id: product.id,
        name: resolveBilingualText(product.name, uiLang),
        imageUrl: product.imageUrl ?? null,
      });
    }

    const baseUnitPrice = effectiveUnitPrice(product.price, product.salePrice);
    const variationId = variation?.id ?? null;
    const modifiersSignature = getSignature(modifiers, variationId);

    setCart((current) => {
      const existing = current.find(
        (l) =>
          l.menuItemId === product.id &&
          l.modifiersSignature === modifiersSignature
      );
      let next: CartLine[];
      if (existing) {
        next = current.map((l) =>
          l.lineId === existing.lineId ? { ...l, quantity: l.quantity + 1 } : l
        );
      } else {
        const line: CartLine = {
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
          baseUnitPrice,
          quantity: 1,
          variationId,
          variationName: variation?.name
            ? resolveBilingualText(variation.name, uiLang)
            : null,
          variationPriceDelta: variation?.priceDelta ?? 0,
          modifiers,
          modifiersSignature,
        };
        next = [...current, line];
      }
      saveCart(slug, branchId, next);
      return next;
    });
  };

  const openCustomize = (
    p: CustomerMenuProduct,
    options?: { loading?: boolean }
  ) => {
    setCustomizeProduct(p);
    setCustomizeLoading(options?.loading ?? false);
    setDialogOpen(true);
  };

  const resolveCatalogProduct = (ref: { id: string }) => {
    const found = allProducts.find((p) => p.id === ref.id);
    if (found) return found;
    const bundle = menuOfferBundles.find((b) => b.id === ref.id);
    return bundle ?? null;
  };

  const proceedWithProduct = async (p: CustomerMenuProduct) => {
    const cached = peekCustomerMenuProductDetail<CustomerMenuProduct>(p.id, {
      slug,
    });
    if (cached) {
      openCustomize(
        { ...cached, categoryId: p.categoryId },
        { loading: false }
      );
      setCustomizeLoading(false);
      setCustomizeHydrating(false);
      return;
    }

    const token = ++customizeLoadTokenRef.current;
    openCustomize(p, { loading: true });
    setCustomizeHydrating(true);
    const full = await fetchCustomerMenuProductDetail<CustomerMenuProduct>(
      p.id,
      { slug },
      { ttlMs: KIOSK_DETAIL_CACHE_TTL_MS }
    );
    if (token !== customizeLoadTokenRef.current) return;
    if (!full) {
      setDialogOpen(false);
      setCustomizeProduct(null);
      setCustomizeLoading(false);
      setCustomizeHydrating(false);
      toast.error(t('productNotFoundToModify'));
      return;
    }
    setCustomizeProduct({ ...full, categoryId: p.categoryId });
    setCustomizeLoading(false);
    setCustomizeHydrating(false);
  };

  const handleProductSelect = (p: CustomerMenuProduct) => {
    const directDeals = (p.dealsFromThis ?? []).map((d) => {
      const existing = allProducts.find((x) => x.id === d.dealItem.id);
      const imageFallback =
        existing?.imageUrl ??
        d.dealItem.imageUrl ??
        (slug
          ? customerMenuItemImageUrl(d.dealItem.id, { slug })
          : null);
      return {
        ...(existing ?? d.dealItem),
        imageUrl: imageFallback,
      } as CustomerMenuProduct;
    });
    const bundles =
      directDeals.length > 0
        ? directDeals
        : findBundleParentProducts(p.id, allProducts);
    if (bundles.length > 0) {
      setMenuOfferProduct(p);
      setMenuOfferBundles(bundles);
      setMenuOfferOpen(true);
      return;
    }
    proceedWithProduct(p);
  };

  const onProductTap = (p: CustomerMenuProduct) => {
    void handleProductSelect(p);
  };

  const qtyOnMenu = useCallback(
    (productId: string) =>
      cart
        .filter((l) => l.menuItemId === productId)
        .reduce((s, l) => s + l.quantity, 0),
    [cart]
  );

  const bumpProductQty = useCallback(
    (productId: string, delta: number) => {
      if (delta > 0) {
        const p = allProducts.find((x) => x.id === productId);
        if (!p) return;
        handleProductSelect(p);
        return;
      }
      setCart((current) => {
        const copy = [...current];
        for (let i = copy.length - 1; i >= 0; i--) {
          if (copy[i]!.menuItemId !== productId) continue;
          const line = copy[i]!;
          if (line.quantity <= 1) copy.splice(i, 1);
          else copy[i] = { ...line, quantity: line.quantity - 1 };
          break;
        }
        saveCart(slug, branchId, copy);
        return copy;
      });
    },
    [allProducts, branchId, slug]
  );

  const adjustLine = (lineId: string, delta: number) => {
    const next = cart
      .map((item) =>
        item.lineId === lineId
          ? { ...item, quantity: item.quantity + delta }
          : item
      )
      .filter((item) => item.quantity > 0);
    persistCart(next);
  };

  const removeLine = (lineId: string) => {
    persistCart(cart.filter((l) => l.lineId !== lineId));
  };

  const clearCart = () => persistCart([]);

  function handleSelectPaymentMode(mode: 'cash' | 'card' | 'bizum') {
    setPaymentMode(mode);
    setPaymentPicked(true);
    cardPayment.resetCardPayment();
  }

  function buildOrderPayload(payment: {
    paymentStatus: 'pending' | 'completed';
    paymentMethod: string;
  }) {
    if (!fulfillment) return null;
      const lines = cart.map((line) => ({
        menuItemId: line.menuItemId,
        quantity: line.quantity,
        unitPrice: lineUnitTotal(line),
      productName: cartLineTitle(line.productName, line.variationName, uiLang),
      variationId: line.variationId,
        modifiers: line.modifiers,
      }));
    return {
        restaurantSlug: slug,
      branchId,
        fulfillment,
      tableId:
        fulfillment === 'dine_in' ? selectedTableId || undefined : undefined,
        lines,
        subtotal: cartSubtotal,
      total: cartGrandTotal,
        cookingNote: cookingNote.trim() || undefined,
      customerName: requiresMobileQrSignIn
        ? customerAccount?.account?.name?.trim() ||
          customerName.trim() ||
          undefined
        : customerName.trim() || undefined,
      customerEmail: requiresMobileQrSignIn
        ? customerAccount?.account?.email?.trim() ||
          customerEmail.trim() ||
          undefined
        : undefined,
        customerPhone: customerPhone.trim() || undefined,
      mobileTableQr: requiresMobileQrSignIn || undefined,
      paymentStatus: payment.paymentStatus,
      paymentMethod: payment.paymentMethod,
    };
  }

  const placeOrder = async (payment: {
    paymentStatus: 'pending' | 'completed';
    paymentMethod: string;
  }) => {
    if (!fulfillment || cart.length === 0) return;
    setPlacing(true);
    try {
      const payload = buildOrderPayload(payment);
      if (!payload) return;
      const result = await submitKioskOrder(payload);
      if (result.status === 'queued') {
        toast.info(
          'You appear offline. This order is saved on this device and will send when you are back online.'
        );
        return;
      }
      const placedId = result.data.shortOrderId ?? result.data.orderId;
      const ticketNumber = result.data.ticketNumber ?? null;
      setLastOrderId(placedId);
      setLastTicketNumber(ticketNumber);
      const tableRaw =
        fulfillment === 'dine_in'
          ? diningTables.find((table) => table.id === selectedTableId)?.name?.trim() ||
            ''
          : '';
      const tableLabel = tableRaw
        ? /^(table|mesa)\b/i.test(tableRaw)
          ? tableRaw
          : `${t('table')} ${tableRaw}`
        : null;
      saveKioskReceiptSnapshot({
        orderId: placedId,
        trackingId: placedId,
        restaurantName: String(menu?.name || restaurantMeta?.name || slug),
        branchName: branchName?.trim() || null,
        dateTime: formatBranchDateTime(new Date(), branchTimeZone),
        ticketNo: ticketNumber,
        paymentMethod: payment.paymentMethod,
        paymentState: payment.paymentStatus,
        tableName: tableLabel,
        customerName: customerName.trim() || null,
        customerPhone: customerPhone.trim() || null,
        mode: fulfillment === 'dine_in' ? 'dine_in' : 'take_away',
        note: cookingNote.trim() || null,
        items: cart.flatMap((line) =>
          receiptLinesFromCartLine(
            {
              productName: line.productName,
              variationName: line.variationName,
              quantity: line.quantity,
              lineTotal: lineTotal(line),
              modifiers: line.modifiers,
            },
            uiLang
          ).map((row) => ({
            name: row.name,
            quantity: row.qty,
            lineTotal: row.lineTotal,
          }))
        ),
        subtotal: cartSubtotal,
        tax: 0,
        discount: 0,
        paidAmount: cartGrandTotal,
        change: 0,
        total: cartGrandTotal,
        regional,
      });
      clearCart();
      cardPayment.resetCardPayment();
      setPaymentMode('cash');
      localStorage.removeItem(kioskCheckoutDraftKey(slug, branchId));
      setCookingNote('');
      setCustomerName('');
      setCustomerPhone('');
      toast.success(
        payment.paymentStatus === 'pending'
          ? 'Order placed — pay at counter when ready.'
          : 'Order placed'
      );
      const queryParams = new URLSearchParams({
        orderId: placedId,
        method: payment.paymentMethod,
        payStatus: payment.paymentStatus,
      });
      if (ticketNumber != null) {
        queryParams.set('ticket', String(ticketNumber));
      }
      if (isMobileScan) {
        queryParams.set('Mobile', 'true');
      }
      router.push(
        `${kioskSuccessPath(slug, kioskPublicBranchId)}?${queryParams.toString()}`
      );
    } catch (e: unknown) {
      const ex = e as { body?: unknown };
      toast.error(
        ex.body !== undefined
          ? formatKioskOrderApiError(ex.body, t)
          : t('couldNotPlaceOrder')
      );
    } finally {
      setPlacing(false);
    }
  };

  const confirmCheckoutOrder = () => {
    if (requiresMobileQrSignIn && !customerAccount?.account) {
      toast.warn(t('signInGoogleBeforeOrder'));
      return;
    }
    if (!fromTableQr && paymentMode === 'card') {
      if (!cardPayment.isCardPaymentComplete) {
        toast.warn(t('completeCardPaymentBeforeConfirm'));
        return;
      }
      void placeOrder({ paymentStatus: 'completed', paymentMethod: 'Card' });
      return;
    }
    if (paymentMode === 'bizum') {
      void startBizumCheckout();
      return;
    }
    void placeOrder({ paymentStatus: 'pending', paymentMethod: 'Cash' });
  };

  const startBizumCheckout = async () => {
    const payload = buildOrderPayload({
      paymentStatus: 'completed',
      paymentMethod: 'Bizum',
    });
    if (!payload) return;
    const digits = customerPhone.replace(/\D/g, '');
    const local = digits.startsWith('34') ? digits.slice(2) : digits;
    const phone = /^[67]\d{8}$/.test(local) ? local : undefined;
    setPlacing(true);
    try {
      await startBizumHostedCheckout({
        amount: cartGrandTotal,
        currency: 'EUR',
        phone,
        title: 'Kiosk order',
        restaurantSlug: slug,
        source: 'kiosk',
        endpoint: '/api/kiosk/orders',
        payload,
        successPath: `${kioskSuccessPath(slug, kioskPublicBranchId)}?orderId={orderId}&method=Bizum&payStatus=completed`,
        cancelPath: kioskPath,
        metadata: { restaurantSlug: slug },
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('couldNotPlaceOrder'));
      setPlacing(false);
    }
  };

  const startOver = () => {
    setLastOrderId(null);
    setLastTicketNumber(null);
    if (fromTableQr) {
      setStep('menu');
      setFulfillment('dine_in');
    } else {
      setStep('mode');
    }
  };

  const resetIdleSessionToHome = useCallback(() => {
    customizeLoadTokenRef.current += 1;
    setDialogOpen(false);
    setCustomizeProduct(null);
    setMenuOfferOpen(false);
    setMenuOfferProduct(null);
    setMenuOfferBundles([]);
    setCookingNote('');
    setCustomerName('');
    setCustomerEmail('');
    setCustomerPhone('');
    setPaymentMode('cash');
    setKeyboardField(null);
    persistCart([]);
    setLastOrderId(null);
    setLastTicketNumber(null);
    if (fromTableQr) {
      setStep('menu');
      setFulfillment('dine_in');
    } else {
      setSelectedTableId('');
      setFulfillment(null);
      setStep('mode');
    }
  }, [fromTableQr, persistCart]);

  const idleEnabled =
    qrCustomerReady &&
    !placing &&
    (step === 'menu' || step === 'cart' || step === 'checkout');
  const {
    secondsLeft: idleSecondsLeft,
    stay: stayOnKiosk,
    leave: leaveKioskIdle,
  } = useKioskIdleHome({
    enabled: idleEnabled,
    idleMs: 60_000,
    warnSeconds: 15,
    onTimeout: resetIdleSessionToHome,
  });

  const renderProductCard = (p: CustomerMenuProduct) => (
    <KioskProductCard
      key={p.id}
      p={p}
      uiLang={uiLang}
      formatMoney={formatMoney}
      qty={qtyOnMenu(p.id)}
      onTap={onProductTap}
      onBumpQty={bumpProductQty}
      cardRef={(el) => setProductCardRef(p.id, el)}
      onCaptureFlyOrigin={captureFlyOrigin}
    />
  );

  if (branchValid === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8fafc] p-6">
        <Loader2 className="animate-spin text-primary h-10 w-10" />
      </div>
    );
  }

  if (branchValid === false) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#f8fafc] p-6">
        <p className="text-center text-[#dc2626]">
          This kiosk branch link is invalid.
        </p>
        <p className="text-center text-sm text-[#64748b]">
          Use a URL like{' '}
          <code className="rounded bg-white px-1 py-0.5 text-xs">
            /kiosk/{slug}/[branchId]
          </code>{' '}
          from Settings → Website &amp; kiosk.
        </p>
      </div>
    );
  }

  if (!menuLoading && menuError) {
    const notFound = menuError === 'Restaurant not found for this link.';
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#f8fafc] p-6">
        <p className="text-center text-[#dc2626]">
          {menuError ?? 'Menu unavailable.'}
        </p>
        {notFound ? (
        <p className="text-center text-sm text-[#64748b]">
          Check the URL slug matches your restaurant slug in Settings.
        </p>
        ) : null}
      </div>
    );
  }

  if (restaurantMeta) {
    const restaurantDisplayName = String(
      menu?.name || restaurantMeta?.name || slug
    );
    if (fromTableQr && !fulfillmentSettings.dineInEnabled) {
      return (
        <FeatureDisabledScreen
          feature="kiosk"
          restaurantName={restaurantDisplayName}
          customMessage="Table dine-in ordering is currently disabled for this restaurant."
          homeUrl="/"
        />
      );
    }
    if (!fromTableQr && !fulfillmentSettings.kioskEnabled) {
      return (
        <FeatureDisabledScreen
          feature="kiosk"
          restaurantName={restaurantDisplayName}
          homeUrl="/"
        />
      );
    }
  }

  const displayMenu: MenuRestaurant = menu ?? {
    id: '',
    name: '',
    logoUrl: null,
    mainBannerUrl: null,
    themePrimaryColor: null,
    slug,
    menus: progressiveCategories.map((c) => ({
      id: c.id,
      name: resolveBilingualText(c.name, uiLang),
      imageUrl: c.imageUrl,
      items: [],
    })),
  };

  const kioskThemeVars = buildThemeCssVars(
    displayMenu.themePrimaryColor
  ) as CSSProperties;

  return (
    <div
      className={cn(
        'relative flex min-h-screen flex-1 flex-col text-[#0f172a]',
        isMobileScan && 'mx-auto w-full max-w-lg shadow-xl'
      )}
      style={kioskThemeVars}
      onPointerDown={() => setKeyboardField(null)}
    >
      {idleSecondsLeft != null ? (
        <KioskIdleCountdown
          secondsLeft={idleSecondsLeft}
          onStay={stayOnKiosk}
          onStartOver={leaveKioskIdle}
        />
      ) : null}
      <div
        className={cn(
          'relative z-10 flex min-h-screen flex-1 flex-col',
          dialogOpen && 'h-dvh max-h-dvh overflow-hidden',
          'bg-[#f8fafc]'
        )}
      >
        <KioskQrSignInDialog
          open={requiresMobileQrSignIn && !customerAccount?.account}
          loading={Boolean(customerAccount?.loading)}
          slug={slug}
          branchId={branchId}
          tableId={selectedTableId || null}
          isMobileScan={isMobileScan}
        />

        <header className="sticky top-0 z-50 border-b border-[#e2e8f0] bg-white/95 px-4 py-3 text-[#0f172a] backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              {displayMenu.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={displayMenu.logoUrl}
                  alt=""
                  className="max-h-10 max-w-25 shrink-0 object-cover"
                />
              ) : null}
              <div className="min-w-0">
                <p className="truncate font-semibold">{displayMenu.name}</p>
                {branchName ? (
                  <p className="truncate text-xs text-[#64748b]">
                    {branchName}
                  </p>
                ) : null}
                {fulfillment ? (
                  <p className="text-xs text-[#64748b]">
                    {fulfillment === 'dine_in' ? t('dineIn') : t('takeAway')}
                    {fulfillment === 'dine_in' && selectedTableId
                      ? ` · ${(() => {
                          const tableName =
                            diningTables.find((x) => x.id === selectedTableId)
                              ?.name ?? selectedTableId;
                          return /^(table|mesa)\b/i.test(tableName.trim())
                            ? tableName.trim()
                            : `${t('table')} ${tableName}`;
                        })()}`
                      : ''}
                    {' · '}
                    {fulfillmentSettings.dineInEnabled ? (
                    <button
                      type="button"
                      className="text-primary underline-offset-2 hover:underline"
                      onClick={() => {
                        setChangeDraftFulfillment(fulfillment);
                        setChangeDraftTableId(selectedTableId);
                        setChangeDraftTableName(
                          diningTables.find((x) => x.id === selectedTableId)
                            ?.name ?? ''
                        );
                        setFulfillmentChangeOpen(true);
                      }}
                    >
                      {t('orderMethodChangeConfirm')}
                    </button>
                    ) : null}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {step === 'mode' ? (
                <div className="flex items-center gap-2" data-kiosk-nav-tools>
                  <LanguageSwitcher variant="inline" tone="light" />
                  <button
                    type="button"
                    data-kiosk-settings
                    aria-label="Settings"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#e2e8f0] bg-white text-[#0f172a] shadow-sm hover:border-primary hover:text-primary"
                    onClick={() => {
                      const bridge = (
                        window as Window & {
                          ReactNativeWebView?: {
                            postMessage: (message: string) => void;
                          };
                        }
                      ).ReactNativeWebView;
                      bridge?.postMessage(
                        JSON.stringify({ type: 'openKioskSetup' })
                      );
                    }}
                  >
                    <Settings className="h-4 w-4" />
                  </button>
                </div>
              ) : null}
              {step === 'menu' ? (
                <Button
                  type="button"
                  variant="default"
                  className={cn(
                    'relative border-[#e2e8f0] bg-white text-[#0f172a] hover:bg-[#f8fafc]',
                    cartBump && 'ring-2 ring-primary/40'
                  )}
                  onClick={() => setStep('cart')}
                >
                  <span
                    ref={(el) => {
                      cartFlyTargetRef.current = el;
                    }}
                    className="inline-flex items-center gap-1"
                  >
                    <ShoppingCart
                      className={cn(
                        'h-4 w-4 transition-transform duration-200',
                        cartBump && 'scale-110 text-primary'
                      )}
                    />
                    <span
                      className={cn(
                        'text-xs font-medium text-primary transition-transform duration-200',
                        cartBump && 'scale-110'
                      )}
                    >
                      {cartCount}
                    </span>
                  </span>
                </Button>
              ) : null}
            </div>
          </div>
          {step !== 'done' ? (
            <ol className="kiosk-flow-steps" aria-label={t('kioskOrderSteps')}>
              {(
                [
                  ['mode', t('kioskStepStart')],
                  ['menu', t('kioskStepFood')],
                  ['cart', t('kioskStepCheck')],
                  ['checkout', t('kioskStepPay')],
                ] as const
              ).map(([id, label], flowIndex) => {
                const current =
                  step === 'mode'
                    ? 0
                    : step === 'menu'
                      ? 1
                      : step === 'cart'
                        ? 2
                        : 3;
                const on = flowIndex === current;
                const done = flowIndex < current;
                return (
                  <li
                    key={id}
                    className={cn(on && 'is-on', done && 'is-done')}
                    aria-current={on ? 'step' : undefined}
                  >
                    <span className="kiosk-flow-num" aria-hidden>
                      {flowIndex + 1}
                    </span>
                    <span>{label}</span>
                  </li>
                );
              })}
            </ol>
          ) : null}
        </header>

        <KioskTableHubGate
          enabled={fromTableQr && Boolean(selectedTableId)}
          slug={slug}
          branchId={branchId}
          tableId={selectedTableId}
          tab={tableHubTab}
          onTabChange={(next) => {
            setTableHubTab(next);
            if (next === 'menu' && (step === 'done' || step === 'mode')) {
              setStep('menu');
            }
          }}
          onOrderMore={() => {
            setTableHubTab('menu');
            setStep('menu');
          }}
        >

        {dialogOpen && customizeProduct ? (
          <KioskItemFlow
            key={customizeProduct.id}
            productName={resolveBilingualText(customizeProduct.name, uiLang)}
            productImageUrl={customizeProduct.imageUrl}
            productDescription={
              customizeProduct.description
                ? resolveBilingualText(customizeProduct.description, uiLang)
                : null
            }
            productBaseUnitPrice={effectiveUnitPrice(
              customizeProduct.price,
              customizeProduct.salePrice
            )}
            variations={(customizeProduct.variations ?? []).map((v) => ({
              id: v.id,
              name:
                (v.name && resolveBilingualText(v.name, uiLang)) ||
                (v.title && resolveBilingualText(v.title, uiLang)) ||
                t('variationLabel'),
              imageUrl: v.imageUrl ?? null,
              swatchHex: v.swatchHex,
              priceDelta: v.priceDelta,
              restaurantVariationId:
                (v as { restaurantVariationId?: string | null })
                  .restaurantVariationId ?? null,
              variationShortLabel:
                (v as { variationShortLabel?: string | null })
                  .variationShortLabel ?? null,
            }))}
            attributeGroups={attributeGroupsForDialog}
            personalizeGroups={customizeProduct.personalizeGroups ?? []}
            ready={!customizeLoading && !customizeHydrating}
            lang={uiLang}
            slug={slug}
            formatMoney={formatMoney}
            regional={regional}
            onClose={() => {
              customizeLoadTokenRef.current += 1;
              setDialogOpen(false);
              setCustomizeProduct(null);
              setCustomizeLoading(false);
              setCustomizeHydrating(false);
            }}
            onConfirm={(mods, variation, quantity = 1) => {
              const mapped: CartModifierSelection[] = mods.map((m) => ({
                attributeGroupId: m.attributeGroupId,
                groupName: m.groupName,
                parentSelectionKey: m.parentSelectionKey,
                selections: m.selections.map((s) => ({
                  menuItemId: s.menuItemId,
                  name: String(s.name ?? 'Option'),
                  unitPrice: Number.isFinite(Number(s.unitPrice))
                    ? Number(s.unitPrice)
                    : 0,
                })),
              }));
              const times = Math.max(1, Math.floor(quantity));
              for (let i = 0; i < times; i += 1) {
                addToCart(
                  customizeProduct,
                  mapped,
                  variation ?? null,
                  i > 0 ? { skipFly: true } : undefined
                );
              }
              setDialogOpen(false);
              setCustomizeProduct(null);
              setCustomizeLoading(false);
              setCustomizeHydrating(false);
            }}
          />
        ) : null}

        {qrCustomerReady && !dialogOpen && step === 'mode' && (
          <div className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-12 relative z-10">
            <KioskStartSlideshow urls={startSlideUrls} />
            <div className="text-center bg-black/25 backdrop-blur p-6 rounded-lg shadow-lg relative z-20">
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl text-primary">
                {catalogReady ? t('whereEatingToday') : t('kioskWelcomeWait')}
              </h1>
              <p className="mt-2 text-sm text-white">
                {catalogReady ? t('tapOptionToBrowse') : t('kioskPreparingMenu')}
              </p>
              {!catalogReady ? (
                <div className="mx-auto mt-5 w-full max-w-sm text-left">
                  <div
                    className="h-3 overflow-hidden rounded-full bg-white/25"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={startupPercent}
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-300"
                      style={{ width: `${startupPercent}%` }}
                    />
                  </div>
                  {startupStatus ? (
                    <p className="mt-2 text-center text-sm font-medium text-white">
                      {startupStatus}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
            {catalogReady ? (
            <div className="grid w-full max-w-md grid-cols-2 gap-4 relative z-20">
              {fulfillmentSettings.dineInEnabled ? (
              <button
                type="button"
                onClick={() => {
                  setPendingFulfillment('dine_in');
                }}
                className="flex flex-col items-center gap-3 rounded-2xl border-2 border-primary bg-gradient-to-b from-primary to-primary/90 p-8 text-white shadow-lg transition hover:opacity-95"
              >
                <UtensilsCrossed className="h-10 w-10" />
                <span className="font-semibold">{t('dineIn')}</span>
              </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setFulfillment('take_away');
                  setStep('menu');
                }}
                className="flex flex-col items-center gap-3 rounded-2xl border-2 border-primary bg-gradient-to-b from-primary to-primary/90 p-8 text-white shadow-lg transition hover:opacity-95"
              >
                <ShoppingBag className="h-10 w-10" />
                <span className="font-semibold">{t('takeAway')}</span>
              </button>
            </div>
            ) : null}
          </div>
        )}

        {qrCustomerReady && !dialogOpen && !catalogReady && step !== 'mode' ? (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#fffaf5]/95 p-6">
            <div className="w-full max-w-md rounded-2xl border border-[#e2e8f0] bg-white p-8 text-center shadow-lg">
              <p className="text-lg font-semibold text-[#0f172a]">
                {t('kioskWelcomeWait')}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                {t('kioskPreparingMenu')}
              </p>
              <div
                className="mx-auto mt-5 h-3 overflow-hidden rounded-full bg-[#e2e8f0]"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={startupPercent}
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-300"
                  style={{ width: `${startupPercent}%` }}
                />
              </div>
              {startupStatus ? (
                <p className="mt-3 text-sm text-[#64748b]">{startupStatus}</p>
              ) : null}
            </div>
          </div>
        ) : null}

        {qrCustomerReady && !dialogOpen && step === 'menu' && (
          <>
            <div className="mx-auto flex w-full flex-1 gap-0">
              <aside className="fixed bottom-28 left-0 top-[132px] z-20 hidden w-36 shrink-0 overflow-hidden border-r border-[#e2e8f0] bg-[#fafafa] py-4 md:block">
                <ScrollArea className="h-full">
                  <nav className="flex flex-col gap-1 px-2">
                    {menuLoading ? (
                      <>
                        <CategoryPillSkeleton className="h-14 w-full rounded-lg" />
                        <CategoryPillSkeleton className="h-14 w-full rounded-lg" />
                        <CategoryPillSkeleton className="h-14 w-full rounded-lg" />
                      </>
                    ) : (
                      <>
                    <button
                      type="button"
                      onClick={() => setCategoryId('all')}
                      className={cn(
                        'rounded-lg px-2 py-2 text-left text-xs font-medium transition',
                        categoryId === 'all'
                          ? 'bg-primary text-primary-foreground'
                          : 'hover:bg-[#f1f5f9]'
                      )}
                    >
                      <Store className="mb-1 h-5 w-5" />
                      All
                    </button>
                        {displayMenu.menus.map((c) => {
                          const thumb = getCategoryDisplayImageUrl(c);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setCategoryId(c.id)}
                          className={cn(
                            'rounded-lg px-2 py-2 text-left text-xs transition',
                            categoryId === c.id
                              ? 'bg-primary text-primary-foreground'
                              : 'hover:bg-[#f1f5f9]'
                          )}
                        >
                          {thumb ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={thumb}
                              alt=""
                              className="mb-1 h-10 w-10 rounded-md object-cover"
                            />
                          ) : (
                            <div className="mb-1 h-10 w-10 rounded-md bg-[#e2e8f0]" />
                          )}
                          <span className="line-clamp-2">{c.name}</span>
                        </button>
                      );
                    })}
                      </>
                    )}
                  </nav>
                </ScrollArea>
              </aside>

              <main className="min-w-0 flex-1 px-4 py-4 pb-28 md:ml-36">
                <div className="mb-4 flex gap-2 overflow-x-auto pb-2 md:hidden">
                  {menuLoading ? (
                    <>
                      <CategoryPillSkeleton className="h-10 w-24 rounded-full" />
                      <CategoryPillSkeleton className="h-10 w-28 rounded-full" />
                      <CategoryPillSkeleton className="h-10 w-24 rounded-full" />
                    </>
                  ) : (
                    <>
                  <Button
                    type="button"
                    variant={categoryId === 'all' ? 'default' : 'outline'}
                    onClick={() => setCategoryId('all')}
                  >
                    All
                  </Button>
                      {displayMenu.menus.map((c) => {
                        const thumb = getCategoryDisplayImageUrl(c);
                        return (
                    <Button
                      key={c.id}
                      type="button"
                            variant={
                              categoryId === c.id ? 'default' : 'outline'
                            }
                      onClick={() => setCategoryId(c.id)}
                    >
                            {thumb ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={thumb}
                                alt=""
                                className="h-6 w-6 rounded-full object-cover"
                              />
                            ) : null}
                      {c.name}
                    </Button>
                        );
                      })}
                    </>
                  )}
                </div>

                {menuLoading ? (
                  <ProductCardSkeletonGrid
                    count={6}
                    variant="kiosk"
                    gridClassName={KIOSK_PRODUCT_GRID}
                  />
                ) : (
                  <>
                <KioskHorizontalRow
                  title={t('recommended')}
                  products={recommended}
                  uiLang={uiLang}
                  formatMoney={formatMoney}
                  qtyOnMenu={qtyOnMenu}
                  onTap={onProductTap}
                  onBumpQty={bumpProductQty}
                  setProductCardRef={setProductCardRef}
                  onCaptureFlyOrigin={captureFlyOrigin}
                />
                <KioskHorizontalRow
                  title={t('offersAndAddons')}
                  products={offeredPool}
                  uiLang={uiLang}
                  formatMoney={formatMoney}
                  qtyOnMenu={qtyOnMenu}
                  onTap={onProductTap}
                  onBumpQty={bumpProductQty}
                  setProductCardRef={setProductCardRef}
                  onCaptureFlyOrigin={captureFlyOrigin}
                />

                    {categoryId === 'all' ? (
                      progressiveCategories.map((category) => (
                        <section key={category.id} className="mb-6">
                          <h2 className=" mb-3 text-lg font-bold">
                            {resolveBilingualText(category.name, uiLang)}
                          </h2>
                          {category.loading ||
                          (!category.loaded && category.items.length === 0) ? (
                            <ProductCardSkeletonGrid
                              count={4}
                              variant="kiosk"
                              gridClassName={KIOSK_PRODUCT_GRID}
                            />
                          ) : category.items.length === 0 ? (
                            <p className="text-sm text-[#64748b]">
                              {t('noProductsInCategory')}
                            </p>
                          ) : (
                            <div className={KIOSK_PRODUCT_GRID}>
                              {category.items.map((p) =>
                                renderProductCard({
                                  ...p,
                                  categoryId: category.id,
                                })
                              )}
                            </div>
                          )}
                        </section>
                      ))
                    ) : (
                <section>
                  <h2 className="mb-3 text-lg font-bold">
                          {
                            displayMenu.menus.find((c) => c.id === categoryId)
                              ?.name
                          }
                  </h2>
                        {(() => {
                          const active = progressiveCategories.find(
                            (c) => c.id === categoryId
                          );
                          if (
                            active?.loading ||
                            (active &&
                              !active.loaded &&
                              active.items.length === 0)
                          ) {
                            return (
                              <ProductCardSkeletonGrid
                                count={4}
                                variant="kiosk"
                                gridClassName={KIOSK_PRODUCT_GRID}
                              />
                            );
                          }
                          if (displayedProducts.length === 0) {
                            return (
                    <p className="text-sm text-[#64748b]">
                      {t('noProductsInCategory')}
                    </p>
                            );
                          }
                          return (
                            <div className={KIOSK_PRODUCT_GRID}>
                              {displayedProducts.map((p) =>
                                renderProductCard(p)
                              )}
                            </div>
                          );
                        })()}
                </section>
                    )}
                  </>
                )}
              </main>
            </div>

            <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-primary bg-primary px-4 py-3 text-primary-foreground shadow-[0_-4px_20px_rgba(0,0,0,0.12)]">
              <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-bold tabular-nums">
                    {formatMoney(cartSubtotal)}
                  </p>
                  <p className="text-xs opacity-90">
                    {cartCount} {t('items')}
                  </p>
                  {cart.length > 0 ? (
                    <p
                      className="mt-1 line-clamp-2 text-[11px] leading-snug opacity-95"
                      title={cart
                        .map((l) => `${l.quantity}× ${kioskCartLineLabel(l)}`)
                        .join(' · ')}
                    >
                      {cartSummaryLines(cart, 4).join(' · ')}
                      {cart.length > 4 ? ` · +${cart.length - 4} more` : ''}
                    </p>
                  ) : null}
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  className="border-0 bg-white font-semibold text-primary hover:bg-[#fff7ed]"
                  disabled={cartCount === 0}
                  onClick={() => setStep('cart')}
                >
                  <ShoppingCart className="mr-2 h-4 w-4" />
                  {t('viewCart')}
                </Button>
              </div>
            </div>
          </>
        )}

        {qrCustomerReady && !dialogOpen && step === 'cart' && (
          <div className="mx-auto w-full max-w-lg flex-1 space-y-4 px-4 py-6">
            <div className="flex items-center justify-between">
              <h1 className="text-2xl font-bold">{t('yourCart')}</h1>
            </div>
            {cart.length === 0 ? (
              <>
              <div className="flex flex-col items-center justify-start gap-2">
                  <p className="text-[#64748b] w-full text-center">
                    {t('cartEmpty')}
                  </p>
              <Button
                type="button"
                variant="default"
                className="w-full bg-primary text-primary-foreground hover:bg-primary/90 p-2"
                onClick={() => setStep('menu')}
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                {t('backToMenu')}
              </Button>
              </div>
              </>
            ) : (
              <>
                <ul className="space-y-3">
                  {cart.map((line) => {
                    const displayImageUrl = resolveCartLineImageUrl(
                      line,
                      productImageById
                    );
                    return (
                    <li
                      key={line.lineId}
                      className="flex gap-3 rounded-xl border border-[#e2e8f0] bg-white p-3 shadow-sm"
                    >
                      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-[#f1f5f9]">
                          {displayImageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                              src={displayImageUrl}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                          <ProductLineDetails
                            productName={line.productName}
                            variationName={line.variationName}
                            modifiers={line.modifiers}
                            titleClassName="font-medium leading-snug"
                            sectionLabelClassName="text-[10px] font-semibold uppercase tracking-wide text-[#64748b]"
                            lineClassName="text-xs text-[#64748b]"
                          />
                          <p className="mt-1 text-xs text-[#64748b]">
                            {t('priceEach', {
                              price: formatMoney(lineUnitTotal(line)),
                            })}
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="h-8 w-8"
                            onClick={() => adjustLine(line.lineId, -1)}
                            aria-label={t('decreaseQuantity')}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </Button>
                          <span className="w-6 text-center text-sm">
                            {line.quantity}
                          </span>
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="h-8 w-8"
                            onClick={() => adjustLine(line.lineId, 1)}
                            aria-label={t('increaseQuantity')}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="ml-auto h-8 w-8 text-[#dc2626]"
                            onClick={() => removeLine(line.lineId)}
                            aria-label={t('removeItem')}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </li>
                    );
                  })}
                </ul>
                <Button
                  type="button"
                  variant="link"
                  className="text-[#dc2626]"
                  onClick={clearCart}
                >
                  {t('clearCart')}
                </Button>
                <div className="space-y-2 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-4 text-sm text-[#0f172a]">
                  <div className="flex justify-between">
                    <span>{t('subtotal')}</span>
                    <span className="font-medium tabular-nums">
                      {formatMoney(cartSubtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span>{t('total')}</span>
                    <span className="tabular-nums">
                      {formatMoney(cartSubtotal)}
                    </span>
                  </div>
                </div>
                {requiresMobileQrSignIn && fulfillment === 'dine_in' ? (
                  <div className="space-y-3 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#64748b]">
                      {t('customerDetails')}
                    </p>
                    <div className="space-y-1">
                      <Label htmlFor="kiosk-qr-customer-name">
                        {t('yourName')}
                      </Label>
                      <Input
                        id="kiosk-qr-customer-name"
                        value={customerName}
                        readOnly
                        className="border-[#e2e8f0] bg-white text-[#0f172a]"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="kiosk-qr-customer-email">
                        {t('emailLabel')}
                      </Label>
                      <Input
                        id="kiosk-qr-customer-email"
                        value={customerEmail}
                        readOnly
                        className="border-[#e2e8f0] bg-white text-[#0f172a]"
                      />
                    </div>
                  </div>
                ) : null}
                {fulfillment === 'take_away' ? (
                  <div className="space-y-3 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#64748b]">
                      {t('customerDetails')}
                    </p>
                    <div className="space-y-2">
                      <Label htmlFor="kiosk-customer-name">
                        {t('yourName')}
                      </Label>
                      <Input
                        id="kiosk-customer-name"
                        placeholder={t('yourName')}
                        value={customerName}
                        inputMode={onscreenKeyboardEnabled ? 'none' : 'text'}
                        onChange={(e) => setCustomerName(e.target.value)}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          openKeyboardField('name');
                        }}
                        onFocus={() => openKeyboardField('name')}
                        maxLength={120}
                        autoComplete="name"
                        readOnly={onscreenKeyboardEnabled}
                        className={cn(
                          'border-[#e2e8f0] bg-white text-[#0f172a]',
                          onscreenKeyboardEnabled && 'kiosk-name-field'
                        )}
                      />
                      {renderKioskKeyboard('name')}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="kiosk-customer-phone">
                        {t('phoneNumber')} ({t('optional')})
                      </Label>
                      <Input
                        id="kiosk-customer-phone"
                        type="tel"
                        placeholder={`${t('phoneNumber')} (${t('optional')})`}
                        value={customerPhone}
                        inputMode={onscreenKeyboardEnabled ? 'none' : 'tel'}
                        onChange={(e) => {
                          const value = e.target.value.replace(/\D/g, '');
                          setCustomerPhone(value);
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          openKeyboardField('phone');
                        }}
                        onFocus={() => openKeyboardField('phone')}
                        maxLength={40}
                        autoComplete="tel"
                        readOnly={onscreenKeyboardEnabled}
                        className={cn(
                          'border-[#e2e8f0] bg-white text-[#0f172a]',
                          onscreenKeyboardEnabled &&
                            keyboardField === 'phone' &&
                            'ring-2 ring-[#fdba74]'
                        )}
                      />
                      {renderKioskKeyboard('phone')}
                    </div>
                  </div>
                ) : null}
                <textarea
                  placeholder={t('cookingInstructionsPlaceholder')}
                  value={cookingNote}
                  readOnly={onscreenKeyboardEnabled}
                  inputMode={onscreenKeyboardEnabled ? 'none' : 'text'}
                  onChange={
                    onscreenKeyboardEnabled
                      ? undefined
                      : (e) => setCookingNote(e.target.value)
                  }
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    openKeyboardField('instructions');
                  }}
                  onFocus={() => openKeyboardField('instructions')}
                  rows={3}
                  className={cn(
                    'flex min-h-[88px] w-full rounded-md border border-[#e2e8f0] bg-white px-3 py-2 text-sm text-[#0f172a]',
                    'placeholder:text-[#94a3b8]',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ea580c] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f8fafc]',
                    onscreenKeyboardEnabled &&
                      keyboardField === 'instructions' &&
                      'ring-2 ring-[#fdba74]'
                  )}
                />
                {renderKioskKeyboard('instructions')}
                <Button
                  type="button"
                  className="w-full bg-primary py-6 text-base font-semibold text-primary-foreground hover:brightness-95"
                  onClick={() => {
                    if (fulfillment === 'take_away' && !customerName.trim()) {
                      toast.warn(t('customerNameRequired'));
                      return;
                    }
                    setPaymentMode('cash');
                    setPaymentPicked(false);
                    cardPayment.resetCardPayment();
                    setStep('checkout');
                  }}
                >
                  <CheckCircle className="mr-2 h-4 w-4" />
                  {t('checkout')}
                </Button>

                <Button
                type="button"
                className="w-full bg-black text-white"
                onClick={() => setStep('menu')}
              >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                {t('backToMenu')}
              </Button>
              </>
            )}
          </div>
        )}

        {qrCustomerReady && !dialogOpen && step === 'checkout' && (
          <div className="mx-auto w-full max-w-6xl flex-1 space-y-4 px-4 py-6">
            <h1 className="text-2xl font-bold">{t('checkout')}</h1>
            <p className="text-sm text-[#64748b]">
              {(() => {
                const tableName =
                  diningTables.find((x) => x.id === selectedTableId)?.name ??
                  selectedTableId;
                const tableLabel = tableName
                  ? /^(table|mesa)\b/i.test(tableName.trim())
                    ? tableName.trim()
                    : `${t('table')} ${tableName}`
                  : '';
                if (fulfillment === 'dine_in') {
                  if (requiresMobileQrSignIn) {
                    return `${t('dineIn')} · ${tableLabel} · ${
                      customerName || t('guest')
                    } · ${customerEmail || t('noEmail')}`;
                  }
                  return `${t('dineIn')} · ${tableLabel}`;
                }
                return `${t('takeAway')} · ${customerName || t('guest')} · ${
                  customerPhone || t('noPhone')
                }`;
              })()}
            </p>
            <div className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-4 text-sm text-[#0f172a]">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#64748b]">
                {t('orderSummary')}
              </p>
              <ul className="mb-3 max-h-48 space-y-2 overflow-y-auto text-sm">
                {cart.map((line) => {
                  return (
                  <li
                    key={line.lineId}
                      className="border-b border-[#e2e8f0]/80 py-2 last:border-0"
                    >
                      <div className="flex justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <ProductLineDetails
                            productName={line.productName}
                            variationName={line.variationName}
                            modifiers={line.modifiers}
                            titleClassName="font-medium"
                            sectionLabelClassName="text-[10px] font-semibold uppercase tracking-wide text-[#64748b]"
                            lineClassName="text-xs text-[#64748b]"
                          />
                        </div>
                    <span className="shrink-0 tabular-nums text-[#64748b]">
                          {formatMoney(lineTotal(line))}
                    </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#64748b]">
                        x{line.quantity}
                      </p>
                  </li>
                  );
                })}
              </ul>
              <div className="space-y-1 border-t border-[#e2e8f0] pt-2 text-sm">
                <div className="flex justify-between text-[#64748b]">
                  <span>{t('subtotal')}</span>
                  <span>{formatMoney(cartSubtotal)}</span>
                </div>
                {serviceChargeAmount > 0 ? (
                  <div className="flex justify-between text-[#64748b]">
                    <span>{t('serviceCharge')}</span>
                    <span>{formatMoney(serviceChargeAmount)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between font-semibold text-[#0f172a]">
                <span>{t('totalDue')}</span>
                  <span>{formatMoney(cartGrandTotal)}</span>
                </div>
              </div>
            </div>
            <div className="space-y-3">
              <div>
                <p className="kiosk-pay-question">{t('kioskPayQuestion')}</p>
                {fromTableQr ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg border px-3 py-3 text-left',
                        paymentMode !== 'bizum'
                          ? 'border-primary bg-[#f8fafc]'
                          : 'border-[#e2e8f0] bg-white'
                      )}
                      onClick={() => handleSelectPaymentMode('cash')}
                    >
                      <Banknote className="h-5 w-5 shrink-0 text-primary" />
                      <div>
                        <p className="text-sm font-semibold">
                          {t('cashAtCounter')}
                        </p>
                        <p className="text-xs text-[#64748b]">
                          {t('tableQrCashOnlyHint')}
                        </p>
                      </div>
                    </button>
                    {bizumReady ? (
                      <button
                        type="button"
                        className={cn(
                          'kiosk-pay-choice is-bizum w-full',
                          paymentMode === 'bizum' && 'is-selected'
                        )}
                        onClick={() => handleSelectPaymentMode('bizum')}
                      >
                        <span className="kiosk-pay-title">{t('kioskPayBizum')}</span>
                        <span className="kiosk-pay-hint">{t('kioskPayBizumHint')}</span>
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <p className="kiosk-pay-count">
                      {cartCount === 1
                        ? t('kioskItemOne')
                        : t('kioskItemCount', { n: cartCount })}
                    </p>
                    <div
                      className={cn(
                        'kiosk-pay-choices',
                        bizumReady && 'has-bizum'
                      )}
                    >
                      <button
                        type="button"
                        className={cn(
                          'kiosk-pay-choice is-cash',
                          paymentPicked && paymentMode === 'cash' && 'is-selected'
                        )}
                        aria-pressed={paymentPicked && paymentMode === 'cash'}
                        onClick={() => handleSelectPaymentMode('cash')}
                      >
                        <span className="kiosk-pay-pill">{t('kioskPayEasiest')}</span>
                        <span className="kiosk-pay-emoji" aria-hidden="true">
                          💵
                        </span>
                        <span className="kiosk-pay-title">{t('kioskPayCash')}</span>
                        <span className="kiosk-pay-hint">{t('kioskPayCashHint')}</span>
                      </button>
                      <button
                        type="button"
                        className={cn(
                          'kiosk-pay-choice is-card',
                          paymentPicked && paymentMode === 'card' && 'is-selected'
                        )}
                        aria-pressed={paymentPicked && paymentMode === 'card'}
                        onClick={() => handleSelectPaymentMode('card')}
                      >
                        <span className="kiosk-pay-emoji" aria-hidden="true">
                          💳
                        </span>
                        <span className="kiosk-pay-title">{t('kioskPayCard')}</span>
                        <span className="kiosk-pay-hint">{t('kioskPayCardHint')}</span>
                      </button>
                      {bizumReady ? (
                        <button
                          type="button"
                          className={cn(
                            'kiosk-pay-choice is-bizum',
                            paymentPicked && paymentMode === 'bizum' && 'is-selected'
                          )}
                          aria-pressed={paymentPicked && paymentMode === 'bizum'}
                          onClick={() => handleSelectPaymentMode('bizum')}
                        >
                          <span className="kiosk-pay-emoji" aria-hidden="true">
                            📱
                          </span>
                          <span className="kiosk-pay-title">{t('kioskPayBizum')}</span>
                          <span className="kiosk-pay-hint">{t('kioskPayBizumHint')}</span>
                        </button>
                      ) : null}
                    </div>
                    {paymentPicked ? (
                      <p className="kiosk-pay-next">
                        {paymentMode === 'bizum'
                          ? t('kioskPayBizumNext')
                          : paymentMode === 'card'
                          ? cardPayment.isCardPaymentComplete
                            ? t('paymentCompleteConfirmBelow')
                            : t('kioskPayCardNext')
                          : t('kioskPayCashNext')}
                      </p>
                    ) : null}
                  </>
                )}
              </div>

              <Button
                type="button"
                className="w-full bg-primary py-6 text-base font-semibold text-primary-foreground hover:brightness-95"
                disabled={
                  placing ||
                  cart.length === 0 ||
                  (!fromTableQr && !paymentPicked) ||
                  cardPayment.cardPaymentStatus === 'processing'
                }
                onClick={() => {
                  if (
                    !fromTableQr &&
                    paymentMode === 'card' &&
                    !cardPayment.isCardPaymentComplete
                  ) {
                    void cardPayment.handleCardPayClick();
                    return;
                  }
                  confirmCheckoutOrder();
                }}
              >
                {placing ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {t('placingOrder')}
                  </>
                ) : !fromTableQr && !paymentPicked ? (
                  t('kioskChoosePayFirst')
                ) : (
                  <>
                    <CheckCircle className="mr-2 h-4 w-4" />
                    {t('kioskPlaceOrder')}
                  </>
                )}
              </Button>

              <Button
                type="button"
                variant="outline"
                className="w-full border-[#e2e8f0] bg-white text-[#0f172a] hover:bg-[#f8fafc]"
                onClick={() => {
                  cardPayment.resetCardPayment();
                  setPaymentMode('cash');
                  setPaymentPicked(false);
                  setStep('cart');
                }}
              >
                {t('back')}
              </Button>
            </div>

            {!fromTableQr ? (
              <CardPaymentDialogs
                amount={cartGrandTotal}
                cardPaymentStatus={cardPayment.cardPaymentStatus}
                cardTransactionId={cardPayment.cardTransactionId}
                cardProcessingOpen={cardPayment.cardProcessingOpen}
                cardPaymentOutcomeOpen={cardPayment.cardPaymentOutcomeOpen}
                setCardPaymentOutcomeOpen={
                  cardPayment.setCardPaymentOutcomeOpen
                }
                setCardProcessingOpen={cardPayment.setCardProcessingOpen}
                  // onBypass={cardPayment.handleCardPaymentBypass}
                onCancel={cardPayment.handleCardPaymentCancel}
                formatMoney={formatMoney}
              />
            ) : null}
          </div>
        )}

        {qrCustomerReady && !dialogOpen && step === 'done' && (
          <div className="mx-auto flex max-w-lg flex-1 flex-col items-center justify-center gap-6 px-6 py-16 text-center">
            <div className="rounded-full bg-[#fff7ed] p-6 text-primary">
              <ShoppingBag className="h-12 w-12" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">{t('thankYou')}</h1>
              <p className="mt-2 text-[#64748b]">
                {t('orderSentToKitchen')}
                {lastOrderId ? (
                  <>
                    {' '}
                    {t('referenceLabel')}{' '}
                    <span className="font-mono text-xs">{lastOrderId}</span>
                    {lastTicketNumber != null ? (
                      <>
                        {' '}
                        · {t('ticketLabel')}{' '}
                        <span className="font-mono text-xs">
                          #{lastTicketNumber}
                        </span>
                      </>
                    ) : null}
                  </>
                ) : null}
              </p>
            </div>
            <Button
              type="button"
              className="bg-primary px-8 text-primary-foreground hover:brightness-95"
              onClick={startOver}
            >
              {t('newOrder')}
            </Button>
          </div>
        )}

        </KioskTableHubGate>

        <Dialog
          open={fulfillmentChangeOpen}
          onOpenChange={(open) => {
            // Nested floor-picker dialog: ignore dismiss while it is open so
            // selecting a table does not wipe the change-method draft.
            if (!open && changeFloorPickerOpen) return;
            setFulfillmentChangeOpen(open);
            if (!open) {
              setChangeDraftFulfillment(null);
              setChangeDraftTableId('');
              setChangeDraftTableName('');
              setChangeFloorPickerOpen(false);
            }
          }}
        >
          <DialogContent className="border-[#e2e8f0] bg-[#f8fafc] text-[#0f172a] shadow-xl sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-primary">
                {t('whereEatingToday')}
              </DialogTitle>
            </DialogHeader>

            <div
              className={cn(
                'grid gap-3',
                fulfillmentSettings.dineInEnabled ? 'grid-cols-2' : 'grid-cols-1'
              )}
            >
              {fulfillmentSettings.dineInEnabled ? (
              <button
                type="button"
                onClick={() => setChangeDraftFulfillment('dine_in')}
                className={cn(
                  'flex flex-col items-center gap-2 rounded-xl border-2 p-5 transition',
                  changeDraftFulfillment === 'dine_in'
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-[#e2e8f0] bg-white hover:bg-[#f8fafc]'
                )}
              >
                <UtensilsCrossed className="h-8 w-8" />
                <span className="text-sm font-semibold">{t('dineIn')}</span>
              </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setChangeDraftFulfillment('take_away');
                  setChangeDraftTableId('');
                  setChangeDraftTableName('');
                }}
                className={cn(
                  'flex flex-col items-center gap-2 rounded-xl border-2 p-5 transition',
                  changeDraftFulfillment === 'take_away'
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-[#e2e8f0] bg-white hover:bg-[#f8fafc]'
                )}
              >
                <ShoppingBag className="h-8 w-8" />
                <span className="text-sm font-semibold">{t('takeAway')}</span>
              </button>
            </div>

            {changeDraftFulfillment === 'dine_in' ? (
              <div className="space-y-2">
                <Label>{t('table')}</Label>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full justify-start border-[#e2e8f0] bg-white text-[#0f172a] hover:bg-[#f8fafc]"
                  onClick={() => setChangeFloorPickerOpen(true)}
                >
                  {changeDraftTableName ||
                    diningTables.find((x) => x.id === changeDraftTableId)
                      ?.name ||
                    t('selectTable')}
                </Button>
              </div>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="border-[#e2e8f0] bg-white text-[#0f172a] hover:bg-[#f1f5f9]"
                onClick={() => setFulfillmentChangeOpen(false)}
              >
                {t('cancel')}
              </Button>
              <Button
                type="button"
                className="bg-primary text-primary-foreground hover:brightness-95"
                onClick={() => {
                  if (!changeDraftFulfillment) {
                    toast.warn(t('tapOptionToBrowse'));
                    return;
                  }
                  if (
                    changeDraftFulfillment === 'dine_in' &&
                    !changeDraftTableId
                  ) {
                    toast.warn(t('chooseTableFirst'));
                    return;
                  }
                  setFulfillment(changeDraftFulfillment);
                  setSelectedTableId(
                    changeDraftFulfillment === 'dine_in'
                      ? changeDraftTableId
                      : ''
                  );
                  setFulfillmentChangeOpen(false);
                }}
              >
                {t('continue')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <TableFloorPickerDialog
          open={changeFloorPickerOpen}
          onOpenChange={setChangeFloorPickerOpen}
          source="customer"
          branchId={branchId}
          branchUrlId={branchUrlId ?? null}
          restaurantSlug={slug}
          selectedTableId={changeDraftTableId || null}
          title={t('selectTable')}
          confirmLabel={t('continue')}
          onConfirm={(table) => {
            setChangeDraftTableId(table.id);
            setChangeDraftTableName(table.name);
            setChangeDraftFulfillment('dine_in');
            // Apply immediately so nested-dialog dismiss cannot wipe the draft.
            setSelectedTableId(table.id);
            setFulfillment('dine_in');
            setChangeFloorPickerOpen(false);
            setFulfillmentChangeOpen(false);
          }}
        />

        <TableFloorPickerDialog
          open={pendingFulfillment === 'dine_in'}
          onOpenChange={(open) => {
            if (!open) setPendingFulfillment(null);
          }}
          source="customer"
          branchId={branchId}
          branchUrlId={branchUrlId ?? null}
          restaurantSlug={slug}
          selectedTableId={selectedTableId || null}
          title={t('selectTable')}
          confirmLabel={t('continue')}
          onConfirm={(table) => {
            setSelectedTableId(table.id);
            setFulfillment('dine_in');
            setStep('menu');
            setPendingFulfillment(null);
          }}
        />

        <MenuOfferChoiceDialog
          open={menuOfferOpen}
          onOpenChange={(open) => {
            setMenuOfferOpen(open);
            if (!open) {
              setMenuOfferProduct(null);
              setMenuOfferBundles([]);
            }
          }}
          product={menuOfferProduct}
          bundleProducts={menuOfferBundles}
          themePrimaryColor={displayMenu?.themePrimaryColor ?? null}
          onChooseSingle={() => {
            const p = menuOfferProduct;
            setMenuOfferOpen(false);
            setMenuOfferProduct(null);
            setMenuOfferBundles([]);
            if (p) proceedWithProduct(p);
          }}
          onChooseBundle={(bundle) => {
            setMenuOfferOpen(false);
            setMenuOfferProduct(null);
            setMenuOfferBundles([]);
            const full = resolveCatalogProduct(bundle);
            if (full) proceedWithProduct(full);
          }}
        />

      </div>
    </div>
  );
}
