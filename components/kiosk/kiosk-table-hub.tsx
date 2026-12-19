'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  IconArrowLeft,
  IconBell,
  IconCheck,
  IconClipboardList,
  IconPlus,
  IconReceipt,
} from '@tabler/icons-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { TableOrderDisplayStatus } from '@/lib/table-guest-status';

export type TableHubTab = 'home' | 'menu' | 'track' | 'bill';

type SessionOrder = {
  id: string;
  shortOrderId: string;
  ticketNumber: number | null;
  displayStatus: TableOrderDisplayStatus;
  total: number;
  paymentStatus: string;
  itemCount: number;
  items: { quantity: number; name: string; unitPrice?: number }[];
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
  table: {
    id: string;
    name: string;
    status: string;
    branchId: string | null;
    guestEmail?: string | null;
  };
  dineInPaymentTiming: 'ON_LEAVE' | 'BEFORE_KITCHEN';
  unpaidTotal: number;
  billTotal: number;
  canRequestBill: boolean;
  staffRequestOpen: boolean;
  billRequestOpen: boolean;
  orders: SessionOrder[];
  requests: SessionRequest[];
};

type Props = {
  slug: string;
  branchId: string;
  tableId: string;
  tab: TableHubTab;
  requireAuth?: boolean;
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

function tableLabel(
  name: string | undefined,
  t: (key: string) => string
): string {
  const raw = name?.trim() ?? '';
  if (!raw) return '';
  return /^(table|mesa)\b/i.test(raw) ? raw : `${t('table')} ${raw}`;
}

/** When `enabled`, shows the 4-option table home; otherwise passthrough. */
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
  requireAuth = false,
  onTabChange,
  onOrderMore,
  children,
}: Props) {
  const { t } = useTranslation();
  const [session, setSession] = useState<TableSessionData | null>(null);
  const [loading, setLoading] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [sendingStaff, setSendingStaff] = useState(false);
  const [staffSubmitted, setStaffSubmitted] = useState(false);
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
      if (requireAuth) qs.set('auth', '1');
      const res = await fetch(`/api/kiosk/table-session?${qs.toString()}`);
      const body = (await res.json().catch(() => ({}))) as {
        data?: TableSessionData;
        error?: string;
      };
      if (!res.ok) {
        setAccessError(
          typeof body.error === 'string'
            ? body.error
            : t('kiosk.tableHub.accessDenied')
        );
        return;
      }
      setAccessError(null);
      if (body.data) {
        setSession(body.data);
        if (body.data.staffRequestOpen) setStaffSubmitted(true);
      }
    } catch {
      // ignore poll errors
    } finally {
      setLoading(false);
    }
  }, [slug, branchId, tableId, requireAuth, t]);

  useEffect(() => {
    void loadSession();
    const id = window.setInterval(() => void loadSession(), 6000);
    return () => window.clearInterval(id);
  }, [loadSession]);

  const sendRequest = async (type: 'SERVICE' | 'BILL') => {
    if (type === 'SERVICE') setSendingStaff(true);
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
          requireAuth,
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
        return false;
      }
      if (type === 'SERVICE') setStaffSubmitted(true);
      await loadSession();
      return true;
    } catch {
      setFlash(t('kiosk.tableHub.requestFailed'));
      return false;
    } finally {
      setSendingStaff(false);
    }
  };

  const activeOrders = (session?.orders ?? []).filter(
    (o) => o.displayStatus !== 'canceled'
  );

  if (accessError) {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-base font-semibold text-[#0f172a]">
          {t('kiosk.tableHub.accessDeniedTitle')}
        </p>
        <p className="text-sm text-[#64748b]">{accessError}</p>
      </div>
    );
  }

  if (tab === 'menu') {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="border-b border-[#e2e8f0] bg-white px-4 py-2">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0f172a]"
            onClick={() => onTabChange('home')}
          >
            <IconArrowLeft className="size-4" />
            {t('kiosk.tableHub.backToHome')}
          </button>
        </div>
        <div className="min-h-0 flex-1">{children}</div>
      </div>
    );
  }

  const homeButtonClass =
    'flex h-28 w-full flex-col items-start justify-between rounded-2xl border border-[#e2e8f0] bg-white p-4 text-left shadow-sm transition hover:border-primary/40 hover:shadow-md';

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {tab !== 'home' ? (
        <div className="border-b border-[#e2e8f0] bg-white px-4 py-2">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0f172a]"
            onClick={() => onTabChange('home')}
          >
            <IconArrowLeft className="size-4" />
            {t('kiosk.tableHub.backToHome')}
          </button>
        </div>
      ) : null}

      {tab === 'home' ? (
        <div className="mx-auto w-full max-w-lg space-y-4 p-4 pb-10">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[#64748b]">
              {tableLabel(session?.table?.name, t) || t('table')}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-[#0f172a]">
              {t('kiosk.tableHub.homeTitle')}
            </h1>
            <p className="mt-1 text-sm text-[#64748b]">
              {t('kiosk.tableHub.homeSubtitle')}
            </p>
          </div>

          {flash ? (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
              {flash}
            </p>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              className={homeButtonClass}
              onClick={() => {
                onTabChange('menu');
                onOrderMore();
              }}
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <IconPlus className="size-5" />
              </span>
              <span className="text-sm font-semibold text-[#0f172a]">
                {t('kiosk.tableHub.newOrder')}
              </span>
            </button>

            <button
              type="button"
              className={homeButtonClass}
              onClick={() => onTabChange('track')}
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                <IconClipboardList className="size-5" />
              </span>
              <span className="text-sm font-semibold text-[#0f172a]">
                {t('kiosk.tableHub.trackOrder')}
              </span>
            </button>

            <button
              type="button"
              className={cn(
                homeButtonClass,
                staffSubmitted && 'border-emerald-200 bg-emerald-50'
              )}
              disabled={sendingStaff}
              onClick={() => void sendRequest('SERVICE')}
            >
              <span
                className={cn(
                  'flex size-10 items-center justify-center rounded-xl',
                  staffSubmitted
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                )}
              >
                {staffSubmitted ? (
                  <IconCheck className="size-5" />
                ) : (
                  <IconBell className="size-5" />
                )}
              </span>
              <span className="text-sm font-semibold text-[#0f172a]">
                {sendingStaff
                  ? t('kiosk.tableHub.sending')
                  : staffSubmitted
                    ? t('kiosk.tableHub.staffRequestSubmitted')
                    : t('kiosk.tableHub.staffRequest')}
              </span>
            </button>

            <button
              type="button"
              className={homeButtonClass}
              onClick={() => {
                onTabChange('bill');
                if (
                  session?.dineInPaymentTiming === 'ON_LEAVE' &&
                  (session.unpaidTotal ?? 0) > 0
                ) {
                  void sendRequest('BILL');
                }
              }}
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
                <IconReceipt className="size-5" />
              </span>
              <span className="text-sm font-semibold text-[#0f172a]">
                {t('kiosk.tableHub.billRequest')}
              </span>
            </button>
          </div>
        </div>
      ) : tab === 'track' ? (
        <div className="mx-auto w-full max-w-lg space-y-4 p-4 pb-10">
          <h2 className="text-lg font-semibold text-[#0f172a]">
            {t('kiosk.tableHub.trackOrder')}
          </h2>
          {loading && !session ? (
            <p className="text-sm text-[#64748b]">{t('loading')}</p>
          ) : null}
          {activeOrders.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#e2e8f0] bg-white p-6 text-center text-sm text-[#64748b]">
              {t('kiosk.tableHub.noOrders')}
            </p>
          ) : (
            <ul className="space-y-3">
              {activeOrders.map((o) => (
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
                    {o.items.slice(0, 6).map((it, i) => (
                      <li key={`${o.id}-${i}`}>
                        {it.quantity}× {it.name}
                      </li>
                    ))}
                    {o.items.length > 6 ? (
                      <li className="text-xs text-[#94a3b8]">
                        +{o.items.length - 6}
                      </li>
                    ) : null}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="mx-auto w-full max-w-lg space-y-4 p-4 pb-10">
          <h2 className="text-lg font-semibold text-[#0f172a]">
            {t('kiosk.tableHub.billTitle')}
          </h2>
          <p className="text-sm text-[#64748b]">
            {tableLabel(session?.table?.name, t)}
            {session?.dineInPaymentTiming === 'ON_LEAVE'
              ? ` · ${t('kiosk.tableHub.payAfterHint')}`
              : ` · ${t('kiosk.tableHub.payBeforeHint')}`}
          </p>
          {activeOrders.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#e2e8f0] bg-white p-6 text-center text-sm text-[#64748b]">
              {t('kiosk.tableHub.billEmpty')}
            </p>
          ) : (
            <>
              <ul className="space-y-3">
                {activeOrders.map((o) => (
                  <li
                    key={o.id}
                    className="rounded-xl border border-[#e2e8f0] bg-white p-3 shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium text-[#0f172a]">
                        #{o.shortOrderId}
                      </p>
                      <p className="text-sm font-semibold tabular-nums">
                        {o.total.toFixed(2)}
                      </p>
                    </div>
                    <ul className="mt-2 space-y-1 text-sm text-[#475569]">
                      {o.items.map((it, i) => (
                        <li
                          key={`${o.id}-bill-${i}`}
                          className="flex justify-between gap-2"
                        >
                          <span>
                            {it.quantity}× {it.name}
                          </span>
                          {it.unitPrice != null ? (
                            <span className="tabular-nums text-[#64748b]">
                              {(it.unitPrice * it.quantity).toFixed(2)}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-xs text-[#94a3b8]">
                      {String(o.paymentStatus).toLowerCase() === 'pending' ||
                      String(o.paymentStatus).toLowerCase() === 'pedding'
                        ? t('kiosk.tableHub.unpaid')
                        : t('paid')}
                    </p>
                  </li>
                ))}
              </ul>
              <div className="rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between text-sm text-[#64748b]">
                  <span>{t('kiosk.tableHub.billTotal')}</span>
                  <span className="text-lg font-bold tabular-nums text-[#0f172a]">
                    {(session?.billTotal ?? 0).toFixed(2)}
                  </span>
                </div>
                {(session?.unpaidTotal ?? 0) > 0 ? (
                  <div className="mt-2 flex items-center justify-between text-sm">
                    <span className="text-[#64748b]">{t('kiosk.tableHub.due')}</span>
                    <span className="font-semibold tabular-nums text-[#0f172a]">
                      {session!.unpaidTotal.toFixed(2)}
                    </span>
                  </div>
                ) : null}
              </div>
            </>
          )}
          <Button
            type="button"
            className="w-full"
            onClick={() => onTabChange('home')}
          >
            {t('kiosk.tableHub.backToHome')}
          </Button>
        </div>
      )}
    </div>
  );
}
