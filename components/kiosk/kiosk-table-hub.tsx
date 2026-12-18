'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  IconBell,
  IconClipboardList,
  IconReceipt,
  IconToolsKitchen2,
} from '@tabler/icons-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { TableOrderDisplayStatus } from '@/lib/table-guest-status';

export type TableHubTab = 'menu' | 'ordering' | 'services';

type SessionOrder = {
  id: string;
  shortOrderId: string;
  ticketNumber: number | null;
  displayStatus: TableOrderDisplayStatus;
  total: number;
  paymentStatus: string;
  itemCount: number;
  items: { quantity: number; name: string }[];
  createdAt: string;
};

type SessionRequest = {
  id: string;
  type: 'SERVICE' | 'BILL';
  status: string;
  message: string | null;
  createdAt: string;
};

type TableSessionData = {
  table: { id: string; name: string; status: string; branchId: string | null };
  dineInPaymentTiming: 'ON_LEAVE' | 'BEFORE_KITCHEN';
  unpaidTotal: number;
  canRequestBill: boolean;
  orders: SessionOrder[];
  requests: SessionRequest[];
};

type Props = {
  slug: string;
  branchId: string;
  tableId: string;
  tab: TableHubTab;
  onTabChange: (tab: TableHubTab) => void;
  onOrderMore: () => void;
  children: React.ReactNode;
};

function statusLabel(
  status: TableOrderDisplayStatus,
  t: (key: string) => string
): string {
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

function statusTone(status: TableOrderDisplayStatus): string {
  switch (status) {
    case 'preparing':
      return 'bg-amber-100 text-amber-900';
    case 'ready':
      return 'bg-emerald-100 text-emerald-900';
    case 'served':
      return 'bg-slate-100 text-slate-700';
    case 'canceled':
      return 'bg-red-100 text-red-800';
    default:
      return 'bg-slate-100 text-slate-600';
  }
}

/** When `enabled`, shows Menu | Ordering | Services chrome; otherwise passthrough. */
export function KioskTableHubGate({
  enabled,
  ...props
}: Props & { enabled: boolean }) {
  if (!enabled) return <>{props.children}</>;
  return <KioskTableHub {...props} />;
}

export function KioskTableHub({
  slug,
  branchId,
  tableId,
  tab,
  onTabChange,
  onOrderMore,
  children,
}: Props) {
  const { t } = useTranslation();
  const [session, setSession] = useState<TableSessionData | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState<'SERVICE' | 'BILL' | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const loadSession = useCallback(async () => {
    if (!slug || !tableId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        restaurantSlug: slug,
        tableId,
        branchId,
      });
      const res = await fetch(`/api/kiosk/table-session?${qs.toString()}`);
      const body = (await res.json().catch(() => ({}))) as {
        data?: TableSessionData;
      };
      if (res.ok && body.data) setSession(body.data);
    } catch {
      // ignore poll errors
    } finally {
      setLoading(false);
    }
  }, [slug, branchId, tableId]);

  useEffect(() => {
    if (tab === 'menu') return;
    void loadSession();
    const id = window.setInterval(() => void loadSession(), 8000);
    return () => window.clearInterval(id);
  }, [tab, loadSession]);

  const sendRequest = async (type: 'SERVICE' | 'BILL') => {
    setSending(type);
    setFlash(null);
    try {
      const res = await fetch('/api/kiosk/table-service-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantSlug: slug,
          tableId,
          branchId,
          type,
          message: type === 'SERVICE' ? 'Staff needed' : undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        data?: { alreadyOpen?: boolean };
      };
      if (!res.ok) {
        setFlash(
          typeof body.error === 'string'
            ? body.error
            : t('kiosk.tableHub.requestFailed')
        );
        return;
      }
      setFlash(
        body.data?.alreadyOpen
          ? t('kiosk.tableHub.requestAlreadyOpen')
          : t('kiosk.tableHub.requestSent')
      );
      await loadSession();
    } catch {
      setFlash(t('kiosk.tableHub.requestFailed'));
    } finally {
      setSending(null);
    }
  };

  const showMenu = tab === 'menu';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={cn('min-h-0 flex-1', !showMenu && 'overflow-y-auto')}>
        {showMenu ? (
          children
        ) : tab === 'ordering' ? (
          <div className="mx-auto w-full max-w-lg space-y-4 p-4 pb-24">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-[#0f172a]">
                {t('kiosk.tableHub.orderingTitle')}
              </h2>
              <Button type="button" size="sm" onClick={onOrderMore}>
                {t('kiosk.tableHub.orderMore')}
              </Button>
            </div>
            {session?.table?.name ? (
              <p className="text-sm text-[#64748b]">
                {/^(table|mesa)\b/i.test(session.table.name.trim())
                  ? session.table.name
                  : `${t('table')} ${session.table.name}`}
                {session.unpaidTotal > 0
                  ? ` · ${t('kiosk.tableHub.due')}: ${session.unpaidTotal.toFixed(2)}`
                  : ''}
              </p>
            ) : null}
            {loading && !session ? (
              <p className="text-sm text-[#64748b]">{t('loading')}</p>
            ) : null}
            {(session?.orders ?? []).length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#e2e8f0] bg-white p-6 text-center text-sm text-[#64748b]">
                {t('kiosk.tableHub.noOrders')}
              </p>
            ) : (
              <ul className="space-y-3">
                {session!.orders.map((o) => (
                  <li
                    key={o.id}
                    className="rounded-xl border border-[#e2e8f0] bg-white p-3 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-[#0f172a]">
                          #{o.shortOrderId}
                          {o.ticketNumber != null
                            ? ` · ${t('ticket')} ${o.ticketNumber}`
                            : ''}
                        </p>
                        <p className="text-xs text-[#64748b]">
                          {o.itemCount} {t('kiosk.tableHub.items')} ·{' '}
                          {o.total.toFixed(2)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
                          statusTone(o.displayStatus)
                        )}
                      >
                        {statusLabel(o.displayStatus, t)}
                      </span>
                    </div>
                    <ul className="mt-2 space-y-0.5 text-sm text-[#475569]">
                      {o.items.slice(0, 4).map((it, i) => (
                        <li key={`${o.id}-${i}`}>
                          {it.quantity}× {it.name}
                        </li>
                      ))}
                      {o.items.length > 4 ? (
                        <li className="text-xs text-[#94a3b8]">
                          +{o.items.length - 4}
                        </li>
                      ) : null}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="mx-auto w-full max-w-lg space-y-4 p-4 pb-24">
            <h2 className="text-lg font-semibold text-[#0f172a]">
              {t('kiosk.tableHub.servicesTitle')}
            </h2>
            <p className="text-sm text-[#64748b]">
              {t('kiosk.tableHub.servicesSubtitle')}
            </p>
            {flash ? (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                {flash}
              </p>
            ) : null}
            <Button
              type="button"
              className="h-14 w-full justify-start gap-3 text-base"
              disabled={sending != null}
              onClick={() => void sendRequest('SERVICE')}
            >
              <IconBell className="size-5" />
              {sending === 'SERVICE'
                ? t('kiosk.tableHub.sending')
                : t('kiosk.tableHub.callStaff')}
            </Button>
            {session?.canRequestBill ? (
              <Button
                type="button"
                variant="outline"
                className="h-14 w-full justify-start gap-3 text-base"
                disabled={sending != null}
                onClick={() => void sendRequest('BILL')}
              >
                <IconReceipt className="size-5" />
                {sending === 'BILL'
                  ? t('kiosk.tableHub.sending')
                  : t('kiosk.tableHub.requestBill')}
              </Button>
            ) : (
              <p className="text-xs text-[#94a3b8]">
                {session?.dineInPaymentTiming === 'BEFORE_KITCHEN'
                  ? t('kiosk.tableHub.billNotNeededPayBefore')
                  : t('kiosk.tableHub.billNothingDue')}
              </p>
            )}
            {(session?.requests ?? []).length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-medium uppercase tracking-wide text-[#64748b]">
                  {t('kiosk.tableHub.openRequests')}
                </p>
                <ul className="space-y-2">
                  {session!.requests.map((r) => (
                    <li
                      key={r.id}
                      className="rounded-lg border border-[#e2e8f0] bg-white px-3 py-2 text-sm"
                    >
                      {r.type === 'BILL'
                        ? t('kiosk.tableHub.requestBill')
                        : r.message || t('kiosk.tableHub.callStaff')}{' '}
                      <span className="text-[#94a3b8]">· {r.status}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </div>

      <nav className="sticky bottom-0 z-40 border-t border-[#e2e8f0] bg-white/95 px-2 py-2 backdrop-blur">
        <div className="mx-auto grid max-w-lg grid-cols-3 gap-1">
          {(
            [
              {
                id: 'menu' as const,
                label: t('kiosk.tableHub.tabMenu'),
                icon: IconToolsKitchen2,
              },
              {
                id: 'ordering' as const,
                label: t('kiosk.tableHub.tabOrdering'),
                icon: IconClipboardList,
              },
              {
                id: 'services' as const,
                label: t('kiosk.tableHub.tabServices'),
                icon: IconBell,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={cn(
                  'flex flex-col items-center gap-0.5 rounded-xl px-2 py-2 text-xs font-medium transition',
                  active
                    ? 'bg-primary/10 text-primary'
                    : 'text-[#64748b] hover:bg-slate-50'
                )}
                onClick={() => onTabChange(item.id)}
              >
                <Icon className="size-5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
