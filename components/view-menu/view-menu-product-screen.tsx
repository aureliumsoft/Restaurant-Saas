'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ProductCardSkeleton } from '@/components/menu/product-card-skeleton';
import { Skeleton } from '@/components/ui/skeleton';
import { resolveBilingualText } from '@/lib/menu/bilingual-text';
import { formatCurrency } from '@/lib/format-money';
import { useUiLanguage } from '@/hooks/use-ui-language';
import {
  normalizeRestaurantCountryCode,
  normalizeRestaurantCurrencyCode,
} from '@/lib/restaurant-regional';
import type { UiLanguage } from '@/lib/i18n/resources';
import {
  fetchViewMenuProduct,
  peekViewMenuProduct,
  prefetchViewMenuProduct,
  type ViewMenuProductPayload,
} from '@/lib/menu/view-menu-client-cache';
import type { ViewMenuRecommendedItem } from '@/lib/menu/view-menu';

/** Horizontal recommendation strip that still allows vertical page scroll. */
const VIEW_MENU_H_SCROLL =
  'mt-3 min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain pb-1 [touch-action:pan-x_pan-y] [-webkit-overflow-scrolling:touch] [-ms-overflow-style:none] [scrollbar-width:none] [container-type:inline-size] [&::-webkit-scrollbar]:hidden';

function displayPrice(item: Pick<ViewMenuRecommendedItem, 'price' | 'salePrice'>) {
  const sale = item.salePrice;
  if (sale != null && sale > 0 && sale < item.price) return sale;
  return item.price;
}

function RecommendedItemCard({
  item,
  href,
  money,
  lang,
  onWarmDetail,
}: {
  item: ViewMenuRecommendedItem;
  href: string;
  money: (amount: number) => string;
  lang: UiLanguage;
  onWarmDetail?: () => void;
}) {
  const sale =
    item.salePrice != null && item.salePrice > 0 && item.salePrice < item.price;
  return (
    <Link
      href={href}
      className="w-[calc((100cqw-1.5rem)/2.5)] shrink-0"
      onPointerEnter={onWarmDetail}
      onFocus={onWarmDetail}
      onTouchStart={onWarmDetail}
    >
      <article className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-[#ececf0]">
        {item.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.imageUrl}
            alt=""
            className="aspect-[4/3] w-full object-cover"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="aspect-[4/3] w-full bg-[#f4f4f6]" />
        )}
        <div className="space-y-1 p-2.5">
          <p className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug text-[#1f1f2e]">
            {resolveBilingualText(item.name, lang)}
          </p>
          <p className="text-sm font-bold text-primary">{money(displayPrice(item))}</p>
          {sale ? (
            <p className="text-[11px] text-[#94a3b8] line-through">
              {money(item.price)}
            </p>
          ) : null}
        </div>
      </article>
    </Link>
  );
}

function ViewMenuProductSkeleton() {
  return (
    <main
      className="mx-auto min-h-screen max-w-md bg-[#f4f4f6] pb-10 text-[#1f1f2e]"
      aria-busy="true"
    >
      <div className="sticky top-0 z-10 flex items-center gap-2 bg-white/95 px-3 py-3 backdrop-blur">
        <Skeleton className="h-8 w-20 rounded-full" />
      </div>
      <Skeleton className="aspect-[4/3] w-full rounded-none" />
      <div className="space-y-5 px-4 pt-4">
        <div className="space-y-2">
          <Skeleton className="h-3 w-24 rounded" />
          <Skeleton className="h-8 w-3/4 rounded" />
          <Skeleton className="h-6 w-28 rounded" />
          <Skeleton className="mt-2 h-3 w-full rounded" />
          <Skeleton className="h-3 w-5/6 rounded" />
        </div>
        <div className="space-y-3">
          <Skeleton className="h-4 w-20 rounded" />
          <div className="space-y-2 rounded-2xl bg-white p-3 ring-1 ring-[#ececf0]">
            <Skeleton className="h-4 w-full rounded" />
            <Skeleton className="h-4 w-2/3 rounded" />
          </div>
        </div>
        <div className="space-y-3">
          <Skeleton className="h-4 w-32 rounded" />
          <div className="min-w-0 overflow-x-auto [container-type:inline-size]">
            <div className="flex w-max gap-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <div
                  key={`rec-skel-${index}`}
                  className="w-[calc((100cqw-1.5rem)/2.5)] shrink-0"
                >
                  <ProductCardSkeleton
                    variant="online"
                    className="rounded-2xl border-0 ring-1 ring-[#ececf0]"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

export function ViewMenuProductScreen({
  slug,
  branchUrlId,
  itemUrlId,
}: {
  slug: string;
  branchUrlId: string;
  itemUrlId: string;
}) {
  const { t } = useTranslation();
  const lang = useUiLanguage();
  const [product, setProduct] = useState<ViewMenuProductPayload | null>(() =>
    peekViewMenuProduct(slug, branchUrlId, itemUrlId)
  );
  const [error, setError] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const cached = peekViewMenuProduct(slug, branchUrlId, itemUrlId);
    if (cached) {
      setProduct(cached);
      setError(false);
    }

    void fetchViewMenuProduct(slug, branchUrlId, itemUrlId)
      .then((data) => {
        if (cancelled) return;
        if (!data) {
          if (!cached) setError(true);
          return;
        }
        setProduct(data);
        setError(false);
      })
      .catch(() => {
        if (!cancelled && !cached) setError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [slug, branchUrlId, itemUrlId]);

  if (!hydrated && !product) {
    return <ViewMenuProductSkeleton />;
  }

  if (error && !product) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md items-center justify-center px-5 text-center text-sm text-[#475569]">
        {t('public.viewMenu.productMissing')}
      </main>
    );
  }

  if (!product) {
    return <ViewMenuProductSkeleton />;
  }

  const money = (amount: number) =>
    formatCurrency(amount, {
      currencyCode: normalizeRestaurantCurrencyCode(product.currencyCode),
      countryCode: normalizeRestaurantCountryCode(product.countryCode),
    });
  const sale =
    product.salePrice != null &&
    product.salePrice > 0 &&
    product.salePrice < product.price
      ? product.salePrice
      : null;

  const recommendationGroups = product.optionGroups.filter(
    (group) => group.items.length > 0
  );
  const menuHref = `/view-menu/${encodeURIComponent(slug)}/${encodeURIComponent(branchUrlId)}`;

  return (
    <main className="mx-auto min-h-screen max-w-md bg-[#f4f4f6] pb-10 text-[#1f1f2e]">
      <div className="sticky top-0 z-10 flex items-center gap-2 bg-white/95 px-3 py-3 backdrop-blur">
        <Link
          href={menuHref}
          className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-sm font-medium text-primary"
        >
          <ChevronLeft className="h-4 w-4" />
          {t('public.viewMenu.back')}
        </Link>
      </div>
      {product.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={product.imageUrl}
          alt=""
          className="aspect-[4/3] w-full object-cover"
        />
      ) : (
        <div className="aspect-[4/3] w-full bg-[#e8eaef]" />
      )}
      <div className="space-y-5 px-4 pt-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-primary">
            {resolveBilingualText(product.categoryName, lang)}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {resolveBilingualText(product.name, lang)}
          </h1>
          <p className="mt-2 text-lg font-semibold">
            {sale != null ? (
              <>
                <span className="text-primary">{money(sale)}</span>
                <span className="ml-2 text-sm font-normal text-[#94a3b8] line-through">
                  {money(product.price)}
                </span>
              </>
            ) : (
              money(product.price)
            )}
          </p>
          {product.description ? (
            <p className="mt-3 text-sm leading-relaxed text-[#64748b]">
              {resolveBilingualText(product.description, lang)}
            </p>
          ) : null}
        </div>

        {product.variations.length > 0 ? (
          <section>
            <h2 className="text-sm font-semibold">{t('public.viewMenu.sizes')}</h2>
            <ul className="mt-2 divide-y divide-[#ececf0] rounded-2xl bg-white ring-1 ring-[#ececf0]">
              {product.variations.map((variation) => (
                <li
                  key={variation.id}
                  className="flex items-center justify-between px-3 py-2.5 text-sm"
                >
                  <span>
                    {resolveBilingualText(variation.title || variation.name, lang)}
                  </span>
                  <span className="font-medium">
                    {money(variation.price > 0 ? variation.price : product.price)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {recommendationGroups.map((group) => (
          <section key={group.name}>
            <h2 className="text-sm font-semibold">
              {resolveBilingualText(group.name, lang)}
              {group.required ? (
                <span className="ml-2 text-xs font-normal text-[#64748b]">
                  {t('public.viewMenu.required')}
                </span>
              ) : null}
            </h2>
            <div className={VIEW_MENU_H_SCROLL}>
              <div className="flex w-max gap-3">
                {group.items.map((item) => (
                  <RecommendedItemCard
                    key={item.id}
                    item={item}
                    href={`/view-menu/${encodeURIComponent(slug)}/${encodeURIComponent(branchUrlId)}/${encodeURIComponent(item.urlId)}`}
                    money={money}
                    lang={lang}
                    onWarmDetail={() =>
                      prefetchViewMenuProduct(slug, branchUrlId, item.urlId)
                    }
                  />
                ))}
              </div>
            </div>
          </section>
        ))}

        {product.preferences.map((group) => (
          <section key={group.name}>
            <h2 className="text-sm font-semibold">
              {resolveBilingualText(group.name, lang)}
            </h2>
            <ul className="mt-2 space-y-1 text-sm text-[#64748b]">
              {group.options.map((option) => (
                <li key={option}>{resolveBilingualText(option, lang)}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
