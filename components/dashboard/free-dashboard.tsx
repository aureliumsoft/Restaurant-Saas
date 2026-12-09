'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { FolderTree, Loader2, Package, QrCode, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { cn } from '@/lib/utils';

type Days = 7 | 15 | 30;

type FreeDashboardDto = {
  productCount: number;
  categoryCount: number;
  visitorTotal: number;
  days: Days;
  visitorSeries: Array<{ date: string; count: number }>;
};

function formatDayLabel(isoDay: string): string {
  try {
    const d = new Date(`${isoDay}T12:00:00.000Z`);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return isoDay;
  }
}

export function FreeDashboard() {
  const { t } = useTranslation();
  const [days, setDays] = useState<Days>(7);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<FreeDashboardDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (range: Days) => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get<{ data: FreeDashboardDto }>(
        `/api/restaurant/free-dashboard?days=${range}`
      );
      setData(res.data.data ?? null);
    } catch {
      setError(
        t('dashboard.free.loadError', {
          defaultValue: 'Could not load dashboard.',
        })
      );
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load(days);
  }, [days, load]);

  const chartData = useMemo(
    () =>
      (data?.visitorSeries ?? []).map((row) => ({
        ...row,
        label: formatDayLabel(row.date),
      })),
    [data?.visitorSeries]
  );

  const rangeButtons: Days[] = [7, 15, 30];

  return (
    <div className="w-full space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {t('dashboard.free.title', { defaultValue: 'Dashboard' })}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t('dashboard.free.subtitle', {
            defaultValue:
              'Catalog totals and menu QR visitors for your Free plan.',
          })}
        </p>
      </div>

      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {t('dashboard.free.products', { defaultValue: 'Products' })}
            </CardTitle>
            <Package className="h-4 w-4 text-muted-foreground" aria-hidden />
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold tabular-nums">
              {loading ? '—' : (data?.productCount ?? 0)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {t('dashboard.free.categories', { defaultValue: 'Categories' })}
            </CardTitle>
            <FolderTree className="h-4 w-4 text-muted-foreground" aria-hidden />
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold tabular-nums">
              {loading ? '—' : (data?.categoryCount ?? 0)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {t('dashboard.free.visitors', {
                defaultValue: 'Menu QR visitors',
              })}
            </CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" aria-hidden />
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold tabular-nums">
              {loading ? '—' : (data?.visitorTotal ?? 0)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('dashboard.free.visitorsHint', {
                defaultValue: 'Unique visitors (one count per visitor per day)',
              })}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <QrCode className="h-4 w-4" aria-hidden />
              {t('dashboard.free.trendTitle', {
                defaultValue: 'Visitor trend',
              })}
            </CardTitle>
            <CardDescription>
              {t('dashboard.free.trendSubtitle', {
                defaultValue: 'Menu QR / view-menu visits by day',
              })}
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1">
            {rangeButtons.map((d) => (
              <Button
                key={d}
                type="button"
                size="sm"
                variant={days === d ? 'default' : 'outline'}
                className={cn('rounded-lg')}
                onClick={() => setDays(d)}
                disabled={loading}
              >
                {t('dashboard.free.days', {
                  count: d,
                  defaultValue: '{{count}} days',
                })}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {loading && !data ? (
            <div className="flex h-[260px] items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%" debounce={50}>
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="freeVisitorFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11 }}
                    interval="preserveStartEnd"
                    minTickGap={24}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11 }}
                    width={36}
                  />
                  <Tooltip
                    formatter={(value: number | string) => [
                      Number(value),
                      t('dashboard.free.visitors', {
                        defaultValue: 'Visitors',
                      }),
                    ]}
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.date
                        ? formatDayLabel(String(payload[0].payload.date))
                        : ''
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="hsl(var(--primary))"
                    fill="url(#freeVisitorFill)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
