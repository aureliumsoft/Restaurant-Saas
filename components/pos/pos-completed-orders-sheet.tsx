'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { CheckCircle2, Loader2, PackageCheck, Printer } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  posOrderApiPath,
} from '@/lib/dashboard-paths';
import { printPosOrderReceipt } from '@/lib/pos-order-receipt-print';
import { receiptLinesFromOrderItem } from '@/lib/receipt-item-lines';
import {
  parseCutleryFromAddressSnapshot,
  parseNoteFromAddressSnapshot,
} from '@/lib/order-fulfillment';
import { useOwnerRestaurantRegional } from '@/hooks/use-restaurant-regional';
import {
  usePosCompletedOrders,
  type PosCompletedOrderRow,
} from '@/hooks/use-pos-completed-orders';
import { apiErrorMessage } from '@/lib/api-error-message';
import eventBus from '@/lib/even';
import type { PosOrderDetail } from '@/components/pos/pos-recent-orders-sheet';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchId: string | null;
  brandName?: string;
  branchName?: string | null;
  logoUrl?: string | null;
};

const PAGE_SIZE = 20;

function OrderSkeletonRow() {
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3 w-40" />
      </div>
      <Skeleton className="h-9 w-24" />
    </li>
  );
}

function sourceLabel(sourceType: string | undefined, t: TFunction): string {
  const s = String(sourceType ?? '').toUpperCase();
  if (s === 'KIOSK') return t('pos.sheets.workingOrders.filterKiosk');
  if (s === 'ONLINE') return t('pos.sheets.workingOrders.filterWebsite');
  if (s === 'POS') return t('pos.sheets.workingOrders.filterPos');
  return s || t('pos.sheets.completedOrders.order');
}

export function PosCompletedOrdersSheet({
  open,
  onOpenChange,
  branchId,
  brandName = 'Restaurant',
  branchName,
  logoUrl,
}: Props) {
  const { t } = useTranslation();
  const { formatMoney, regional } = useOwnerRestaurantRegional();
  const { orders, riders, loading, refreshing, refresh, removeOrder } =
    usePosCompletedOrders(branchId);
  const [extraOrders, setExtraOrders] = useState<PosCompletedOrderRow[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [printBusyId, setPrintBusyId] = useState<string | null>(null);
  const [deliverBusyId, setDeliverBusyId] = useState<string | null>(null);
  const [riderChoice, setRiderChoice] = useState<Record<string, string>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const displayOrders =
    extraOrders.length > 0 ? [...orders, ...extraOrders] : orders;

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || nextOffset == null) return;
    setLoadingMore(true);
    try {
      const res = await axios.get<{
        data: PosCompletedOrderRow[];
        pagination?: { nextOffset: number | null; hasMore: boolean };
      }>('/api/restaurant/pos-order/completed', {
        params: {
          ...(branchId ? { branchId } : {}),
          limit: PAGE_SIZE,
          offset: nextOffset,
        },
      });
      const page = res.data.data ?? [];
      setExtraOrders((prev) => {
        const seen = new Set([...orders, ...prev].map((o) => o.id));
        const merged = [...prev];
        for (const row of page) {
          if (!seen.has(row.id)) merged.push(row);
        }
        return merged;
      });
      setHasMore(Boolean(res.data.pagination?.hasMore));
      setNextOffset(res.data.pagination?.nextOffset ?? null);
    } catch {
      // ignore pagination errors
    } finally {
      setLoadingMore(false);
    }
  }, [branchId, hasMore, loadingMore, nextOffset, orders]);

  useEffect(() => {
    if (!open) return;
    setExtraOrders([]);
    setHasMore(false);
    setNextOffset(null);
    refresh();
  }, [open, branchId, refresh]);

  useEffect(() => {
    if (!open) return;
    setHasMore(orders.length >= PAGE_SIZE);
    setNextOffset(orders.length >= PAGE_SIZE ? PAGE_SIZE : null);
  }, [open, orders.length]);

  useEffect(() => {
    if (!open) return;
    const root = scrollRef.current;
    if (!root) return;
    const onScroll = () => {
      const remaining = root.scrollHeight - root.scrollTop - root.clientHeight;
      if (remaining < 120) void loadMore();
    };
    root.addEventListener('scroll', onScroll, { passive: true });
    return () => root.removeEventListener('scroll', onScroll);
  }, [open, loadMore]);

  const fetchOrderDetail = async (row: PosCompletedOrderRow) => {
    const res = await axios.get<{ data: PosOrderDetail }>(
      posOrderApiPath(row.id, '', row.urlId),
      { params: { receipt: '1' } }
    );
    return res.data.data;
  };

  const handlePrint = async (order: PosCompletedOrderRow) => {
    setPrintBusyId(order.id);
    try {
      const detail = await fetchOrderDetail(order);
      const subtotal = detail.items.reduce(
        (sum, item) => sum + item.unitPrice * item.quantity,
        0
      );
      const note =
        detail.customerComment?.trim() ||
        parseNoteFromAddressSnapshot(detail.address) ||
        null;
      const cutleryRequested =
        detail.cutleryRequested === true ||
        parseCutleryFromAddressSnapshot(detail.address);
      const ok = printPosOrderReceipt({
        orderRef: detail.shortOrderId,
        ticketNumber: detail.ticketNumber,
        brandName,
        branchName,
        logoUrl,
        orderMode: detail.tableLabel
          ? 'tables'
          : detail.address
            ? 'delivery'
            : 'pos',
        paymentMethodLabel: detail.paymentMethod ?? t('pos.cash'),
        tableLabel: detail.tableLabel,
        customerName: detail.customerName,
        customerPhone: detail.customerPhone,
        address: detail.address,
        note,
        cutleryRequested,
        lines: detail.items.flatMap((item) =>
          receiptLinesFromOrderItem({
            name: item.name,
            quantity: item.quantity,
            lineTotal: item.unitPrice * item.quantity,
            modifiers: item.modifiers,
          })
        ),
        subtotal,
        serviceChargeAmount: detail.serviceChargeAmount,
        taxAmount: detail.taxAmount,
        discountAmount: detail.discountAmount,
        grandTotal: detail.total,
        paidAmount: detail.paymentAmount,
        paymentMode: detail.paymentMode,
        currencyCode: regional.currencyCode,
        countryCode: regional.countryCode,
      });
      if (!ok) toast.error(t('pos.toasts.couldNotOpenPrintPreview'));
    } catch (error) {
      toast.error(apiErrorMessage(error, t('pos.toasts.couldNotPrintReceipt')));
    } finally {
      setPrintBusyId(null);
    }
  };

  const handleAssign = async (order: PosCompletedOrderRow) => {
    const deliveryId = order.dispatch?.id;
    const riderId = riderChoice[order.id] || order.dispatch?.riderId || '';
    if (!deliveryId || !riderId) {
      toast.error(t('pos.sheets.completedOrders.chooseRider'));
      return;
    }
    setDeliverBusyId(order.id);
    try {
      await axios.post(
        `/api/restaurant/deliveries/${deliveryId}/assign`,
        { riderId },
        { params: branchId ? { branchId } : undefined }
      );
      toast.success(t('pos.sheets.completedOrders.riderAssigned'));
      refresh();
    } catch (error) {
      toast.error(apiErrorMessage(error, t('pos.toasts.couldNotMarkDelivered')));
    } finally {
      setDeliverBusyId(null);
    }
  };

  const handleDelivered = async (order: PosCompletedOrderRow) => {
    setDeliverBusyId(order.id);
    try {
      await axios.post(
        `${posOrderApiPath(order.id, '', order.urlId)}/deliver`
      );
      removeOrder(order.id);
      setExtraOrders((prev) => prev.filter((o) => o.id !== order.id));
      toast.success(t('pos.toasts.orderMarkedDelivered'));
      eventBus.emit('refreshRecentOrders');
    } catch (error) {
      toast.error(apiErrorMessage(error, t('pos.toasts.couldNotMarkDelivered')));
    } finally {
      setDeliverBusyId(null);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex h-full max-h-dvh w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <SheetHeader className="shrink-0 border-b px-6 py-4 text-left">
          <SheetTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5" />
            {t('pos.sheets.completedOrders.title')}
          </SheetTitle>
          <SheetDescription>
            {t('pos.sheets.completedOrders.description')}
          </SheetDescription>
        </SheetHeader>

        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-4"
        >
          {loading && displayOrders.length === 0 ? (
            <ul className="divide-y overflow-hidden rounded-xl border">
              {Array.from({ length: 5 }).map((_, i) => (
                <OrderSkeletonRow key={i} />
              ))}
            </ul>
          ) : displayOrders.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t('pos.sheets.completedOrders.noCompletedOrders')}
            </p>
          ) : (
            <ul className="divide-y rounded-xl border">
              {displayOrders.map((order) => {
                const label =
                  order.ticketNumber != null
                    ? t('pos.sheets.completedOrders.tokenNumber', { number: String(order.ticketNumber).padStart(2, '0') })
                    : order.shortOrderId;
                const printBusy = printBusyId === order.id;
                const deliverBusy = deliverBusyId === order.id;
                return (
                  <li
                    key={order.id}
                    className="flex items-start gap-3 px-4 py-3 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{label}</p>
                        <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                          {sourceLabel(order.sourceType, t)}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {new Date(order.updatedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {order.paymentMethod ? ` · ${order.paymentMethod}` : ''}
                        {order.customerName ? ` · ${order.customerName}` : ''}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t('pos.itemCount', { count: order.itemCount })}
                        {order.dispatch
                          ? order.dispatch.riderName
                            ? ` · ${t('pos.sheets.completedOrders.assignedTo', { name: order.dispatch.riderName })}`
                            : ` · ${t('pos.sheets.completedOrders.readyForRider')}`
                          : ''}
                      </p>
                      {order.dispatch && order.addressLine ? (
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {order.addressLine}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <p className="font-semibold tabular-nums">
                        {formatMoney(order.total)}
                      </p>
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          title={t('pos.sheets.recentOrders.printReceipt')}
                          disabled={printBusy || deliverBusy}
                          onClick={() => void handlePrint(order)}
                        >
                          {printBusy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Printer className="h-4 w-4" />
                          )}
                        </Button>
                        {order.dispatch ? null : (
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 gap-1"
                          disabled={printBusy || deliverBusy}
                          onClick={() => void handleDelivered(order)}
                        >
                          {deliverBusy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <PackageCheck className="h-4 w-4" />
                          )}
                          {t('pos.sheets.completedOrders.delivered')}
                        </Button>
                        )}
                      </div>
                      {order.dispatch ? (
                        riders.length === 0 ? (
                          <p className="max-w-40 text-right text-[11px] text-muted-foreground">
                            {t('pos.sheets.completedOrders.noRidersOnShift')}
                          </p>
                        ) : (
                          <div className="flex items-center gap-1">
                            <select
                              className="h-8 max-w-36 rounded-md border bg-background px-2 text-xs"
                              value={riderChoice[order.id] ?? order.dispatch.riderId ?? ''}
                              onChange={(event) =>
                                setRiderChoice((current) => ({
                                  ...current,
                                  [order.id]: event.target.value,
                                }))
                              }
                            >
                              <option value="">
                                {t('pos.sheets.completedOrders.chooseRider')}
                              </option>
                              {riders.map((rider) => (
                                <option key={rider.id} value={rider.id}>
                                  {rider.legalName}
                                </option>
                              ))}
                            </select>
                            <Button
                              type="button"
                              size="sm"
                              className="h-8"
                              disabled={printBusy || deliverBusy}
                              onClick={() => void handleAssign(order)}
                            >
                              {deliverBusy ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                t('pos.sheets.completedOrders.assignRider')
                              )}
                            </Button>
                          </div>
                        )
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {loadingMore ? (
            <p className="py-3 text-center text-xs text-muted-foreground">
              {t('pos.sheets.completedOrders.loadingMore')}
            </p>
          ) : null}
          {refreshing && displayOrders.length > 0 ? (
            <p className="py-2 text-center text-[10px] text-muted-foreground">
              {t('pos.sheets.completedOrders.updating')}
            </p>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
