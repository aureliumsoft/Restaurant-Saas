'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';

import { APPS_FLOW_ICONS } from '@/components/dashboard/apps-flow/apps-flow-icons';
import type { AppsFlowStep } from '@/lib/dashboard/apps-flow-config';
import { cn } from '@/lib/utils';

const STEP_MS = 2200;

export function AppsFlowStepper({
  steps,
  flowKey,
}: {
  steps: AppsFlowStep[];
  /** Remount / reset when the flow definition changes. */
  flowKey: string;
}) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    setActiveIndex(0);
  }, [flowKey]);

  useEffect(() => {
    const onVisibility = () => setTabVisible(document.visibilityState === 'visible');
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (reduceMotion || !tabVisible || steps.length <= 1) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % steps.length);
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [reduceMotion, tabVisible, steps.length, flowKey]);

  if (steps.length === 0) return null;

  const active = steps[Math.min(activeIndex, steps.length - 1)]!;
  const ActiveIcon = APPS_FLOW_ICONS[active.icon];

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl border border-border bg-muted/30 p-4 sm:p-5">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${flowKey}-${active.id}`}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.28 }}
            className="flex items-start gap-4"
          >
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <ActiveIcon className="h-6 w-6" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t('dashboard.apps.flowStepOf', {
                  current: activeIndex + 1,
                  total: steps.length,
                  defaultValue: `Step ${activeIndex + 1} of ${steps.length}`,
                })}
              </p>
              <h3 className="mt-1 text-base font-semibold tracking-tight sm:text-lg">
                {t(active.titleKey)}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {t(active.captionKey)}
              </p>
            </div>
          </motion.div>
        </AnimatePresence>

        {!reduceMotion ? (
          <div className="mt-4 h-1 overflow-hidden rounded-full bg-border">
            <motion.div
              key={`progress-${flowKey}-${active.id}`}
              className="h-full rounded-full bg-primary"
              initial={{ width: '0%' }}
              animate={{ width: '100%' }}
              transition={{ duration: STEP_MS / 1000, ease: 'linear' }}
            />
          </div>
        ) : null}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {steps.map((step, index) => {
          const Icon = APPS_FLOW_ICONS[step.icon];
          const isActive = index === activeIndex;
          return (
            <div key={step.id} className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveIndex(index)}
                className={cn(
                  'inline-flex min-w-[9.5rem] max-w-[11rem] flex-col gap-1 rounded-xl border px-3 py-2 text-left transition',
                  isActive
                    ? 'border-primary bg-primary/5 shadow-sm'
                    : 'border-border bg-card hover:bg-muted/40'
                )}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <Icon
                    className={cn(
                      'h-3.5 w-3.5',
                      isActive ? 'text-primary' : 'text-muted-foreground'
                    )}
                    aria-hidden
                  />
                  <span className="truncate">{t(step.titleKey)}</span>
                </span>
                <span className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                  {t(step.captionKey)}
                </span>
              </button>
              {index < steps.length - 1 ? (
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-muted-foreground/50"
                  aria-hidden
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
