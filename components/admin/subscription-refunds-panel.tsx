'use client';

import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { format } from 'date-fns';
import { Check, Loader2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';

import { adminCardClass } from '@/components/admin/admin-surface';
import {
  AdminTable,
  AdminTableBody,
  AdminTableCell,
  AdminTableEmpty,
  AdminTableHead,
  AdminTableHeader,
  AdminTableLead,
  AdminTableMuted,
  AdminTableRow,
  AdminTableWrapper,
} from '@/components/admin/admin-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { cn } from '@/lib/utils';

type RefundRow = {
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string | null;
  ownerEmail: string | null;
  ownerName: string | null;
  plan: string;
  billingInterval: string | null;
  status: string;
  cancelRequestedAt: string | null;
  refundRequestedAt: string | null;
  refundAmount: number | null;
  refundCurrency: string | null;
  accessEndsAt: string | null;
  expectedRefundBy: string;
};

export function SubscriptionRefundsPanel() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<RefundRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get<{ data: RefundRow[] }>(
        '/api/admin/subscriptions/refunds'
      );
      setRows(res.data.data ?? []);
    } catch {
      setError(
        t('admin.subscriptions.refunds.loadError', {
          defaultValue: 'Could not load refund requests.',
        })
      );
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(row: RefundRow, action: 'done' | 'cancel') {
    setBusyId(row.restaurantId);
    try {
      const res = await axios.post<{ data: { message?: string } }>(
        `/api/admin/subscriptions/${row.restaurantId}/refund`,
        { action }
      );
      toast.success(
        res.data.data.message ??
          (action === 'done'
            ? t('admin.subscriptions.refunds.doneSuccess', {
                defaultValue: 'Refund marked done.',
              })
            : t('admin.subscriptions.refunds.cancelSuccess', {
                defaultValue: 'Refund request canceled.',
              }))
      );
      await load();
    } catch (e: unknown) {
      const msg =
        axios.isAxiosError(e) && typeof e.response?.data?.error === 'string'
          ? e.response.data.error
          : t('admin.subscriptions.refunds.actionFailed', {
              defaultValue: 'Could not update refund request.',
            });
      toast.error(msg);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card
      id="refunds"
      className={cn(adminCardClass, 'min-w-0 max-w-full scroll-mt-8')}
    >
      <CardHeader>
        <CardTitle>
          {t('admin.subscriptions.refunds.title', {
            defaultValue: 'Refunds',
          })}
        </CardTitle>
        <CardDescription>
          {t('admin.subscriptions.refunds.description', {
            defaultValue:
              'Restaurants that requested a yearly refund after cancel. Mark Done when paid, or Cancel to let them request again.',
          })}
        </CardDescription>
      </CardHeader>
      <CardContent className="min-w-0 p-0">
        <AdminTableWrapper>
          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : error ? (
            <p className="px-4 py-6 text-sm text-destructive">{error}</p>
          ) : rows.length === 0 ? (
            <AdminTableEmpty>
              {t('admin.subscriptions.refunds.empty', {
                defaultValue: 'No pending refund requests.',
              })}
            </AdminTableEmpty>
          ) : (
            <AdminTable minWidth={960}>
              <AdminTableHeader>
                <AdminTableRow>
                  <AdminTableHead>
                    {t('admin.subscriptions.refunds.colRestaurant', {
                      defaultValue: 'Restaurant',
                    })}
                  </AdminTableHead>
                  <AdminTableHead>
                    {t('admin.subscriptions.refunds.colPlan', {
                      defaultValue: 'Plan',
                    })}
                  </AdminTableHead>
                  <AdminTableHead>
                    {t('admin.subscriptions.refunds.colAmount', {
                      defaultValue: 'Amount',
                    })}
                  </AdminTableHead>
                  <AdminTableHead>
                    {t('admin.subscriptions.refunds.colRequested', {
                      defaultValue: 'Requested',
                    })}
                  </AdminTableHead>
                  <AdminTableHead>
                    {t('admin.subscriptions.refunds.colExpected', {
                      defaultValue: 'Expected by',
                    })}
                  </AdminTableHead>
                  <AdminTableHead className="text-right">
                    {t('admin.subscriptions.refunds.colActions', {
                      defaultValue: 'Actions',
                    })}
                  </AdminTableHead>
                </AdminTableRow>
              </AdminTableHeader>
              <AdminTableBody>
                {rows.map((r) => {
                  const busy = busyId === r.restaurantId;
                  const amountLabel =
                    r.refundAmount != null
                      ? `${r.refundCurrency ?? 'EUR'} ${Number(
                          r.refundAmount
                        ).toFixed(2)}`
                      : '—';
                  return (
                    <AdminTableRow key={r.restaurantId}>
                      <AdminTableCell>
                        <AdminTableLead
                          title={r.restaurantName}
                          subtitle={
                            r.ownerEmail ??
                            (r.restaurantSlug
                              ? `/${r.restaurantSlug}`
                              : undefined)
                          }
                          accent="#0ea5e9"
                        />
                      </AdminTableCell>
                      <AdminTableCell>
                        <div className="flex flex-wrap gap-1">
                          <Badge variant="secondary" className="rounded-md">
                            {r.plan}
                          </Badge>
                          {r.billingInterval ? (
                            <Badge variant="outline" className="rounded-md">
                              {r.billingInterval}
                            </Badge>
                          ) : null}
                        </div>
                      </AdminTableCell>
                      <AdminTableCell className="font-medium tabular-nums">
                        {amountLabel}
                      </AdminTableCell>
                      <AdminTableCell>
                        <AdminTableMuted>
                          {r.refundRequestedAt
                            ? format(
                                new Date(r.refundRequestedAt),
                                'MMM d, yyyy · h:mm a'
                              )
                            : '—'}
                        </AdminTableMuted>
                      </AdminTableCell>
                      <AdminTableCell>
                        <AdminTableMuted>
                          {format(
                            new Date(r.expectedRefundBy),
                            'MMM d, yyyy'
                          )}
                        </AdminTableMuted>
                      </AdminTableCell>
                      <AdminTableCell className="text-right">
                        <div className="inline-flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            className="bg-emerald-600 text-white hover:bg-emerald-500"
                            onClick={() => void decide(r, 'done')}
                          >
                            {busy ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <>
                                <Check className="mr-1 h-4 w-4" />
                                {t('admin.subscriptions.refunds.done', {
                                  defaultValue: 'Refund Done',
                                })}
                              </>
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            className="border-red-300 text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:text-red-400 dark:hover:bg-red-950/30"
                            onClick={() => {
                              if (
                                window.confirm(
                                  t(
                                    'admin.subscriptions.refunds.cancelConfirm',
                                    {
                                      defaultValue:
                                        'Cancel this refund request? The restaurant can request a refund again from billing.',
                                    }
                                  )
                                )
                              ) {
                                void decide(r, 'cancel');
                              }
                            }}
                          >
                            <X className="mr-1 h-4 w-4" />
                            {t('admin.subscriptions.refunds.cancel', {
                              defaultValue: 'Cancel',
                            })}
                          </Button>
                        </div>
                      </AdminTableCell>
                    </AdminTableRow>
                  );
                })}
              </AdminTableBody>
            </AdminTable>
          )}
        </AdminTableWrapper>
      </CardContent>
    </Card>
  );
}
