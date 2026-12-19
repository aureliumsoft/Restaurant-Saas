'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { toast } from 'react-toastify';
import { useRealtimeRefresh } from '@/hooks/use-realtime-refresh';
import { useKdsOrderArrivalSound } from '@/hooks/use-kds-order-arrival-sound';
import {
  RefreshCw,
  XCircle,
  Clock3,
  Loader2,
  Check,
  Printer,
  Trash2,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import {
  KdsOrderActionDialog,
  type KdsOrderActionKind,
} from '@/components/kds/kds-order-action-dialog';
import { OrderCustomerExtras } from '@/components/order/order-customer-extras';
import eventBus from '@/lib/even';
import { kdsTicketApiPath } from '@/lib/dashboard-paths';
import { kdsAxiosErrorMessage } from '@/lib/kds-api-errors';
import { parseKitchenTicketItemDisplay } from '@/lib/kitchen-ticket-items';
import {
  printKitchenHandoverSticker,
  type KitchenHandoverLine,
} from '@/lib/kitchen-handover-sticker-print';
import {
  parseCutleryFromAddressSnapshot,
  parseFulfillmentFromAddressSnapshot,
  parseNoteFromAddressSnapshot,
} from '@/lib/order-fulfillment';
import { useOwnerRestaurantRegional } from '@/hooks/use-restaurant-regional';
import { useRestaurantFulfillmentSettings } from '@/hooks/use-restaurant-fulfillment-settings';
import { FeatureDisabledScreen } from '@/components/common/feature-disabled-screen';
import {
  getOfflineCache,
  OFFLINE_CACHE_KEYS,
  setOfflineCache,
} from '@/lib/offline/local-cache';
import {
  findLocalTicket,
  listLocalMakingTickets,
  updateLocalTicketStatus,
} from '@/lib/offline/local-tickets';
import { isBrowserOffline } from '@/lib/offline/db';
import { enqueueOrderOutbox, isOfflineLocalOrderId } from '@/lib/offline/outbox';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { i18n } from '@/lib/i18n/client';
import { normalizeUiLanguage } from '@/lib/i18n/language-cookie';
import { resolveBilingualText } from '@/lib/menu/bilingual-text';

type Ticket = {
  id: string;
  urlId?: string;
  orderId: string;
  status: string;
  selectedMinutes: number;
  startedAt: string;
  createdAt: string;
  sourceType: string;
  orderTotal: number;
  customerName: string | null;
  cutleryRequested?: boolean;
  customerComment?: string | null;
  address?: string | null;
  tableLabel?: string | null;
  /** Daily token number (resets per restaurant per day). */
  ticketNumber: number | null;
  /** 6-char public tracking id from the order. */
  shortOrderId: string | null;
  items: { id: string; productName: string; quantity: number }[];
};

function tokenLabel(t: {
  ticketNumber: number | null;
  shortOrderId: string | null;
  orderId: string;
}): string {
  if (typeof t.ticketNumber === 'number' && t.ticketNumber >= 0) {
    return String(t.ticketNumber).padStart(2, '0');
  }
  return (t.shortOrderId ?? t.orderId.slice(0, 6)).toUpperCase();
}

function trackingLabel(t: {
  shortOrderId: string | null;
  orderId: string;
}): string {
  return (t.shortOrderId ?? t.orderId.slice(0, 6)).toUpperCase();
}

function getLocalizedName(val: string, lang: string) {
  return resolveBilingualText(val, normalizeUiLanguage(lang));
}

function getOrderMethodLabel(t: Ticket, tr: (key: string) => string) {
  if (t.tableLabel?.trim()) {
    return `${tr('kds.table')} ${t.tableLabel.trim()}`;
  }

  const fulfillment = (
    parseFulfillmentFromAddressSnapshot(t.address) ?? ''
  ).toLowerCase();
  const source = (t.sourceType || '').toUpperCase();

  if (
    fulfillment.includes('take') ||
    fulfillment.includes('pick') ||
    source === 'TAKEAWAY'
  ) {
    return tr('kds.takeaway');
  }

  if (fulfillment.includes('dine') || fulfillment.includes('table')) {
    return tr('kds.dineIn');
  }

  if (fulfillment.includes('delivery') || source === 'DELIVERY') {
    return tr('kds.delivery');
  }

  // Kiosk / POS with no table and no delivery fulfillment → takeaway.
  if (source === 'KIOSK' || source === 'POS' || source === 'OTHER') {
    return tr('kds.takeaway');
  }

  // Online pick-up snapshots use "Pick-up"; delivery uses "Delivery".
  // Any remaining non-empty street address without a fulfillment line is delivery.
  const addr = (t.address || '').trim();
  if (addr && !parseFulfillmentFromAddressSnapshot(t.address)) {
    return tr('kds.delivery');
  }

  return tr('kds.takeaway');
}

type MenuItemRow = {
  id: string;
  name: string;
  price: number;
  salePrice: number | null;
};

type MenuPayload = {
  menus?: { items?: MenuItemRow[] }[];
};

/** Same rule as kiosk “Recommended”: items with an active sale price. */
function recommendedItemNames(menu: MenuPayload | null | undefined): string[] {
  if (!menu?.menus?.length) return [];
  const byId = new Map<string, string>();
  for (const cat of menu.menus) {
    for (const it of cat.items ?? []) {
      if (
        !it?.id ||
        !it.name?.trim() ||
        it.salePrice == null ||
        it.salePrice <= 0 ||
        it.salePrice >= it.price
      ) {
        continue;
      }
      if (!byId.has(it.id)) byId.set(it.id, it.name.trim());
    }
  }
  return [...byId.values()].sort((a, b) => a.localeCompare(b));
}

function remainingSeconds(
  startedAtIso: string,
  selectedMinutes: number,
  nowMs: number
) {
  const started = new Date(startedAtIso).getTime();
  const end = started + selectedMinutes * 60_000;
  return Math.floor((end - nowMs) / 1000);
}

function formatCountdown(sec: number) {
  const abs = Math.abs(sec);
  const mm = Math.floor(abs / 60)
    .toString()
    .padStart(2, '0');
  const ss = Math.floor(abs % 60)
    .toString()
    .padStart(2, '0');
  return sec < 0 ? `-${mm}:${ss}` : `${mm}:${ss}`;
}

export function KdsKitchenScreen() {
  const { t: tr } = useTranslation();
  const { formatMoney } = useOwnerRestaurantRegional();
  const { settings: fulfillmentSettings, loading: settingsLoading } =
    useRestaurantFulfillmentSettings();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [recommendedNames, setRecommendedNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeCompletingTicketId, setActiveCompletingTicketId] = useState<
    string | null
  >(null);
  const [activeCompleteCount, setActiveCompleteCount] = useState(0);
  const [activeCancelingTicketId, setActiveCancelingTicketId] = useState<
    string | null
  >(null);
  const [activeCancelCount, setActiveCancelCount] = useState(0);
  const [pendingAction, setPendingAction] = useState<{
    kind: KdsOrderActionKind;
    ticketId: string;
    label: string;
  } | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const local = await listLocalMakingTickets();
      const localAsTickets: Ticket[] = local.map((t) => ({
        id: t.id,
        orderId: t.orderId,
        status: t.status,
        selectedMinutes: t.selectedMinutes,
        startedAt: t.startedAt,
        createdAt: new Date(t.createdAt).toISOString(),
        sourceType: 'POS',
        orderTotal: 0,
        customerName: null,
        ticketNumber: t.ticketNumber,
        shortOrderId: t.shortOrderId,
        items: t.items,
      }));

      if (isBrowserOffline()) {
        const cached = await getOfflineCache<Ticket[]>(
          OFFLINE_CACHE_KEYS.kdsTicketsMaking
        );
        const merged = [...localAsTickets, ...(cached ?? [])];
        const byId = new Map(merged.map((t) => [t.id, t]));
        setTickets([...byId.values()]);
        return;
      }

      const res = await axios.get<{ data: Ticket[] }>(
        '/api/restaurant/kds/tickets?status=making'
      );
      const remote = res.data.data ?? [];
      void setOfflineCache(OFFLINE_CACHE_KEYS.kdsTicketsMaking, remote);
      const merged = [...localAsTickets, ...remote];
      const byId = new Map(merged.map((t) => [t.id, t]));
      setTickets([...byId.values()]);
    } catch (err) {
      try {
        const local = await listLocalMakingTickets();
        const cached = await getOfflineCache<Ticket[]>(
          OFFLINE_CACHE_KEYS.kdsTicketsMaking
        );
        const localAsTickets: Ticket[] = local.map((t) => ({
          id: t.id,
          orderId: t.orderId,
          status: t.status,
          selectedMinutes: t.selectedMinutes,
          startedAt: t.startedAt,
          createdAt: new Date(t.createdAt).toISOString(),
          sourceType: 'POS',
          orderTotal: 0,
          customerName: null,
          ticketNumber: t.ticketNumber,
          shortOrderId: t.shortOrderId,
          items: t.items,
        }));
        const merged = [...localAsTickets, ...(cached ?? [])];
        if (merged.length > 0) {
          setTickets(merged);
          toast.warn(tr('kds.showingOfflineCached'));
          return;
        }
      } catch {
        /* ignore */
      }
      setTickets([]);
      toast.error(
        kdsAxiosErrorMessage(err, 'load', tr('kds.errorLoadTickets'))
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const onOfflineChange = () => void load();
    window.addEventListener('offline-outbox-changed', onOfflineChange);
    window.addEventListener('online', onOfflineChange);
    window.addEventListener('offline', onOfflineChange);
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('foodluk-offline-sync');
      bc.onmessage = () => void load();
    } catch {
      /* optional */
    }
    return () => {
      window.removeEventListener('offline-outbox-changed', onOfflineChange);
      window.removeEventListener('online', onOfflineChange);
      window.removeEventListener('offline', onOfflineChange);
      bc?.close();
    };
  }, [load]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useRealtimeRefresh('realtime:kds.tickets', () => void load());

  const ticketIds = useMemo(() => tickets.map((t) => t.id), [tickets]);
  useKdsOrderArrivalSound(loading ? null : ticketIds, !loading);

  const sorted = useMemo(
    () =>
      [...tickets].sort(
        (a, b) =>
          new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime()
      ),
    [tickets]
  );

  function printHandoverSticker(ticket: Ticket | undefined) {
    if (!ticket) return;
    const lang = normalizeUiLanguage(i18n.language);
    const lines = ticket.items.flatMap((item): KitchenHandoverLine[] => {
      const row = parseKitchenTicketItemDisplay(item.productName, item.quantity);
      const name = getLocalizedName(row.name, lang);
      if (!name) return [];
      if (row.kind === 'main' || row.kind === 'addon' || row.kind === 'nested') {
        return [{ name, quantity: row.quantity, kind: row.kind }];
      }
      return [{ name, kind: row.kind }];
    });
    const printed = printKitchenHandoverSticker({
      ticketNumber: tokenLabel(ticket),
      heading: tr('kds.handoverHeading'),
      customerName: ticket.customerName,
      orderMethod: getOrderMethodLabel(ticket, tr),
      lines,
    });
    if (!printed) {
      toast.warning(tr('kds.handoverPrintFailed'));
    }
  }

  async function updateStatus(
    ticketId: string,
    status: 'completed' | 'canceled'
  ): Promise<boolean> {
    const completingTicket =
      status === 'completed'
        ? tickets.find((t) => t.id === ticketId)
        : undefined;
    if (status === 'completed') {
      setActiveCompleteCount((prev) => prev + 1);
      setActiveCompletingTicketId(ticketId);
    } else {
      setActiveCancelCount((prev) => prev + 1);
      setActiveCancelingTicketId(ticketId);
    }
    try {
      const localTicket = await findLocalTicket(ticketId);
      const isLocal =
        Boolean(localTicket) ||
        isOfflineLocalOrderId(ticketId) ||
        ticketId.startsWith('local-ticket-');

      if (isLocal) {
        const updated = await updateLocalTicketStatus(
          localTicket?.id ?? ticketId,
          status === 'completed' ? 'completed' : 'canceled'
        );
        if (!updated) {
          throw new Error('Offline kitchen ticket not found on this device.');
        }
        // Drop from in-memory board immediately.
        setTickets((prev) => prev.filter((t) => t.id !== ticketId && t.id !== localTicket?.id));
        if (status === 'completed') printHandoverSticker(completingTicket);
        toast.success(
          status === 'completed'
            ? tr('kds.ticketCompletedOffline')
            : tr('kds.ticketCanceledOffline')
        );
        await load();
        return true;
      }

      if (isBrowserOffline()) {
        await enqueueOrderOutbox({
          idempotencyKey: `kds-status-${ticketId}-${status}`,
          url: kdsTicketApiPath(
            ticketId,
            '',
            tickets.find((t) => t.id === ticketId)?.urlId
          ),
          body: JSON.stringify({ status }),
          kind: 'kds_status',
          method: 'PATCH',
          createdAt: Date.now(),
        });
        const cached = await getOfflineCache<Ticket[]>(
          OFFLINE_CACHE_KEYS.kdsTicketsMaking
        );
        if (cached) {
          await setOfflineCache(
            OFFLINE_CACHE_KEYS.kdsTicketsMaking,
            cached.filter((t) => t.id !== ticketId)
          );
        }
        setTickets((prev) => prev.filter((t) => t.id !== ticketId));
        if (status === 'completed') printHandoverSticker(completingTicket);
        toast.success(
          status === 'completed'
            ? tr('kds.ticketCompletedOffline')
            : tr('kds.ticketCanceledOffline')
        );
        return true;
      }

      const ticketUrlId = tickets.find((t) => t.id === ticketId)?.urlId;

      await axios.patch(kdsTicketApiPath(ticketId, '', ticketUrlId), { status });
      if (status === 'completed') printHandoverSticker(completingTicket);
      toast.success(
        status === 'completed'
          ? tr('kds.orderMarkedComplete')
          : tr('kds.orderCanceled')
      );
      if (status === 'completed') {
        eventBus.emit('refreshCompletedOrders');
      }
      await load();
      return true;
    } catch (err) {
      toast.error(
        kdsAxiosErrorMessage(
          err,
          status === 'completed' ? 'complete' : 'cancel'
        )
      );
      return false;
    } finally {
      if (status === 'completed') {
        setActiveCompleteCount((prev) => {
          const next = Math.max(0, prev - 1);
          if (next === 0) setActiveCompletingTicketId(null);
          return next;
        });
      } else {
        setActiveCancelCount((prev) => {
          const next = Math.max(0, prev - 1);
          if (next === 0) setActiveCancelingTicketId(null);
          return next;
        });
      }
    }
  }

  if (!settingsLoading && !fulfillmentSettings.kdsEnabled) {
    return (
      <FeatureDisabledScreen
        feature="kds"
        homeUrl="/dashboard"
      />
    );
  }

  return (
    <div className="flex h-[90dvh] max-h-[90dvh] flex-col overflow-hidden bg-background p-4 text-foreground md:p-6">
      <div className="mb-4 flex shrink-0 items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">{tr('kds.title')}</h1>
          <p className="text-sm text-muted-foreground">
            {tr('kds.subtitleMaking')}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => void load()}
            disabled={refreshing}
            title={tr('kds.title')}
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
            />
          </Button>
        </div>
      </div>

      {recommendedNames.length > 0 ? (
        <Card className="mb-4 shrink-0 border-dashed">
          <CardContent className="py-3 text-sm leading-snug text-foreground">
            {recommendedNames.join(', ')}
          </CardContent>
        </Card>
      ) : null}

      {loading ? (
        <Loader2 className="mx-auto animate-spin text-primary" />
      ) : sorted.length === 0 ? (
        <Card className="shrink-0">
          <CardContent className="pt-6 text-sm text-muted-foreground">
            {tr('kds.noActiveMaking')}
          </CardContent>
        </Card>
      ) : (
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto pb-1">
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-4">
          {sorted.map((t) => {
            const left = remainingSeconds(
              t.startedAt,
              t.selectedMinutes,
              nowMs
            );
            const overdue = left < 0;
            return (
              <Card
                key={t.id}
                className={cn(
                  'flex h-[calc(90dvh-9rem)] min-h-[280px] flex-col overflow-hidden',
                  overdue ? 'border-red-500' : ''
                )}
              >
                <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
                  <div className="shrink-0 space-y-3 border-b pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                            {tr('kds.token')}
                          </span>
                          <span className="font-mono text-3xl font-extrabold leading-none tabular-nums">
                            {tokenLabel(t)}
                          </span>
                          <Badge variant={overdue ? 'destructive' : 'secondary'}>
                            {getOrderMethodLabel(t, tr)}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                            {tr('kds.tracking')}
                          </span>
                          <span className="font-mono text-sm font-semibold uppercase tracking-wider">
                            {trackingLabel(t)}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs text-muted-foreground">
                          {tr('kds.selectedTime')}
                        </p>
                        <p
                          className={`text-2xl font-bold tabular-nums ${overdue ? 'text-red-500' : ''}`}
                        >
                          {formatCountdown(left)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {tr('kds.targetMinutes', {
                            minutes: t.selectedMinutes,
                          })}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
                    {t.items.map((it) => {
                      const row = parseKitchenTicketItemDisplay(
                        it.productName,
                        it.quantity
                      );
                      const currentLang =
                        typeof i18n !== 'undefined' ? i18n.language : 'en';
                      const localizedName = getLocalizedName(
                        row.name,
                        currentLang
                      );

                      if (row.kind === 'branch') {
                        return (
                          <p
                            key={it.id}
                            className="pt-0.5 text-sm font-medium leading-snug text-muted-foreground"
                          >
                            ↳ {localizedName}
                          </p>
                        );
                      }
                      if (row.kind === 'nested' || row.kind === 'addon') {
                        return (
                          <p
                            key={it.id}
                            className="pl-4 text-sm leading-snug text-muted-foreground"
                          >
                            + {localizedName}
                          </p>
                        );
                      }
                      if (row.kind === 'personalize') {
                        return (
                          <p
                            key={it.id}
                            className="pl-4 text-sm font-medium italic leading-snug text-amber-600 dark:text-amber-500"
                          >
                            • {localizedName}
                          </p>
                        );
                      }
                      return (
                        <p
                          key={it.id}
                          className="pt-2 text-base font-bold leading-snug first:pt-0"
                        >
                          <span className="mr-1.5 tabular-nums">
                            {row.quantity}×
                          </span>
                          {localizedName}
                        </p>
                      );
                    })}
                  </div>

                  <div className="mt-auto flex shrink-0 flex-col gap-3 border-t border-border/50 pt-3">
                    {(() => {
                      const cutlery =
                        t.cutleryRequested === true ||
                        parseCutleryFromAddressSnapshot(t.address);
                      const comment =
                        t.customerComment?.trim() ||
                        parseNoteFromAddressSnapshot(t.address) ||
                        null;
                      return (
                        <OrderCustomerExtras
                          cutleryRequested={cutlery}
                          customerComment={comment}
                          compact
                        />
                      );
                    })()}
                    <div className="flex w-full gap-2">
                      <Button
                        className="flex-1"
                        type="button"
                        variant="destructive"
                        disabled={
                          (activeCancelCount > 0 &&
                            activeCancelingTicketId !== t.id) ||
                          (activeCancelingTicketId !== null &&
                            activeCancelingTicketId === t.id) ||
                          (activeCompleteCount > 0 &&
                            activeCompletingTicketId === t.id)
                        }
                        onClick={() =>
                          setPendingAction({
                            kind: 'cancel',
                            ticketId: t.id,
                            label: tokenLabel(t),
                          })
                        }
                      >
                        {activeCancelCount > 0 &&
                        activeCancelingTicketId === t.id ? (
                          <>
                            <Loader2 className="mr-2 h-5 w-5 animate-spin" />{' '}
                            <span className="text-xs font-medium">
                              {tr('kds.canceling')}
                            </span>
                          </>
                        ) : (
                          <>
                            <XCircle className="mr-2 h-5 w-5" />{' '}
                            <span className="text-xs font-medium">
                              {tr('kds.cancelOrder')}
                            </span>
                          </>
                        )}
                      </Button>

                      <Button
                        type="button"
                        className="flex-1"
                        disabled={
                          (activeCompleteCount > 0 &&
                            activeCompletingTicketId !== t.id) ||
                          (activeCompletingTicketId !== null &&
                            activeCompletingTicketId === t.id) ||
                          (activeCancelCount > 0 &&
                            activeCancelingTicketId === t.id)
                        }
                        onClick={() =>
                          setPendingAction({
                            kind: 'complete',
                            ticketId: t.id,
                            label: tokenLabel(t),
                          })
                        }
                      >
                        {activeCompleteCount > 0 &&
                        activeCompletingTicketId === t.id ? (
                          <>
                            <Loader2 className="mr-2 h-5 w-5 animate-spin" />{' '}
                            <span className="text-xs font-medium">
                              {tr('kds.printAndCompleting')}
                            </span>
                          </>
                        ) : (
                          <>
                            <Printer className="mr-2 h-5 w-5" />{' '}
                            <span className="text-xs font-medium">
                              {tr('kds.printAndComplete')}
                            </span>
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
          </div>
        </div>
      )}
      <KdsOrderActionDialog
        open={pendingAction !== null}
        kind={pendingAction?.kind ?? 'complete'}
        itemName={pendingAction?.label}
        loading={
          pendingAction?.kind === 'complete'
            ? activeCompleteCount > 0 &&
            activeCompletingTicketId === pendingAction.ticketId
            : pendingAction?.kind === 'cancel'
              ? activeCancelCount > 0 &&
              activeCancelingTicketId === pendingAction.ticketId
              : false
        }
        onCancel={() => setPendingAction(null)}
        iconConfirm={
          pendingAction?.kind === 'complete' ? (
            <Check className="mr-2 h-4 w-4" />
          ) : (
            <Trash2 className="mr-2 h-4 w-4" />
          )
        }
        iconLoading={<Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        onConfirm={async () => {
          if (!pendingAction) return;
          const { kind, ticketId } = pendingAction;
          const ok = await updateStatus(
            ticketId,
            kind === 'complete' ? 'completed' : 'canceled'
          );
          if (ok) setPendingAction(null);
        }}
      />
    </div>
  );
}
