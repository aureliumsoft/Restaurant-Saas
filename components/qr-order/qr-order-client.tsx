'use client';

import { Suspense, useEffect, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';

import {
  CustomerAccountProvider,
  useCustomerAccount,
} from '@/components/customer-app/customer-account-context';
import { QrOrderApp } from '@/components/qr-order/qr-order-app';

function QrOrderSlugSync({
  slug,
  themePrimaryColor,
  children,
}: {
  slug: string;
  themePrimaryColor: string | null;
  children: ReactNode;
}) {
  const { setRestaurantContext } = useCustomerAccount();

  useEffect(() => {
    setRestaurantContext({
      restaurantSlug: slug,
      themePrimaryColor,
    });
  }, [slug, themePrimaryColor, setRestaurantContext]);

  return <>{children}</>;
}

function QrOrderAuthErrorToast() {
  const searchParams = useSearchParams();
  const { t } = useTranslation();

  useEffect(() => {
    const err = searchParams.get('customerAuthError')?.trim();
    if (!err) return;
    toast.error(t('customerAuthGoogleError'));
  }, [searchParams, t]);

  return null;
}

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

export function QrOrderClient(props: Props) {
  return (
    <CustomerAccountProvider
      initialSlug={props.slug}
      initialThemePrimaryColor={props.themePrimaryColor}
    >
      <QrOrderSlugSync
        slug={props.slug}
        themePrimaryColor={props.themePrimaryColor}
      >
        <Suspense fallback={null}>
          <QrOrderAuthErrorToast />
        </Suspense>
        <QrOrderApp {...props} />
      </QrOrderSlugSync>
    </CustomerAccountProvider>
  );
}
