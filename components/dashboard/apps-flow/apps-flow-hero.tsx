'use client';

import { useTranslation } from 'react-i18next';
import { LayoutGrid, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

import { AppsFlowStepper } from '@/components/dashboard/apps-flow/apps-flow-stepper';
import { Button } from '@/components/ui/button';
import { resolveAppsFlow } from '@/lib/dashboard/apps-flow-config';
import { dashboardModuleTitleKey } from '@/lib/dashboard-nav-i18n';

export function AppsFlowHero({
  moduleKey,
  onClear,
}: {
  moduleKey: string | null;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const flow = resolveAppsFlow(moduleKey);
  const flowKey = moduleKey ?? 'system';
  const moduleTitle = moduleKey
    ? t(dashboardModuleTitleKey(moduleKey))
    : null;

  return (
    <section
      id="apps-flow-hero"
      className="scroll-mt-20 space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5"
      aria-label={t(flow.titleKey)}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden />
            {moduleKey
              ? t('dashboard.apps.flowPreview', {
                  defaultValue: 'Module flow',
                })
              : t('dashboard.apps.flowSystemLabel', {
                  defaultValue: 'System flow',
                })}
          </p>
          <AnimatePresence mode="wait">
            <motion.div
              key={flowKey}
              initial={reduceMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.2 }}
            >
              <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
                {moduleTitle
                  ? t('dashboard.apps.flowModuleHeading', {
                      module: moduleTitle,
                      defaultValue: `${moduleTitle} flow`,
                    })
                  : t(flow.titleKey)}
              </h2>
              <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">
                {t(flow.subtitleKey)}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>
        {moduleKey ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-xl"
            onClick={onClear}
          >
            <X className="mr-1.5 h-3.5 w-3.5" aria-hidden />
            {t('dashboard.apps.flowClear', {
              defaultValue: 'Show system flow',
            })}
          </Button>
        ) : null}
      </div>

      <AppsFlowStepper key={flowKey} steps={flow.steps} flowKey={flowKey} />
    </section>
  );
}
