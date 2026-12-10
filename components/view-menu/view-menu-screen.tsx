'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  CategoryPillSkeleton,
  ProductCardSkeleton,
} from '@/components/menu/product-card-skeleton';
import { Skeleton } from '@/components/ui/skeleton';
import { useProgressiveCustomerMenu } from '@/hooks/use-progressive-customer-menu';
import { resolveBilingualText } from '@/lib/menu/bilingual-text';
import { formatCurrency } from '@/lib/format-money';
import { useUiLanguage } from '@/hooks/use-ui-language';
import {
  normalizeRestaurantCountryCode,
  normalizeRestaurantCurrencyCode,
} from '@/lib/restaurant-regional';
import { cn } from '@/lib/utils';
import type { UiLanguage } from '@/lib/i18n/resources';
import { prefetchViewMenuProduct } from '@/lib/menu/view-menu-client-cache';
import type { ViewMenuItem } from '@/lib/menu/view-menu';

const ALL_CATEGORY_ID = 'all';

/** Horizontal product strip that still allows vertical page scroll (not touch-pan-x). */
const VIEW_MENU_H_SCROLL =
  'min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain pb-1 [touch-action:pan-x_pan-y] [-webkit-overflow-scrolling:touch] [-ms-overflow-style:none] [scrollbar-width:none] [container-type:inline-size] [&::-webkit-scrollbar]:hidden';

function displayPrice(item: ViewMenuItem) {
  const sale = item.salePrice;
  if (sale != null && sale > 0 && sale < item.price) return sale;
  return item.price;
}

function ViewMenuProductCard({
  item,
  href,
  money,
  lang,
  onWarmDetail,
}: {
  item: ViewMenuItem;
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
          <p className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug">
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

function ViewMenuCardStripSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className={VIEW_MENU_H_SCROLL}>
      <div className="flex w-max gap-3">
        {Array.from({ length: count }).map((_, index) => (
          <div
            key={`view-menu-skel-${index}`}
            className="w-[calc((100cqw-1.5rem)/2.5)] shrink-0"
          >
            <ProductCardSkeleton variant="online" className="rounded-2xl border-0 ring-1 ring-[#ececf0]" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ViewMenuScreen({
  slug,
  branchUrlId,
}: {
  slug: string;
  branchUrlId: string;
}) {
  const { t } = useTranslation();
  const lang = useUiLanguage();
  const [hydrated, setHydrated] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState(ALL_CATEGORY_ID);
  const [scrollActiveCategoryId, setScrollActiveCategoryId] = useState(ALL_CATEGORY_ID);
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const categoryStripRef = useRef<HTMLDivElement>(null);
  const ignoreSpyUntilRef = useRef(0);
  const visitPingedRef = useRef(false);
  const [categoryStripScroll, setCategoryStripScroll] = useState({
    back: false,
    forward: false,
  });

  useEffect(() => {
    setHydrated(true);
  }, []);

  const menuQuery = useMemo(() => {
    if (!hydrated || !slug || !branchUrlId) return null;
    return new URLSearchParams({ slug, branchId: branchUrlId }).toString();
  }, [hydrated, slug, branchUrlId]);

  const categoriesUrl = menuQuery
    ? `/api/public/view-menu/categories?${menuQuery}`
    : null;
  const browseUrl = menuQuery
    ? `/api/public/view-menu/browse?${menuQuery}`
    : null;

  const categoryItemsUrl = useCallback(
    (categoryId: string, page: number, limit: number) => {
      if (!slug || !branchUrlId) return null;
      const params = new URLSearchParams({
        slug,
        branchId: branchUrlId,
        page: String(page),
        limit: String(limit),
      });
      return `/api/public/view-menu/categories/${encodeURIComponent(categoryId)}?${params.toString()}`;
    },
    [slug, branchUrlId]
  );

  const {
    restaurantMeta,
    categories: progressiveCategories,
    categoriesLoading,
    error: menuError,
  } = useProgressiveCustomerMenu<ViewMenuItem>({
    categoriesUrl,
    browseUrl,
    categoryItemsUrl,
    enabled: Boolean(categoriesUrl || browseUrl),
    batchSize: 200,
    categoryConcurrency: 4,
    retainKey: hydrated ? `view-menu:${slug}:${branchUrlId}` : null,
  });

  const warmProductDetail = useCallback(
    (itemUrlId: string) => {
      prefetchViewMenuProduct(slug, branchUrlId, itemUrlId);
    },
    [slug, branchUrlId]
  );

  useEffect(() => {
    if (!restaurantMeta || visitPingedRef.current) return;
    visitPingedRef.current = true;
    void import('@/lib/menu-qr-visitor-client').then(({ pingMenuQrVisit }) => {
      pingMenuQrVisit({ slug, branchUrlId });
    });
  }, [restaurantMeta, slug, branchUrlId]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  const currencyCode =
    typeof restaurantMeta?.currencyCode === 'string'
      ? restaurantMeta.currencyCode
      : undefined;
  const countryCode =
    typeof restaurantMeta?.countryCode === 'string'
      ? restaurantMeta.countryCode
      : undefined;
  const restaurantName =
    typeof restaurantMeta?.restaurantName === 'string'
      ? restaurantMeta.restaurantName
      : '';
  const branchName =
    typeof restaurantMeta?.branchName === 'string'
      ? restaurantMeta.branchName
      : '';

  const money = useCallback(
    (amount: number) =>
      formatCurrency(amount, {
        currencyCode: normalizeRestaurantCurrencyCode(currencyCode),
        countryCode: normalizeRestaurantCountryCode(countryCode),
      }),
    [countryCode, currencyCode]
  );

  const categoryStripItems = useMemo(
    () => [
      { id: ALL_CATEGORY_ID, name: t('allCategories'), imageUrl: null as string | null },
      ...progressiveCategories.map((category) => ({
        id: category.id,
        name: resolveBilingualText(category.name, lang),
        imageUrl: category.imageUrl ?? null,
      })),
    ],
    [progressiveCategories, lang, t]
  );

  const displayedCategories = useMemo(() => {
    const query = search.trim().toLowerCase();
    const source =
      selectedCategory === ALL_CATEGORY_ID
        ? progressiveCategories
        : progressiveCategories.filter((category) => category.id === selectedCategory);

    return source
      .map((category) => {
        const items = query
          ? category.items.filter((item) => {
              const name = resolveBilingualText(item.name, lang).toLowerCase();
              const description = item.description
                ? resolveBilingualText(item.description, lang).toLowerCase()
                : '';
              return name.includes(query) || description.includes(query);
            })
          : category.items;
        return { ...category, items };
      })
      .filter((category) => {
        if (category.loading || (!category.loaded && category.items.length === 0)) {
          return !query;
        }
        return category.items.length > 0;
      });
  }, [progressiveCategories, lang, search, selectedCategory]);

  const isAllCategoryMode = selectedCategory === ALL_CATEGORY_ID && !search.trim();
  const activeCategoryPillId = isAllCategoryMode
    ? scrollActiveCategoryId
    : selectedCategory;
  const menuShellLoading = categoriesLoading && progressiveCategories.length === 0;
  const hasAnyItems = progressiveCategories.some((category) => category.items.length > 0);
  const stillBootstrapping =
    !menuShellLoading &&
    progressiveCategories.length > 0 &&
    !hasAnyItems &&
    progressiveCategories.some((category) => category.loading || !category.loaded);

  const syncCategoryStripScroll = useCallback(() => {
    const el = categoryStripRef.current;
    setCategoryStripScroll((prev) => {
      if (!el) {
        if (!prev.back && !prev.forward) return prev;
        return { back: false, forward: false };
      }
      const max = Math.max(0, el.scrollWidth - el.clientWidth);
      const back = el.scrollLeft > 4;
      const forward = max > 4 && el.scrollLeft < max - 4;
      if (prev.back === back && prev.forward === forward) return prev;
      return { back, forward };
    });
  }, []);

  useLayoutEffect(() => {
    syncCategoryStripScroll();
  }, [categoryStripItems, syncCategoryStripScroll]);

  const scrollCategoryStrip = useCallback((direction: 'back' | 'forward') => {
    const el = categoryStripRef.current;
    if (!el) return;
    const amount = Math.min(Math.max(el.clientWidth * 0.65, 140), 280);
    el.scrollBy({
      left: direction === 'forward' ? amount : -amount,
      behavior: 'smooth',
    });
  }, []);

  const scrollCategoryPillIntoView = useCallback((id: string) => {
    const pill = categoryStripRef.current?.querySelector<HTMLElement>(
      `[data-category-pill="${id}"]`
    );
    pill?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, []);

  const onCategoryClick = useCallback(
    (id: string) => {
      if (id === ALL_CATEGORY_ID) {
        setSelectedCategory(ALL_CATEGORY_ID);
        setScrollActiveCategoryId(ALL_CATEGORY_ID);
        scrollCategoryPillIntoView(ALL_CATEGORY_ID);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (selectedCategory === ALL_CATEGORY_ID && !search.trim()) {
        setScrollActiveCategoryId(id);
        ignoreSpyUntilRef.current = Date.now() + 700;
        document
          .querySelector<HTMLElement>(`[data-category-section="${id}"]`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        scrollCategoryPillIntoView(id);
        return;
      }
      setSelectedCategory(id);
      setScrollActiveCategoryId(id);
      scrollCategoryPillIntoView(id);
    },
    [scrollCategoryPillIntoView, search, selectedCategory]
  );

  useEffect(() => {
    if (!isAllCategoryMode) return;
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>('[data-category-section]')
    );
    if (sections.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < ignoreSpyUntilRef.current) return;
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        const id = (visible?.target as HTMLElement | undefined)?.dataset.categorySection;
        if (!id) return;
        setScrollActiveCategoryId((prev) => {
          if (prev === id) return prev;
          scrollCategoryPillIntoView(id);
          return id;
        });
      },
      { rootMargin: '-30% 0px -55% 0px', threshold: [0.2, 0.5] }
    );
    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, [displayedCategories, isAllCategoryMode, scrollCategoryPillIntoView]);

  if (!hydrated) {
    return (
      <main
        className="mx-auto flex min-h-screen max-w-md items-center justify-center"
        aria-busy="true"
      />
    );
  }

  if (menuError) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md items-center justify-center px-5 text-center text-sm text-[#475569]">
        {t('public.viewMenu.loadFailed')}
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f4f4f6] text-[#1f1f2e]">
      <div className="sticky top-0 z-30 border-b border-[#ececf0] bg-white">
        <div className="mx-auto w-full max-w-md px-4 pb-2 pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">
            {t('public.viewMenu.viewOnly')}
          </p>
          {menuShellLoading ? (
            <div className="mt-1 space-y-2">
              <Skeleton className="h-6 w-48 rounded" />
              <Skeleton className="h-3 w-28 rounded" />
            </div>
          ) : (
            <>
              <h1 className="truncate text-xl font-bold text-primary">
                {resolveBilingualText(restaurantName, lang)}
              </h1>
              <p className="truncate text-xs text-[#8e8e9a]">
                {resolveBilingualText(branchName, lang)}
              </p>
            </>
          )}
        </div>
        <div className="mx-auto flex h-14 w-full max-w-md items-center gap-2 px-3">
          <button
            type="button"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#d8dce6] bg-white text-primary transition hover:bg-[#fafafa] disabled:opacity-35"
            disabled={!categoryStripScroll.back || menuShellLoading}
            aria-label={t('scrollCategoriesBack')}
            onClick={() => scrollCategoryStrip('back')}
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2} />
          </button>
          <div
            ref={categoryStripRef}
            onScroll={syncCategoryStripScroll}
            className="min-w-0 flex-1 touch-pan-x overflow-x-auto overflow-y-hidden overscroll-x-contain scroll-smooth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <div className="flex w-max items-center gap-2 py-1">
              {menuShellLoading ? (
                <>
                  <CategoryPillSkeleton />
                  <CategoryPillSkeleton />
                  <CategoryPillSkeleton />
                  <CategoryPillSkeleton />
                </>
              ) : (
                categoryStripItems.map((category) => {
                  const isActive = activeCategoryPillId === category.id;
                  return (
                    <button
                      key={category.id}
                      type="button"
                      data-category-pill={category.id}
                      onClick={() => onCategoryClick(category.id)}
                      className={cn(
                        'inline-flex h-10 max-w-[11.5rem] shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-3.5 text-left text-sm font-semibold transition',
                        isActive
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'bg-[#f4f4f6] text-primary hover:bg-[#ebe8f2]/80'
                      )}
                    >
                      {category.imageUrl ? (
                        <span
                          className={cn(
                            'relative h-8 w-8 shrink-0 overflow-hidden rounded-full ring-1',
                            isActive
                              ? 'bg-white/15 ring-primary-foreground/25'
                              : 'bg-white ring-white'
                          )}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={category.imageUrl}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        </span>
                      ) : (
                        <span
                          className={cn(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ring-1',
                            isActive
                              ? 'bg-white/20 text-primary-foreground ring-primary-foreground/25'
                              : 'bg-white text-primary/50 ring-white'
                          )}
                        >
                          {category.id === ALL_CATEGORY_ID
                            ? '★'
                            : category.name.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <span className="min-w-0 truncate leading-none">{category.name}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
          <button
            type="button"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#d8dce6] bg-white text-primary transition hover:bg-[#fafafa] disabled:opacity-35"
            disabled={!categoryStripScroll.forward || menuShellLoading}
            aria-label={t('scrollCategoriesForward')}
            onClick={() => scrollCategoryStrip('forward')}
          >
            <ChevronRight className="h-4 w-4" strokeWidth={2} />
          </button>
          <button
            type="button"
            className={cn(
              'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition',
              searchOpen
                ? 'border border-primary bg-white text-primary'
                : 'bg-primary text-primary-foreground hover:brightness-95'
            )}
            aria-label={t('searchProducts')}
            aria-pressed={searchOpen}
            disabled={menuShellLoading}
            onClick={() => setSearchOpen((open) => !open)}
          >
            <Search className="h-4 w-4" strokeWidth={2.25} />
          </button>
        </div>
        {searchOpen ? (
          <div className="mx-auto flex w-full max-w-md items-center gap-2 px-3 pb-3">
            <Input
              ref={searchInputRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchProducts')}
              className="min-w-0 flex-1"
            />
            <Button
              type="button"
              variant="outline"
              className="shrink-0"
              aria-label={t('clear')}
              onClick={() => {
                setSearch('');
                setSearchOpen(false);
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : null}
      </div>

      <div className="mx-auto w-full max-w-md px-4 py-5" aria-busy={menuShellLoading || stillBootstrapping}>
        {menuShellLoading || stillBootstrapping ? (
          <div className="space-y-8">
            {Array.from({ length: 2 }).map((_, index) => (
              <section key={`boot-skel-${index}`} className="space-y-3">
                <Skeleton className="h-6 w-36 rounded" />
                <ViewMenuCardStripSkeleton count={3} />
              </section>
            ))}
          </div>
        ) : progressiveCategories.length === 0 ? (
          <p className="text-sm text-[#8e8e9a]">{t('public.viewMenu.empty')}</p>
        ) : displayedCategories.length === 0 ? (
          <p className="text-sm text-[#8e8e9a]">{t('noProductsFoundInCategory')}</p>
        ) : (
          displayedCategories.map((category) => {
            const showSkeleton =
              category.loading || (!category.loaded && category.items.length === 0);
            return (
              <section
                key={category.id}
                data-category-section={category.id}
                className="mb-8 scroll-mt-36"
              >
                <h2 className="mb-3 text-lg font-bold text-primary">
                  {resolveBilingualText(category.name, lang)}
                </h2>
                {showSkeleton ? (
                  <ViewMenuCardStripSkeleton count={3} />
                ) : category.items.length === 0 ? null : (
                  <div className={VIEW_MENU_H_SCROLL}>
                    <div className="flex w-max gap-3">
                      {category.items.map((item) => (
                        <ViewMenuProductCard
                          key={item.id}
                          item={item}
                          href={`/view-menu/${encodeURIComponent(slug)}/${encodeURIComponent(branchUrlId)}/${encodeURIComponent(item.urlId)}`}
                          money={money}
                          lang={lang}
                          onWarmDetail={() => warmProductDetail(item.urlId)}
                        />
                      ))}
                      {category.loading ? (
                        <div className="w-[calc((100cqw-1.5rem)/2.5)] shrink-0">
                          <ProductCardSkeleton
                            variant="online"
                            className="rounded-2xl border-0 ring-1 ring-[#ececf0]"
                          />
                        </div>
                      ) : null}
                    </div>
                  </div>
                )}
              </section>
            );
          })
        )}
        {!menuShellLoading &&
        !stillBootstrapping &&
        progressiveCategories.some((category) => category.loading) ? (
          <div className="sr-only" aria-live="polite">
            {t('public.viewMenu.loading')}
          </div>
        ) : null}
      </div>
    </main>
  );
}
