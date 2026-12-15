'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { WebAppRestaurantTitle } from '@/components/customer-app/web-app-restaurant-title';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useRestaurantRegional } from '@/hooks/use-restaurant-regional';
import { restaurantStorefrontPath } from '@/lib/customer-storefront-paths';
import { customerOrderStatusI18nKey } from '@/lib/delivery/customer-status';

type TrackingResult = {
  id: string;
  shortOrderId?: string;
  ticketNumber: number | null;
  status: string;
  statusCode?: string;
  total: number;
  promisedAt?: string | null;
  promisedSlot?: string | null;
  createdAt: string;
  updatedAt: string;
  payment: { amount: number; status: string; method: string; createdAt: string } | null;
  items: Array<{ id: string; name: string; quantity: number; price: number }>;
};

export function OrderTrackingPage({
  initialOrderId = '',
  restaurantSlug = '',
}: {
  initialOrderId?: string;
  restaurantSlug?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { formatMoney } = useRestaurantRegional(
    restaurantSlug.trim() || undefined
  );
  const [orderId, setOrderId] = useState(initialOrderId);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrackingResult | null>(null);

  const track = async () => {
    const id = orderId.trim();
    if (!id) {
      setError(t('enterTrackingIdError'));
      setResult(null);
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch(`/api/customer/order-tracking?orderId=${encodeURIComponent(id)}`);
      const body = (await res.json().catch(() => ({}))) as {
        data?: TrackingResult;
        error?: string;
      };
      if (!res.ok || !body.data) {
        setError(body.error || t('orderNotFound'));
        return;
      }
      setResult(body.data);
    } catch {
      setError(t('couldNotFetchOrderStatus'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-2xl space-y-4">
        <WebAppRestaurantTitle size="compact" />
        <Card>
          <CardHeader>
            <CardTitle>{t('trackYourOrderTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Input
                placeholder={t('enterTrackingIdPlaceholder')}
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
              />
              <Button type="button" onClick={() => void track()} disabled={loading}>
                <Search className="mr-2 h-4 w-4" />
                {loading ? t('trackingInProgress') : t('track')}
              </Button>
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push(restaurantStorefrontPath(restaurantSlug))}
              disabled={!restaurantSlug.trim()}
            >
              {t('backToHome')}
            </Button>
          </CardContent>
        </Card>

        {result ? (
          <Card>
            <CardHeader>
              <CardTitle>
                {t('ticketTrackingTitle', {
                  ticket: result.ticketNumber ?? '—',
                  id: result.shortOrderId ?? result.id,
                })}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p>
                <strong>{t('orderStatusColon')}</strong>{' '}
                {(() => {
                  const key = customerOrderStatusI18nKey(
                    result.statusCode ?? result.status
                  );
                  return key ? t(key) : result.status;
                })()}
              </p>
              {result.promisedAt || result.promisedSlot ? (
                <p>
                  <strong>{t('promisedTime')}:</strong>{' '}
                  {result.promisedSlot ||
                    (result.promisedAt
                      ? new Date(result.promisedAt).toLocaleString()
                      : '')}
                </p>
              ) : null}
              <p>
                <strong>{t('paymentStatusColon')}</strong>{' '}
                {result.payment?.status ?? t('na')}
              </p>
              <p>
                <strong>{t('paymentMethodColon')}</strong>{' '}
                {result.payment?.method ?? t('na')}
              </p>
              <p>
                <strong>{t('totalColon')}</strong> {formatMoney(result.total)}
              </p>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
