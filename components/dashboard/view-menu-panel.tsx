'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';

import { MenuQrStandDialog } from '@/components/dashboard/menu-qr-stand';
import { MenuPageShell } from '@/components/dashboard/menu-manager/menu-page-shell';
import { Button } from '@/components/ui/button';
import { useBranchContext } from '@/hooks/use-branch-context';
import { useRestaurantBranding } from '@/components/layout/restaurant-branding-provider';
import { useUiLanguage } from '@/hooks/use-ui-language';
import { encodeUrlIdClient } from '@/lib/encode-url-id-client';
import { resolveBilingualText } from '@/lib/menu/bilingual-text';
import type { ViewMenuCatalog } from '@/lib/menu/view-menu';

export function ViewMenuPanel() {
  const { t } = useTranslation();
  const lang = useUiLanguage();
  const { restaurantSlug, restaurantName, logoUrl } = useRestaurantBranding();
  const { activeBranchId, branches, loading: branchLoading } = useBranchContext();
  const [catalog, setCatalog] = useState<ViewMenuCatalog | null>(null);
  const [loading, setLoading] = useState(false);
  const [origin, setOrigin] = useState('');
  const [standOpen, setStandOpen] = useState(false);
  const [branchUrlId, setBranchUrlId] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const branchName =
    branches.find((branch) => branch.id === activeBranchId)?.name ?? '';

  useEffect(() => {
    if (!activeBranchId) {
      setBranchUrlId('');
      return;
    }
    let cancelled = false;
    void encodeUrlIdClient(activeBranchId).then((encoded) => {
      if (!cancelled) setBranchUrlId(encoded);
    });
    return () => {
      cancelled = true;
    };
  }, [activeBranchId]);

  const publicBranchId = catalog?.branchUrlId || branchUrlId;
  const publicPath =
    restaurantSlug && publicBranchId
      ? `/view-menu/${encodeURIComponent(restaurantSlug)}/${encodeURIComponent(publicBranchId)}`
      : '';
  const publicUrl = origin && publicPath ? `${origin}${publicPath}` : publicPath;

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    if (!restaurantSlug || !activeBranchId) {
      setCatalog(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({
      slug: restaurantSlug,
      branchId: activeBranchId,
    });
    void fetch(`/api/public/view-menu?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('menu');
        const body = (await res.json()) as { data?: ViewMenuCatalog };
        if (!cancelled) setCatalog(body.data ?? null);
      })
      .catch(() => {
        if (!cancelled) setCatalog(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [restaurantSlug, activeBranchId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !publicUrl) return;
    void QRCode.toCanvas(canvas, publicUrl, { width: 220, margin: 1 }).catch(() => {});
  }, [publicUrl]);

  const categories = catalog?.categories ?? [];
  const productCount = useMemo(
    () => categories.reduce((sum, category) => sum + category.items.length, 0),
    [categories]
  );

  async function copyLink() {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.success(t('dashboard.viewMenu.copied'));
    } catch {
      toast.error(t('dashboard.viewMenu.copyFailed'));
    }
  }

  const displayRestaurant = resolveBilingualText(
    catalog?.restaurantName || restaurantName,
    lang
  );
  const displayBranch = resolveBilingualText(
    branchName || catalog?.branchName || '',
    lang
  );

  return (
    <MenuPageShell
      title={t('dashboard.viewMenu.title')}
      description={t('dashboard.viewMenu.description')}
      loading={branchLoading || loading}
    >
      {!restaurantSlug || !activeBranchId ? (
        <p className="text-sm text-muted-foreground">{t('dashboard.viewMenu.missingBranch')}</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <section className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {t('dashboard.viewMenu.branchLine', {
                branch: resolveBilingualText(branchName, lang) || catalog?.branchName || '',
                count: String(productCount),
              })}
            </p>
            {categories.length === 0 && !loading ? (
              <p className="text-sm text-muted-foreground">{t('dashboard.viewMenu.empty')}</p>
            ) : (
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                {categories.map((category) => (
                  <li key={category.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="font-medium">
                      {resolveBilingualText(category.name, lang)}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {t('dashboard.viewMenu.productCount', {
                        count: String(category.items.length),
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside className="h-fit space-y-3 rounded-2xl border border-border bg-card p-4">
            <h2 className="text-sm font-semibold">{t('dashboard.viewMenu.qrTitle')}</h2>
            <p className="text-xs text-muted-foreground">{t('dashboard.viewMenu.qrHint')}</p>
            <canvas ref={canvasRef} className="mx-auto rounded-lg bg-white p-2" />
            <p className="break-all text-xs text-muted-foreground">{publicUrl}</p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => void copyLink()}>
                <Copy className="mr-1 h-3.5 w-3.5" />
                {t('dashboard.viewMenu.copy')}
              </Button>
              <Button type="button" onClick={() => setStandOpen(true)}>
                <Download className="mr-1 h-3.5 w-3.5" />
                {t('dashboard.viewMenu.download')}
              </Button>
            </div>
          </aside>
        </div>
      )}
      <MenuQrStandDialog
        open={standOpen}
        onOpenChange={setStandOpen}
        url={publicUrl}
        restaurantName={displayRestaurant || restaurantName}
        branchName={displayBranch}
        logoUrl={logoUrl}
      />
    </MenuPageShell>
  );
}
