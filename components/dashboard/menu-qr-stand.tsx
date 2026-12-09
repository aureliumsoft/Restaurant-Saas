'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download } from 'lucide-react';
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

/** 5in × 7in at 300 DPI — standard table-tent insert. */
const PRINT_W = 1500;
const PRINT_H = 2100;

type StandCopy = {
  eyebrow: string;
  headline: string;
  scanHint: string;
  step1: string;
  step2: string;
  step3: string;
  footer: string;
  poweredBy: string;
};

type StandInput = StandCopy & {
  url: string;
  restaurantName: string;
  branchName: string;
  logoUrl?: string | null;
};

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  size: number,
  weight: string
) {
  let next = size;
  while (next > 36) {
    ctx.font = `${weight} ${next}px "Segoe UI", system-ui, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) return next;
    next -= 2;
  }
  return next;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

export async function drawMenuStandCard(
  canvas: HTMLCanvasElement,
  input: StandInput
) {
  canvas.width = PRINT_W;
  canvas.height = PRINT_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');

  const paper = ctx.createLinearGradient(0, 0, 0, PRINT_H);
  paper.addColorStop(0, '#fff8f4');
  paper.addColorStop(1, '#f6ebe3');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, PRINT_W, PRINT_H);

  ctx.fillStyle = '#f05a20';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(PRINT_W, 0);
  ctx.lineTo(PRINT_W, 560);
  ctx.quadraticCurveTo(PRINT_W / 2, 720, 0, 560);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.arc(1280, 80, 180, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(160, 480, 90, 0, Math.PI * 2);
  ctx.fill();

  const logo = input.logoUrl ? await loadImage(input.logoUrl) : null;
  if (logo) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(750, 168, 72, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(logo, 678, 96, 144, 144);
    ctx.restore();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(750, 168, 72, 0, Math.PI * 2);
    ctx.stroke();
  }

  const nameY = logo ? 300 : 230;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillText(input.eyebrow.toUpperCase(), PRINT_W / 2, nameY - 70);
  ctx.fillStyle = '#ffffff';
  const nameSize = fitFont(ctx, input.restaurantName, 1240, 84, '700');
  ctx.font = `700 ${nameSize}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText(input.restaurantName, PRINT_W / 2, nameY);

  ctx.font = '600 36px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(input.branchName, PRINT_W / 2, nameY + 78);

  const cardX = 150;
  const cardY = 620;
  const cardW = 1200;
  const cardH = 1080;
  ctx.shadowColor = 'rgba(80, 28, 8, 0.16)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, cardX, cardY, cardW, cardH, 48);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, input.url, {
    width: 760,
    margin: 1,
    color: { dark: '#1c120c', light: '#ffffff' },
    errorCorrectionLevel: 'H',
  });
  const qrX = (PRINT_W - 760) / 2;
  const qrY = cardY + 70;
  ctx.drawImage(qrCanvas, qrX, qrY);

  ctx.fillStyle = '#1c120c';
  ctx.font = '700 54px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(input.headline, PRINT_W / 2, cardY + 900);
  ctx.fillStyle = '#8a7568';
  ctx.font = '500 32px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(input.scanHint, PRINT_W / 2, cardY + 970);

  const steps = [input.step1, input.step2, input.step3];
  const stepY = 1800;
  steps.forEach((label, index) => {
    const cx = 330 + index * 420;
    ctx.fillStyle = '#f05a20';
    ctx.beginPath();
    ctx.arc(cx, stepY, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 32px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(String(index + 1), cx, stepY + 1);
    ctx.fillStyle = '#3f2d24';
    const stepSize = fitFont(ctx, label, 340, 30, '600');
    ctx.font = `600 ${stepSize}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(label, cx, stepY + 78);
  });

  ctx.fillStyle = '#8a7568';
  ctx.font = '600 26px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(input.footer, PRINT_W / 2, 1948);

  const bandY = 1984;
  ctx.fillStyle = '#f05a20';
  ctx.fillRect(0, bandY, PRINT_W, PRINT_H - bandY);
  ctx.fillStyle = '#ffffff';
  const brandSize = fitFont(ctx, input.poweredBy, 1320, 56, '800');
  ctx.font = `800 ${brandSize}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText(input.poweredBy, PRINT_W / 2, bandY + 62);
}

export function MenuQrStandDialog({
  open,
  onOpenChange,
  url,
  restaurantName,
  branchName,
  logoUrl,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  url: string;
  restaurantName: string;
  branchName: string;
  logoUrl?: string | null;
}) {
  const { t } = useTranslation();
  const [qrSrc, setQrSrc] = useState('');

  const copy: StandCopy = {
    eyebrow: t('dashboard.viewMenu.standEyebrow'),
    headline: t('dashboard.viewMenu.standHeadline'),
    scanHint: t('dashboard.viewMenu.standScanHint'),
    step1: t('dashboard.viewMenu.standStep1'),
    step2: t('dashboard.viewMenu.standStep2'),
    step3: t('dashboard.viewMenu.standStep3'),
    footer: t('dashboard.viewMenu.standFooter'),
    poweredBy: t('dashboard.viewMenu.poweredBy'),
  };

  useEffect(() => {
    if (!open || !url) {
      setQrSrc('');
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(url, {
      width: 640,
      margin: 1,
      color: { dark: '#1c120c', light: '#ffffff' },
      errorCorrectionLevel: 'H',
    })
      .then((src) => {
        if (!cancelled) setQrSrc(src);
      })
      .catch(() => {
        if (!cancelled) setQrSrc('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, url]);

  async function downloadJpg() {
    if (!url) return;
    const canvas = document.createElement('canvas');
    try {
      await drawMenuStandCard(canvas, {
        ...copy,
        url,
        restaurantName,
        branchName,
        logoUrl,
      });
      const link = document.createElement('a');
      const safe = (restaurantName || 'menu').replace(/[^\w\s-]+/g, '').trim() || 'menu';
      link.download = `${safe.replace(/\s+/g, '-').toLowerCase()}-menu-stand.jpg`;
      link.href = canvas.toDataURL('image/jpeg', 0.92);
      link.click();
      toast.success(t('dashboard.viewMenu.standDownloaded'));
    } catch {
      toast.error(t('dashboard.viewMenu.copyFailed'));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('dashboard.viewMenu.standTitle')}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">{t('dashboard.viewMenu.standSize')}</p>
        <div className="flex justify-center rounded-2xl bg-muted/40 p-4">
          <article className="w-[240px] overflow-hidden rounded-md bg-[#fff8f4] text-[#1c120c] shadow-md">
            <div className="bg-[#f05a20] px-4 pb-8 pt-5 text-center text-white">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoUrl}
                  alt=""
                  className="mx-auto mb-2 h-10 w-10 rounded-full bg-white object-cover"
                />
              ) : null}
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/90">
                {copy.eyebrow}
              </p>
              <h3 className="mt-1 text-lg font-bold leading-tight">{restaurantName}</h3>
              {branchName ? (
                <p className="mt-1 text-xs text-white/90">{branchName}</p>
              ) : null}
            </div>
            <div className="-mt-4 rounded-t-2xl bg-white px-4 pb-4 pt-4 text-center">
              {qrSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrSrc} alt="" className="mx-auto h-36 w-36" />
              ) : (
                <div className="mx-auto h-36 w-36 animate-pulse rounded bg-zinc-100" />
              )}
              <p className="mt-2 text-sm font-bold">{copy.headline}</p>
              <p className="mt-1 text-[11px] text-[#8a7568]">{copy.scanHint}</p>
            </div>
            <ol className="grid grid-cols-3 gap-1 px-2 pb-3 text-center text-[10px] font-semibold">
              {[copy.step1, copy.step2, copy.step3].map((label, index) => (
                <li key={label}>
                  <span className="mx-auto mb-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#f05a20] text-[10px] text-white">
                    {index + 1}
                  </span>
                  {label}
                </li>
              ))}
            </ol>
            <p className="px-3 pb-2 text-center text-[10px] text-[#8a7568]">{copy.footer}</p>
            <p className="bg-[#f05a20] px-3 py-2.5 text-center text-sm font-extrabold tracking-wide text-white">
              {copy.poweredBy}
            </p>
          </article>
        </div>
        <DialogFooter>
          <Button type="button" onClick={() => void downloadJpg()} disabled={!qrSrc}>
            <Download className="mr-2 h-4 w-4" />
            {t('dashboard.viewMenu.standDownload')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
