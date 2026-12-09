'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { resolveBilingualText } from '@/lib/menu/bilingual-text';
import { formatCurrency } from '@/lib/format-money';
import { useUiLanguage } from '@/hooks/use-ui-language';
import {
  normalizeRestaurantCountryCode,
  normalizeRestaurantCurrencyCode,
} from '@/lib/restaurant-regional';
import type { ViewMenuProduct } from '@/lib/menu/view-menu';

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
  const [product, setProduct] = useState<
    | (ViewMenuProduct & {
        restaurantName: string;
        branchName: string;
        currencyCode: string;
        countryCode: string;
      })
    | null
  >(null);
  const [error, setError] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      slug,
      branchId: branchUrlId,
      itemId: itemUrlId,
    });
    void fetch(`/api/public/view-menu?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('product');
        const body = (await res.json()) as { data?: typeof product };
        if (!cancelled) setProduct(body.data ?? null);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, branchUrlId, itemUrlId]);

  if (!hydrated) {
    return (
      <main
        className="mx-auto flex min-h-screen max-w-md items-center justify-center text-sm text-zinc-500"
        aria-busy="true"
      />
    );
  }

  if (error) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md items-center justify-center px-5 text-center text-sm text-zinc-500">
        {t('public.viewMenu.productMissing')}
      </main>
    );
  }

  if (!product) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md items-center justify-center text-sm text-zinc-500">
        {t('public.viewMenu.loading')}
      </main>
    );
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

  return (
    <main className="mx-auto min-h-screen max-w-md bg-zinc-50 pb-10 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-50">
      <div className="sticky top-0 z-10 flex items-center gap-2 bg-white/95 px-3 py-3 backdrop-blur dark:bg-zinc-950/95">
        <Link
          href={`/view-menu/${encodeURIComponent(slug)}/${encodeURIComponent(branchUrlId)}`}
          className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-sm font-medium"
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
        <div className="aspect-[4/3] w-full bg-zinc-200 dark:bg-zinc-800" />
      )}
      <div className="space-y-5 px-4 pt-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-orange-600">
            {resolveBilingualText(product.categoryName, lang)}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            {resolveBilingualText(product.name, lang)}
          </h1>
          <p className="mt-2 text-lg font-semibold">
            {sale != null ? (
              <>
                <span className="text-orange-600">{money(sale)}</span>
                <span className="ml-2 text-sm font-normal text-zinc-400 line-through">
                  {money(product.price)}
                </span>
              </>
            ) : (
              money(product.price)
            )}
          </p>
          {product.description ? (
            <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
              {resolveBilingualText(product.description, lang)}
            </p>
          ) : null}
        </div>

        {product.variations.length > 0 ? (
          <section>
            <h2 className="text-sm font-semibold">{t('public.viewMenu.sizes')}</h2>
            <ul className="mt-2 divide-y divide-zinc-200 rounded-2xl bg-white ring-1 ring-zinc-200 dark:divide-zinc-800 dark:bg-zinc-900 dark:ring-zinc-800">
              {product.variations.map((variation) => (
                <li key={variation.id} className="flex items-center justify-between px-3 py-2.5 text-sm">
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

        {product.optionGroups.map((group) => (
          <section key={group.name}>
            <h2 className="text-sm font-semibold">
              {resolveBilingualText(group.name, lang)}
              {group.required ? (
                <span className="ml-2 text-xs font-normal text-zinc-500">
                  {t('public.viewMenu.required')}
                </span>
              ) : null}
            </h2>
            {group.options.length > 0 ? (
              <ul className="mt-2 space-y-1 text-sm text-zinc-600 dark:text-zinc-300">
                {group.options.map((option) => (
                  <li key={option}>{resolveBilingualText(option, lang)}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}

        {product.preferences.map((group) => (
          <section key={group.name}>
            <h2 className="text-sm font-semibold">
              {resolveBilingualText(group.name, lang)}
            </h2>
            <ul className="mt-2 space-y-1 text-sm text-zinc-600 dark:text-zinc-300">
              {group.options.map((option) => (
                <li key={option}>{resolveBilingualText(option, lang)}</li>
              ))}
            </ul>
          </section>
        ))}

        <p className="rounded-2xl bg-orange-50 px-3 py-2 text-xs text-orange-800 dark:bg-orange-500/10 dark:text-orange-200">
          {t('public.viewMenu.noOrder')}
        </p>
      </div>
    </main>
  );
}
