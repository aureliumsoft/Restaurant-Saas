'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  kioskTableAbsoluteUrl,
  kioskTableDeepLink,
} from '@/lib/kiosk-path';
import { encodeUrlIdsClient } from '@/lib/encode-url-id-client';
import {
  qrOrderTableAbsoluteUrl,
  qrOrderTableDeepLink,
} from '@/lib/qr-order-path';
import { cn } from '@/lib/utils';

export async function downloadTableQrPng(url: string, tableName: string) {
  const qrSize = 280;
  const padding = 24;
  const labelHeight = 48;
  const canvas = document.createElement('canvas');
  canvas.width = qrSize + padding * 2;
  canvas.height = qrSize + padding * 2 + labelHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create canvas');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, url, { width: qrSize, margin: 1 });
  ctx.drawImage(qrCanvas, padding, padding);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    tableName,
    canvas.width / 2,
    qrSize + padding + labelHeight / 2
  );

  const safeName = tableName.replace(/[^\w\s-]+/g, '').trim() || 'table';
  const link = document.createElement('a');
  link.download = `${safeName.replace(/\s+/g, '-')}-qr.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function useTableQrUrl(
  slug: string,
  branchId: string,
  tableId: string,
  mobile: boolean
) {
  const [origin, setOrigin] = useState('');
  const [branchUrlId, setBranchUrlId] = useState('');
  const [tableUrlId, setTableUrlId] = useState('');
  useEffect(() => {
    setOrigin(typeof window !== 'undefined' ? window.location.origin : '');
  }, []);
  useEffect(() => {
    if (!branchId || !tableId) {
      setBranchUrlId('');
      setTableUrlId('');
      return;
    }
    let cancelled = false;
    void encodeUrlIdsClient([branchId, tableId]).then(([encodedBranch, encodedTable]) => {
      if (cancelled) return;
      setBranchUrlId(encodedBranch ?? '');
      setTableUrlId(encodedTable ?? '');
    });
    return () => {
      cancelled = true;
    };
  }, [branchId, tableId]);

  const idsReady = Boolean(branchUrlId && tableUrlId);
  const path = !idsReady
    ? ''
    : mobile
      ? qrOrderTableDeepLink(slug, branchId, tableId, { branchUrlId, tableUrlId })
      : kioskTableDeepLink(slug, branchId, tableId, {
          mobile: false,
          branchUrlId,
          tableUrlId,
        });
  const absoluteUrl =
    origin.length > 0 && path
      ? mobile
        ? qrOrderTableAbsoluteUrl(origin, slug, branchId, tableId, {
            branchUrlId,
            tableUrlId,
          })
        : kioskTableAbsoluteUrl(origin, slug, branchId, tableId, {
            mobile: false,
            branchUrlId,
            tableUrlId,
          })
      : path;

  return { path, absoluteUrl };
}

function QrCanvas({
  url,
  size = 200,
  className,
}: {
  url: string;
  size?: number;
  className?: string;
}) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !url) return;
    void QRCode.toCanvas(canvas, url, { width: size, margin: 1 }).catch(() => {
      // ignore render errors
    });
  }, [url, size]);

  return (
    <canvas
      ref={canvasRef}
      aria-label={t('dashboard.tables.qrAriaCanvas')}
      className={cn('rounded-lg border border-border bg-white p-2', className)}
    />
  );
}

export function TableQrCard({
  tableName,
  tableId,
  slug,
  branchId,
  mobile = true,
  size = 160,
  className,
}: {
  tableName: string;
  tableId: string;
  slug: string;
  branchId: string;
  mobile?: boolean;
  size?: number;
  className?: string;
}) {
  const { absoluteUrl } = useTableQrUrl(slug, branchId, tableId, mobile);

  return (
    <div
      className={cn(
        'flex flex-col items-center gap-2 rounded-xl border border-border bg-card p-4 shadow-sm',
        className
      )}
    >
      <QrCanvas url={absoluteUrl} size={size} />
      <p className="line-clamp-2 text-center text-sm font-semibold leading-snug">
        {tableName}
      </p>
    </div>
  );
}

export function TableQrDialog({
  open,
  onOpenChange,
  table,
  slug,
  branchId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  table: { id: string; name: string } | null;
  slug: string;
  branchId: string;
}) {
  const { t } = useTranslation();
  const [mobile, setMobile] = useState(true);
  const tableId = table?.id ?? '';
  const tableName = table?.name ?? '';
  const { absoluteUrl, path } = useTableQrUrl(
    slug,
    branchId,
    tableId,
    mobile
  );

  const copyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(absoluteUrl);
      toast.success(t('dashboard.tables.qrCopied'));
    } catch {
      toast.error(t('dashboard.tables.qrCopyFailed'));
    }
  }, [absoluteUrl, t]);

  const download = useCallback(async () => {
    if (!tableName) return;
    try {
      await downloadTableQrPng(absoluteUrl, tableName);
      toast.success(t('dashboard.tables.qrDownloaded'));
    } catch {
      toast.error(t('dashboard.tables.qrDownloadFailed'));
    }
  }, [absoluteUrl, tableName, t]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {table
              ? t('dashboard.tables.qrDialogWithName', { name: table.name })
              : t('dashboard.tables.qrDialogFallback')}
          </DialogTitle>
        </DialogHeader>

        {table ? (
          <div className="space-y-4">
            <Tabs
              value={mobile ? 'mobile' : 'kiosk'}
              onValueChange={(v) => setMobile(v === 'mobile')}
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="mobile">{t('dashboard.tables.qrMobileScan')}</TabsTrigger>
                <TabsTrigger value="kiosk">{t('dashboard.tables.qrFixedKiosk')}</TabsTrigger>
              </TabsList>
              <TabsContent value="mobile" className="mt-4 space-y-3">
                <p className="text-xs text-muted-foreground">
                  {t('dashboard.tables.qrMobileHint')}
                </p>
              </TabsContent>
              <TabsContent value="kiosk" className="mt-4 space-y-3">
                <p className="text-xs text-muted-foreground">
                  {t('dashboard.tables.qrKioskHint')}
                </p>
              </TabsContent>
            </Tabs>

            <div className="flex flex-col items-center gap-2 rounded-xl border bg-muted/30 p-4">
              <QrCanvas url={absoluteUrl} size={220} />
              <p className="text-center text-base font-semibold">{tableName}</p>
            </div>

            <p className="break-all text-xs text-muted-foreground">{path}</p>
          </div>
        ) : null}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={() => void copyLink()}>
            <Copy className="mr-2 h-4 w-4" />
            {t('dashboard.tables.qrCopyLink')}
          </Button>
          <Button type="button" onClick={() => void download()}>
            <Download className="mr-2 h-4 w-4" />
            {t('dashboard.tables.qrDownloadButton')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
