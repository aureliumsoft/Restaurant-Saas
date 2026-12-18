'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  kioskReceiptAlreadySent,
  printKioskReceipt,
} from '@/lib/kiosk-print-receipt';
import { kioskBasePath, kioskCartStorageKey, kioskCheckoutDraftKey } from '@/lib/kiosk-path';
import { IconHome } from '@tabler/icons-react';

type Props = {
  slug: string;
  branchId: string;
  orderId: string | null;
  ticketFromQuery: number | null;
  sessionId: string | null;
  token?: string | null;
  initialMethod?: string | null;
  initialPayStatus?: string | null;
  isMobile?: boolean;
};

export function KioskPaymentSuccess({
  slug,
  branchId,
  orderId,
  ticketFromQuery,
  sessionId,
  token,
  initialMethod,
  initialPayStatus,
  isMobile = false,
}: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const [ticket, setTicket] = useState<number | null>(ticketFromQuery);
  const [paymentStatus, setPaymentStatus] = useState<string>(
    initialPayStatus ?? (sessionId || token ? 'pending' : initialMethod?.toLowerCase().includes('cash') ? 'pending' : 'completed')
  );
  const [paymentMethod, setPaymentMethod] = useState<string | null>(initialMethod ?? null);
  const [trackingId, setTrackingId] = useState<string | null>(orderId);
  const [displayStatus, setDisplayStatus] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.removeItem(kioskCartStorageKey(slug, branchId));
      localStorage.removeItem(kioskCheckoutDraftKey(slug, branchId));
    } catch {
      // ignore storage errors
    }
  }, [slug, branchId]);

  useEffect(() => {
    const paymentToken = sessionId ?? token ?? null;
    if (!paymentToken) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/stripe/verify-session?token=${encodeURIComponent(paymentToken)}`
        );
        const body = (await res.json().catch(() => ({}))) as {
          status?: string;
          paid?: boolean;
        };
        if (!cancelled) {
          setPaymentStatus(body.paid ? 'completed' : body.status ?? 'pending');
          setPaymentMethod('Card');
        }
      } catch {
        if (!cancelled) setPaymentStatus('pending');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, token]);

  useEffect(() => {
    if (!orderId) return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/kiosk/order-tracking?orderId=${encodeURIComponent(orderId)}`
        );
        const body = (await res.json().catch(() => ({}))) as {
          data?: {
            shortOrderId?: string;
            ticketNumber?: number | null;
            displayStatus?: string | null;
            payment?: { status?: string; method?: string } | null;
          };
        };
        if (!cancelled && body.data) {
          setTrackingId(body.data.shortOrderId ?? orderId);
          if (body.data.ticketNumber != null) {
            setTicket(body.data.ticketNumber);
          }
          if (body.data.displayStatus) {
            setDisplayStatus(body.data.displayStatus);
          }
          if (body.data.payment?.status) {
            setPaymentStatus(body.data.payment.status);
          }
          if (body.data.payment?.method) {
            setPaymentMethod(body.data.payment.method);
          }
        }
      } catch {
        // ignore
      }
    };
    void load();
    const id = window.setInterval(() => void load(), 8000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [orderId]);

  const autoPrintedRef = useRef(false);
  const homePath = kioskBasePath(slug, branchId);
  const [printState, setPrintState] = useState<'printing' | 'ready' | 'missed'>(
    isMobile || !orderId ? 'ready' : 'printing'
  );
  const [homeInSeconds, setHomeInSeconds] = useState(10);

  const goHome = () => {
    router.replace(isMobile ? `${homePath}?Mobile=true` : homePath);
  };

  useEffect(() => {
    if (isMobile) return;
    if (!orderId || autoPrintedRef.current) return;
    if (kioskReceiptAlreadySent(orderId)) {
      setPrintState('ready');
      return;
    }
    autoPrintedRef.current = true;
    const cap = window.setTimeout(() => {
      setPrintState((current) => (current === 'printing' ? 'ready' : current));
    }, 900);
    void printKioskReceipt({ slug, branchId, orderId }).then((ok) => {
      window.clearTimeout(cap);
      setPrintState(ok ? 'ready' : 'missed');
    });
    return () => window.clearTimeout(cap);
  }, [orderId, slug, branchId, isMobile]);

  useEffect(() => {
    if (isMobile || printState === 'printing') return;
    setHomeInSeconds(10);
    const startedAt = Date.now();
    let left = false;
    const tick = window.setInterval(() => {
      const remaining = Math.max(
        0,
        10 - Math.floor((Date.now() - startedAt) / 1000)
      );
      setHomeInSeconds(remaining);
      if (remaining <= 0 && !left) {
        left = true;
        window.clearInterval(tick);
        goHome();
      }
    }, 250);
    return () => window.clearInterval(tick);
  }, [homePath, isMobile, printState]);

  const isCash = (paymentMethod ?? '').toLowerCase().includes('cash');
  const isPending =
    paymentStatus.toLowerCase() === 'pending' ||
    paymentStatus.toLowerCase() === 'pedding';
  const isCashPending = isCash && isPending;

  return (
    <div className="min-h-screen bg-[#f8fafc] px-4 py-10 text-[#0f172a]">
      <div className="mx-auto max-w-xl">
        <Card className="border border-[#e2e8f0] bg-white text-[#0f172a] shadow-sm dark:border-[#e2e8f0] dark:bg-white dark:text-[#0f172a] dark:shadow-sm">
          <CardHeader>
            <CardTitle className="text-2xl text-[#0f172a] dark:text-[#0f172a]">
              {t('kioskOrderConfirmed')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-2xl bg-[#fff7ed] px-4 py-5 text-center">
              <p className="text-2xl font-extrabold text-[#9a3412]">
                {printState === 'printing'
                  ? t('kioskPrintingReceipt')
                  : printState === 'missed'
                    ? t('kioskReceiptNotPrinted')
                    : t('kioskTakeReceipt')}
              </p>
              <p className="mt-2 text-base text-[#9a3412]">
                {printState === 'printing'
                  ? t('kioskPrintingReceiptHint')
                  : printState === 'missed'
                    ? t('kioskReceiptNotPrintedHint')
                    : t('kioskReturningHome', { seconds: homeInSeconds })}
              </p>
              {printState === 'missed' ? (
                <p className="mt-2 text-sm text-[#9a3412]">
                  {t('kioskReturningHome', { seconds: homeInSeconds })}
                </p>
              ) : null}
            </div>
            <div className="rounded-lg border border-[#e2e8f0] bg-white p-4 text-center dark:border-[#e2e8f0] dark:bg-white">
              <p className="text-xs text-[#64748b] dark:text-[#64748b]">
                {t('ticketNumber')}
              </p>
              <p className="text-4xl font-bold tabular-nums text-[#0f172a] dark:text-[#0f172a]">
                {ticket != null ? `#${ticket}` : '—'}
              </p>
            </div>
            <div className="text-sm text-[#0f172a] dark:text-[#0f172a]">
              <p>
                <strong>{t('trackingId')}:</strong> {trackingId ?? '—'}
              </p>
              <div className="mt-1 flex items-center gap-2">
                <strong>{t('paymentColon')}</strong>
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
                    isCashPending
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {isCashPending
                    ? t('cashAtCounterPending')
                    : t('paid')}
                </span>
              </div>
              {displayStatus ? (
                <div className="mt-1 flex items-center gap-2">
                  <strong>{t('orderStatusColon')}</strong>
                  <span className="inline-flex items-center rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-900">
                    {displayStatus === 'preparing'
                      ? t('kiosk.tableHub.statusPreparing')
                      : displayStatus === 'ready'
                        ? t('kiosk.tableHub.statusReady')
                        : displayStatus === 'served'
                          ? t('kiosk.tableHub.statusServed')
                          : displayStatus === 'canceled'
                            ? t('kiosk.tableHub.statusCanceled')
                            : t('kiosk.tableHub.statusHeld')}
                  </span>
                </div>
              ) : null}
              {isCashPending ? (
                <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <p className="font-semibold">{t('cashPaymentRequired')}</p>
                  <p className="mt-0.5 text-amber-700">
                    {t('cashPaymentRequiredHint')}
                  </p>
                </div>
              ) : null}
            </div>
            {!isMobile && printState === 'missed' && orderId ? (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => {
                  setPrintState('printing');
                  void printKioskReceipt({ slug, branchId, orderId }).then((ok) => {
                    setPrintState(ok ? 'ready' : 'missed');
                  });
                }}
              >
                {t('kioskPrintReceiptAgain')}
              </Button>
            ) : null}
            <div className="flex gap-2">
              <Button
                type="button"
                className="w-full bg-primary text-white hover:bg-primary/90 dark:bg-primary dark:text-white dark:hover:bg-primary/90"
                onClick={goHome}
              >
                <IconHome className="w-4 h-4 mr-2" />
                {t('backToHome')}
                {printState !== 'printing' && homeInSeconds > 0
                  ? ` (${homeInSeconds})`
                  : ''}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
