'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { toast } from 'react-toastify';
import {
  ArrowUpRight,
  Ban,
  CreditCard,
  Loader2,
  RefreshCw,
  Undo2,
} from 'lucide-react';
import Link from 'next/link';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { PlanCapOverLimitBanner } from '@/components/premium/plan-cap-over-limit-banner';
import { useUiLanguage } from '@/hooks/use-ui-language';
import { toPricingModuleIds } from '@/lib/entitlements/pricing-module-ids';
import { resolveBilingualText } from '@/lib/menu/bilingual-text';
import { PRICING_MODULE_ROWS } from '@/lib/pricing-comparison';
import { cn } from '@/lib/utils';

type BillingDto = {
  plan: string | null;
  planName: string | null;
  priceLabel: string | null;
  status: string | null;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  autoRenew: boolean;
  paypalSubscriptionId: string | null;
  paypalStatus: string | null;
  customSelectedModules: string[];
  billingInterval: 'monthly' | 'yearly' | null;
  cancelRequestedAt: string | null;
  refundRequestedAt: string | null;
  refundedAt: string | null;
  refundAmount: number | null;
  refundCurrency: string | null;
  canCancel: boolean;
  canRefund: boolean;
  refundPreviewAmount: number | null;
  refundPreviewCurrency: string | null;
  refundPreviewMonths: number | null;
  refundExpectedBy: string | null;
  refundAccessEndsAt: string | null;
  recentPayments: Array<{
    id: string;
    amount: number;
    currency: string;
    paidAt: string;
    periodEnd: string | null;
  }>;
};

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '—';
  }
}

function formatStatus(status: string | null | undefined, noneLabel: string): string {
  if (!status) return noneLabel;
  return status.replace(/_/g, ' ');
}

function AutoRenewToggle({
  value,
  disabled,
  onChange,
  onLabel,
  offLabel,
  ariaLabel,
}: {
  value: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  onLabel: string;
  offLabel: string;
  ariaLabel: string;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <span
        className={cn(
          'min-w-[2rem] text-right text-xs font-semibold tabular-nums',
          value ? 'text-primary' : 'text-muted-foreground'
        )}
      >
        {value ? onLabel : offLabel}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => onChange(!value)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
          value ? 'bg-primary' : 'bg-muted'
        )}
      >
        <span
          className={cn(
            'pointer-events-none block h-5 w-5 rounded-full bg-background shadow transition-transform',
            value ? 'translate-x-5' : 'translate-x-0'
          )}
        />
      </button>
    </div>
  );
}

export function RestaurantBillingCard() {
  const { t } = useTranslation();
  const uiLang = useUiLanguage();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingAutoRenew, setSavingAutoRenew] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [billing, setBilling] = useState<BillingDto | null>(null);

  const loadBilling = useCallback(async (refresh = false) => {
    const res = await axios.get<{ data: BillingDto }>(
      `/api/restaurant/billing${refresh ? '?refresh=1' : ''}`
    );
    setBilling(res.data?.data ?? null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await loadBilling();
      } catch {
        if (!cancelled) {
          toast.error(t('settings.cards.billing.loadFailed'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadBilling, t]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await loadBilling(true);
      toast.success(t('settings.cards.billing.refreshed'));
    } catch {
      toast.error(t('settings.cards.billing.refreshFailed'));
    } finally {
      setRefreshing(false);
    }
  }

  async function handleAutoRenewChange(next: boolean) {
    if (!billing) return;
    const previous = billing.autoRenew;
    setBilling({ ...billing, autoRenew: next });
    setSavingAutoRenew(true);
    try {
      const res = await axios.patch<{
        data: { autoRenew: boolean; message?: string | null };
      }>('/api/restaurant/billing/auto-renew', { autoRenew: next });
      setBilling((prev) =>
        prev ? { ...prev, autoRenew: res.data.data.autoRenew } : prev
      );
      if (res.data.data.message) {
        toast.info(res.data.data.message);
      } else {
        toast.success(
          next
            ? t('settings.cards.billing.autoRenewEnabled')
            : t('settings.cards.billing.autoRenewDisabled')
        );
      }
      await loadBilling();
    } catch {
      setBilling((prev) =>
        prev ? { ...prev, autoRenew: previous } : prev
      );
      toast.error(t('settings.cards.billing.autoRenewUpdateFailed'));
    } finally {
      setSavingAutoRenew(false);
    }
  }

  async function confirmCancel() {
    if (!billing?.canCancel) return;
    setCancelDialogOpen(false);
    setCanceling(true);
    try {
      const res = await axios.post<{
        data: {
          accessEndsAt?: string;
          message?: string | null;
        };
      }>('/api/restaurant/billing/cancel');
      await loadBilling();
      if (res.data.data.message) {
        toast.success(res.data.data.message);
      } else {
        toast.success(
          t('settings.cards.billing.cancelSuccess', {
            date: formatDate(res.data.data.accessEndsAt ?? null),
            defaultValue: 'Subscription canceled. Access until {{date}}.',
          })
        );
      }
    } catch (err) {
      const msg =
        axios.isAxiosError(err) &&
        typeof err.response?.data?.error === 'string'
          ? err.response.data.error
          : t('settings.cards.billing.cancelFailed', {
              defaultValue: 'Could not cancel subscription.',
            });
      toast.error(msg);
    } finally {
      setCanceling(false);
    }
  }

  async function confirmRefund() {
    if (!billing?.canRefund) return;
    setRefundDialogOpen(false);
    setRefunding(true);
    try {
      const res = await axios.post<{
        data: {
          message?: string | null;
          expectedRefundBy?: string | null;
        };
      }>('/api/restaurant/billing/refund');
      await loadBilling();
      toast.success(
        res.data.data.message ??
          t('settings.cards.billing.refundSuccess', {
            date: formatDate(res.data.data.expectedRefundBy ?? null),
            defaultValue:
              'Refund request submitted. Expected by {{date}}.',
          })
      );
    } catch (err) {
      const msg =
        axios.isAxiosError(err) &&
        typeof err.response?.data?.error === 'string'
          ? err.response.data.error
          : t('settings.cards.billing.refundFailed', {
              defaultValue: 'Could not process refund.',
            });
      toast.error(msg);
    } finally {
      setRefunding(false);
    }
  }

  const refundAmountLabel =
    billing?.refundPreviewAmount != null
      ? `${billing.refundPreviewCurrency ?? 'EUR'} ${Number(
          billing.refundPreviewAmount
        ).toFixed(2)}`
      : billing?.refundAmount != null
        ? `${billing.refundCurrency ?? 'EUR'} ${Number(
            billing.refundAmount
          ).toFixed(2)}`
        : '';

  const refundExpectedByLabel = formatDate(
    billing?.refundExpectedBy ?? null
  );

  const hasPayPal = Boolean(billing?.paypalSubscriptionId);
  const hasPlan = Boolean(billing?.plan);
  const isPaidOrManaged =
    hasPlan && billing?.plan !== 'FREE';
  const customModuleLabels = useMemo(() => {
    if (billing?.plan !== 'CUSTOM') return [];
    const ids = toPricingModuleIds(billing.customSelectedModules ?? []);
    return ids.map((id) => {
      const row = PRICING_MODULE_ROWS.find((r) => r.id === id);
      return row?.label ?? id;
    });
  }, [billing?.plan, billing?.customSelectedModules]);

  if (loading) {
    return (
      <Card>
        <CardContent className="flex justify-center py-10">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </CardContent>
      </Card>
    );
  }

  const statusLabel = formatStatus(
    billing?.status,
    t('settings.cards.billing.statusNone')
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CreditCard className="h-5 w-5" aria-hidden />
          {t('settings.cards.billing.title')}
        </CardTitle>
        <CardDescription>
          {t('settings.cards.billing.description')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <PlanCapOverLimitBanner showAll />
        {!hasPayPal && !isPaidOrManaged ? (
          <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-muted-foreground">
            {t('settings.cards.billing.noActiveSubscription')}{' '}
            <Link href="/pricing" className="font-medium text-primary underline">
              {t('settings.cards.billing.choosePlan')}
            </Link>{' '}
            {t('settings.cards.billing.subscribeSuffix')}
          </div>
        ) : null}

        {!hasPayPal && isPaidOrManaged ? (
          <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-muted-foreground">
            {t('settings.cards.billing.managedSubscriptionHint')}
          </div>
        ) : null}

        {hasPlan ? (
          <dl className="grid gap-2">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">
                {t('settings.cards.billing.planLabel')}
              </dt>
              <dd className="text-right font-medium">
                {billing?.planName
                  ? resolveBilingualText(billing.planName, uiLang)
                  : (billing?.plan ?? '—')}
                {billing?.priceLabel
                  ? ` · ${resolveBilingualText(billing.priceLabel, uiLang)}`
                  : ''}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">
                {t('settings.cards.billing.statusLabel')}
              </dt>
              <dd className="font-medium">{statusLabel}</dd>
            </div>
            {billing?.trialEndsAt ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">
                  {t('settings.cards.billing.trialEndsLabel')}
                </dt>
                <dd>{formatDate(billing.trialEndsAt)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">
                {t('settings.cards.billing.periodEndsLabel')}
              </dt>
              <dd>{formatDate(billing?.currentPeriodEnd ?? null)}</dd>
            </div>
            {billing?.billingInterval ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">
                  {t('settings.cards.billing.intervalLabel', {
                    defaultValue: 'Billing interval',
                  })}
                </dt>
                <dd className="font-medium">
                  {billing.billingInterval === 'yearly'
                    ? t('settings.cards.billing.intervalYearly', {
                        defaultValue: 'Yearly',
                      })
                    : t('settings.cards.billing.intervalMonthly', {
                        defaultValue: 'Monthly',
                      })}
                </dd>
              </div>
            ) : null}
            {billing?.cancelRequestedAt ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">
                  {t('settings.cards.billing.cancelRequestedLabel', {
                    defaultValue: 'Cancel requested',
                  })}
                </dt>
                <dd>{formatDate(billing.cancelRequestedAt)}</dd>
              </div>
            ) : null}
            {billing?.refundRequestedAt && !billing?.refundedAt ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">
                  {t('settings.cards.billing.refundRequestedLabel', {
                    defaultValue: 'Refund requested',
                  })}
                </dt>
                <dd className="text-right font-medium">
                  {refundAmountLabel || '—'}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {formatDate(billing.refundRequestedAt)}
                  </span>
                </dd>
              </div>
            ) : null}
            {(billing?.refundRequestedAt || billing?.canRefund) &&
            billing?.refundExpectedBy ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">
                  {t('settings.cards.billing.refundExpectedByLabel', {
                    defaultValue: 'Refund expected by',
                  })}
                </dt>
                <dd className="font-medium">{refundExpectedByLabel}</dd>
              </div>
            ) : null}
            {billing?.refundedAt && billing.refundAmount != null ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">
                  {t('settings.cards.billing.refundedLabel', {
                    defaultValue: 'Refunded',
                  })}
                </dt>
                <dd className="text-right font-medium">
                  {billing.refundCurrency ?? 'EUR'}{' '}
                  {Number(billing.refundAmount).toFixed(2)}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {formatDate(billing.refundedAt)}
                  </span>
                </dd>
              </div>
            ) : null}
            {hasPayPal && billing?.paypalStatus ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">
                  {t('settings.cards.billing.paypalStatusLabel')}
                </dt>
                <dd className="font-medium">{billing.paypalStatus}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        {customModuleLabels.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">
              {t('settings.cards.billing.selectedModulesLabel')}
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {customModuleLabels.map((label) => (
                <li
                  key={label}
                  className="rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs"
                >
                  {label}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {hasPayPal && !billing?.cancelRequestedAt ? (
          <div className="flex items-center justify-between gap-4 rounded-md border border-border bg-muted/30 px-3 py-3">
            <div className="min-w-0">
              <p className="font-medium">
                {t('settings.cards.billing.autoRenewLabel')}
              </p>
              <p className="text-xs text-muted-foreground">
                {billing?.autoRenew
                  ? t('settings.cards.billing.autoRenewOnHint')
                  : t('settings.cards.billing.autoRenewOffHint')}
              </p>
            </div>
            <AutoRenewToggle
              value={billing?.autoRenew ?? true}
              disabled={savingAutoRenew || canceling || refunding}
              onChange={handleAutoRenewChange}
              onLabel={t('settings.cards.billing.toggleOnLabel')}
              offLabel={t('settings.cards.billing.toggleOffLabel')}
              ariaLabel={t('settings.cards.billing.toggleAriaLabel')}
            />
          </div>
        ) : null}

        {billing?.cancelRequestedAt ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
            {t('settings.cards.billing.cancelPendingHint', {
              date: formatDate(billing.currentPeriodEnd),
              defaultValue:
                'Cancellation scheduled. You can use the system until {{date}}. No further charges.',
            })}
          </p>
        ) : null}

        {billing?.refundRequestedAt && !billing?.refundedAt ? (
          <p className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
            {t('settings.cards.billing.refundPendingHint', {
              date: refundExpectedByLabel,
              defaultValue:
                'Refund request received. Processing is expected by {{date}} (within 15 days after this month cycle ends).',
            })}
          </p>
        ) : null}

        {billing?.recentPayments?.length ? (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">
              {t('settings.cards.billing.recentPaymentsLabel')}
            </p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {billing.recentPayments.map((p) => (
                <li key={p.id} className="flex justify-between gap-2">
                  <span>
                    {formatDate(p.paidAt)}
                    {p.periodEnd
                      ? ` · ${t('settings.cards.billing.untilDate', {
                          date: formatDate(p.periodEnd),
                        })}`
                      : ''}
                  </span>
                  <span>
                    {p.currency} {Number(p.amount).toFixed(2)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Button type="button" className="rounded-xl" asChild>
          <Link href="/pricing">
            <ArrowUpRight className="mr-2 h-4 w-4" aria-hidden />
            {isPaidOrManaged
              ? t('settings.cards.billing.changePlanButton')
              : t('settings.cards.billing.upgradeButton')}
          </Link>
        </Button>
        {billing?.canCancel ? (
          <Button
            type="button"
            variant="destructive"
            className="rounded-xl"
            onClick={() => setCancelDialogOpen(true)}
            disabled={canceling || refunding || savingAutoRenew}
          >
            {canceling ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Ban className="mr-2 h-4 w-4" aria-hidden />
            )}
            {t('settings.cards.billing.cancelButton', {
              defaultValue: 'Cancel subscription',
            })}
          </Button>
        ) : null}
        {billing?.canRefund ? (
          <Button
            type="button"
            variant="outline"
            className="rounded-xl"
            onClick={() => setRefundDialogOpen(true)}
            disabled={refunding || canceling || savingAutoRenew}
          >
            {refunding ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Undo2 className="mr-2 h-4 w-4" aria-hidden />
            )}
            {t('settings.cards.billing.refundButton', {
              defaultValue: 'Request refund',
            })}
            {billing.refundPreviewAmount != null
              ? ` (${refundAmountLabel})`
              : ''}
          </Button>
        ) : null}
        {hasPayPal ? (
          <Button
            type="button"
            variant="outline"
            className="rounded-xl"
            onClick={handleRefresh}
            disabled={
              refreshing || savingAutoRenew || canceling || refunding
            }
          >
            <RefreshCw
              className={`mr-2 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
            />
            {t('settings.cards.billing.refreshButton')}
          </Button>
        ) : null}
      </CardFooter>

      <AlertDialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.cards.billing.cancelDialogTitle', {
                defaultValue: 'Cancel subscription?',
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.cards.billing.cancelConfirm', {
                defaultValue:
                  'Cancel your subscription? You keep access until the end of this month. No further charges. Monthly plans are not refundable.',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={canceling}>
              {t('settings.cards.billing.dialogCancel', {
                defaultValue: 'Cancel',
              })}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={canceling}
              onClick={(e) => {
                e.preventDefault();
                void confirmCancel();
              }}
            >
              {t('settings.cards.billing.dialogOk', {
                defaultValue: 'OK',
              })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={refundDialogOpen} onOpenChange={setRefundDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.cards.billing.refundDialogTitle', {
                defaultValue: 'Request refund?',
              })}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  {t('settings.cards.billing.refundConfirm', {
                    amount: refundAmountLabel,
                    months: billing?.refundPreviewMonths ?? 0,
                    defaultValue:
                      'Request a refund of {{amount}} for {{months}} unused month(s)? Access still ends at the end of this month.',
                  })}
                </p>
                <p>
                  {t('settings.cards.billing.refundExpectedConfirm', {
                    date: refundExpectedByLabel,
                    defaultValue:
                      'Refund expected by {{date}} (within 15 days after the current month cycle ends). Foodluk admin will be notified by email.',
                  })}
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" asChild>
              <Link href="/#contact">
                {t('settings.cards.billing.contactSupportButton', {
                  defaultValue: 'Contact support',
                })}
              </Link>
            </Button>
            <AlertDialogCancel type="button" disabled={refunding}>
              {t('settings.cards.billing.dialogCancel', {
                defaultValue: 'Cancel',
              })}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              disabled={refunding}
              onClick={(e) => {
                e.preventDefault();
                void confirmRefund();
              }}
            >
              {t('settings.cards.billing.dialogOk', {
                defaultValue: 'OK',
              })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
