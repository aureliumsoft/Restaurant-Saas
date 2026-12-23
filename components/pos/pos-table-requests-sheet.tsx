'use client';

import { useState } from 'react';
import { Bell, Loader2, Printer, Receipt } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';

import type { TableServiceRequestRow } from '@/hooks/use-table-service-requests';
import { apiErrorMessage } from '@/lib/api-error-message';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  requests: TableServiceRequestRow[];
  loading?: boolean;
  onProceed: (requestId: string) => Promise<void>;
  onPrintBill: (request: TableServiceRequestRow) => Promise<void>;
};

function formatRequestTime(iso: string, locale: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PosTableRequestsSheet({
  open,
  onOpenChange,
  requests,
  loading,
  onProceed,
  onPrintBill,
}: Props) {
  const { t, i18n } = useTranslation();
  const [busyId, setBusyId] = useState<string | null>(null);

  const proceed = async (requestId: string) => {
    setBusyId(requestId);
    try {
      await onProceed(requestId);
    } catch (error) {
      toast.error(
        apiErrorMessage(error, t('pos.sheets.tableRequests.closeFailed'))
      );
    } finally {
      setBusyId(null);
    }
  };

  const printBill = async (request: TableServiceRequestRow) => {
    setBusyId(request.id);
    try {
      await onPrintBill(request);
    } catch (error) {
      toast.error(
        apiErrorMessage(error, t('pos.sheets.tableRequests.printBillFailed'))
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex h-full max-h-dvh w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
        <SheetHeader className="shrink-0 border-b px-5 py-3.5 text-left">
          <SheetTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" />
            {t('pos.sheets.tableRequests.title')}
            {requests.length > 0 ? (
              <span className="ml-0.5 rounded-full bg-fire-500 px-2 py-0.5 text-xs font-bold text-white">
                {requests.length}
              </span>
            ) : null}
          </SheetTitle>
          <SheetDescription>
            {t('pos.sheets.tableRequests.description')}
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {loading && requests.length === 0 ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : requests.length === 0 ? (
            <p className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
              {t('pos.sheets.tableRequests.empty')}
            </p>
          ) : (
            <ul className="space-y-3">
              {requests.map((request) => {
                const isBill = request.type === 'BILL';
                return (
                  <li
                    key={request.id}
                    className="rounded-2xl border bg-card p-3 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {request.tableLabel}
                        </p>
                        <p
                          className={cn(
                            'mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
                            isBill
                              ? 'bg-violet-500/10 text-violet-700'
                              : 'bg-amber-500/10 text-amber-800'
                          )}
                        >
                          {isBill ? (
                            <Receipt className="h-3 w-3" />
                          ) : (
                            <Bell className="h-3 w-3" />
                          )}
                          {isBill
                            ? t('pos.sheets.tableRequests.bill')
                            : t('pos.sheets.tableRequests.waiter')}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatRequestTime(
                            request.createdAt,
                            i18n.resolvedLanguage ?? i18n.language
                          )}
                        </p>
                      </div>
                      {isBill ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyId === request.id}
                          onClick={() => void printBill(request)}
                        >
                          {busyId === request.id ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Printer className="mr-1.5 h-3.5 w-3.5" />
                          )}
                          {busyId === request.id
                            ? t('pos.sheets.tableRequests.printingBill')
                            : t('pos.sheets.tableRequests.printBill')}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyId === request.id}
                          onClick={() => void proceed(request.id)}
                        >
                          {busyId === request.id ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                          ) : null}
                          {busyId === request.id
                            ? t('pos.sheets.tableRequests.proceeding')
                            : t('pos.sheets.tableRequests.proceed')}
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
