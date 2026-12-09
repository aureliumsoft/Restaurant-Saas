import {
  SubscriptionPlan,
  SubscriptionStatus,
  type RestaurantSubscription,
  type SubscriptionCatalog,
} from '@prisma/client';

import { db } from '@/lib/db';
import { isPayPalNetworkError } from '@/lib/paypal-network';
import { isPayPalConfigured } from '@/lib/paypal-server';
import {
  cancelPayPalSubscription,
  listPayPalSubscriptionTransactions,
  refundPayPalSale,
} from '@/lib/paypal-subscriptions';
import type { BillingInterval } from '@/lib/subscription-catalog-pricing';
import { isPeriodExpired } from '@/lib/subscription-period';

export type YearlyRefundPreview = {
  monthsRemaining: number;
  refundAmount: number;
  currency: string;
  paidAmount: number;
  periodStart: Date | null;
  periodEnd: Date | null;
  paypalTransactionId: string | null;
  /** Access / month-cycle end used for the 15-day refund window. */
  accessEndsAt: Date | null;
  /** Deadline: accessEndsAt + 15 days. */
  expectedRefundBy: Date;
};

const REFUND_PROCESS_DAYS_AFTER_PERIOD_END = 15;

/** Refunds are processed within 15 days after the current month cycle ends. */
export function expectedRefundByDate(accessEndsAt: Date | null, now = new Date()): Date {
  const base = accessEndsAt ?? endOfCurrentCalendarMonth(now);
  const d = new Date(base);
  d.setDate(d.getDate() + REFUND_PROCESS_DAYS_AFTER_PERIOD_END);
  d.setHours(23, 59, 59, 999);
  return d;
}

export function endOfCurrentCalendarMonth(now = new Date()): Date {
  return new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
    23,
    59,
    59,
    999
  );
}

export function resolveBillingInterval(
  sub: Pick<RestaurantSubscription, 'billingInterval' | 'paypalPlanId'>,
  catalog: Pick<SubscriptionCatalog, 'paypalYearlyPlanId'> | null
): BillingInterval {
  const stored = String(sub.billingInterval ?? '').toLowerCase();
  if (stored === 'yearly' || stored === 'monthly') {
    return stored;
  }
  if (
    catalog?.paypalYearlyPlanId &&
    sub.paypalPlanId &&
    sub.paypalPlanId === catalog.paypalYearlyPlanId
  ) {
    return 'yearly';
  }
  return 'monthly';
}

/** Full calendar months strictly after `now`'s month through `periodEnd`'s month (inclusive of periodEnd month). */
export function countRemainingFullMonthsAfterCurrent(
  now: Date,
  periodEnd: Date | null
): number {
  if (!periodEnd || periodEnd.getTime() <= now.getTime()) return 0;
  const startYear = now.getFullYear();
  const startMonth = now.getMonth();
  const endYear = periodEnd.getFullYear();
  const endMonth = periodEnd.getMonth();
  // Months from the month after current through periodEnd month inclusive.
  const remaining =
    (endYear - startYear) * 12 + (endMonth - startMonth);
  return Math.max(0, remaining);
}

export function computeYearlyRefund(opts: {
  paidAmount: number;
  periodStart: Date | null;
  periodEnd: Date | null;
  now?: Date;
}): { monthsRemaining: number; refundAmount: number } {
  const now = opts.now ?? new Date();
  const monthsRemaining = countRemainingFullMonthsAfterCurrent(
    now,
    opts.periodEnd
  );
  if (monthsRemaining <= 0 || opts.paidAmount <= 0) {
    return { monthsRemaining: 0, refundAmount: 0 };
  }

  // Prefer 12-month year; fall back to period length in months if shorter.
  let yearMonths = 12;
  if (opts.periodStart && opts.periodEnd) {
    const span =
      (opts.periodEnd.getFullYear() - opts.periodStart.getFullYear()) * 12 +
      (opts.periodEnd.getMonth() - opts.periodStart.getMonth()) +
      1;
    if (span > 0 && span <= 12) yearMonths = span;
  }

  const refundAmount =
    Math.round(((opts.paidAmount * monthsRemaining) / yearMonths) * 100) / 100;
  return { monthsRemaining, refundAmount };
}

export function canCancelSubscription(
  sub: RestaurantSubscription | null,
  opts?: { allowAdmin?: boolean }
): boolean {
  if (!sub) return false;
  if (
    sub.plan === SubscriptionPlan.FREE ||
    sub.plan === SubscriptionPlan.ESSENTIAL
  ) {
    return false;
  }
  if (sub.cancelRequestedAt) return false;
  if (
    sub.status !== SubscriptionStatus.ACTIVE &&
    sub.status !== SubscriptionStatus.PAST_DUE
  ) {
    return false;
  }
  if (!opts?.allowAdmin && isPeriodExpired(sub.currentPeriodEnd)) return false;
  return true;
}

export async function buildYearlyRefundPreview(
  restaurantId: string
): Promise<YearlyRefundPreview | null> {
  const sub = await db.restaurantSubscription.findUnique({
    where: { restaurantId },
  });
  if (!sub) return null;

  const catalog = await db.subscriptionCatalog.findUnique({
    where: { plan: sub.plan },
  });
  const interval = resolveBillingInterval(sub, catalog);
  if (interval !== 'yearly') return null;
  if (sub.refundedAt) return null;
  if (sub.refundRequestedAt) return null;
  if (!sub.cancelRequestedAt && sub.autoRenew !== false) return null;

  const payment = await db.subscriptionPayment.findFirst({
    where: { restaurantId },
    orderBy: { paidAt: 'desc' },
  });
  if (!payment || payment.amount <= 0) return null;

  let paypalTransactionId =
    payment.paypalTransactionId ??
    payment.notes?.match(/^paypal_sub_txn:(.+)$/)?.[1] ??
    null;

  if (!paypalTransactionId && sub.paypalSubscriptionId && isPayPalConfigured()) {
    try {
      const from = payment.periodStart
        ? new Date(payment.periodStart.getTime() - 24 * 60 * 60 * 1000)
        : new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
      const txns = await listPayPalSubscriptionTransactions(
        sub.paypalSubscriptionId,
        from
      );
      const completed = txns.find((t) => t.status === 'COMPLETED');
      paypalTransactionId = completed?.id ?? null;
    } catch {
      // leave null
    }
  }

  const accessEndsAt = sub.currentPeriodEnd;
  const periodEndForMath = payment.periodEnd ?? sub.currentPeriodEnd;
  const { monthsRemaining, refundAmount } = computeYearlyRefund({
    paidAmount: Number(payment.amount),
    periodStart: payment.periodStart,
    // Use original paid year end for unused months when available.
    periodEnd: periodEndForMath,
  });

  if (monthsRemaining <= 0 || refundAmount <= 0) return null;

  return {
    monthsRemaining,
    refundAmount,
    currency: (payment.currency || 'EUR').toUpperCase(),
    paidAmount: Number(payment.amount),
    periodStart: payment.periodStart,
    periodEnd: periodEndForMath,
    paypalTransactionId,
    accessEndsAt,
    expectedRefundBy: expectedRefundByDate(accessEndsAt),
  };
}

export function canRefundFromPreview(
  preview: YearlyRefundPreview | null
): boolean {
  // Show after cancel for yearly with unused months — PayPal txn optional (admin email request).
  return Boolean(
    preview && preview.monthsRemaining > 0 && preview.refundAmount > 0
  );
}

export async function cancelRestaurantSubscription(
  restaurantId: string,
  opts?: { source?: 'owner' | 'admin' }
): Promise<{
  subscription: RestaurantSubscription;
  paypalMessage: string | null;
  accessEndsAt: Date;
}> {
  const source = opts?.source ?? 'owner';
  const sub = await db.restaurantSubscription.findUnique({
    where: { restaurantId },
  });
  if (!sub) throw new Error('No subscription found');
  if (!canCancelSubscription(sub, { allowAdmin: source === 'admin' })) {
    throw new Error('Subscription cannot be canceled');
  }

  const monthEnd = endOfCurrentCalendarMonth();
  const paidEnd = sub.currentPeriodEnd;
  const accessEndsAt =
    paidEnd && paidEnd.getTime() < monthEnd.getTime() ? paidEnd : monthEnd;

  let paypalMessage: string | null = null;
  const paypalReason =
    source === 'admin'
      ? 'Canceled by platform administrator'
      : 'Canceled by restaurant owner from billing settings';

  if (sub.paypalSubscriptionId && isPayPalConfigured()) {
    try {
      await cancelPayPalSubscription(sub.paypalSubscriptionId, paypalReason);
      paypalMessage =
        'PayPal subscription canceled. Access continues until the end of this month.';
    } catch (e) {
      if (isPayPalNetworkError(e)) {
        paypalMessage =
          'Cancel saved locally. PayPal could not be reached — renewal will stop when synced.';
      } else {
        console.warn('PayPal cancel failed:', e);
        paypalMessage =
          'Cancel saved. PayPal cancel may need a refresh if the subscription is still active.';
      }
    }
  } else {
    paypalMessage =
      'Subscription canceled. Access continues until the end of this month.';
  }

  const subscription = await db.restaurantSubscription.update({
    where: { restaurantId },
    data: {
      autoRenew: false,
      cancelRequestedAt: new Date(),
      currentPeriodEnd: accessEndsAt,
      adminPeriodEndAt: null,
      // Keep ACTIVE so access gate allows until period end.
      status:
        sub.status === SubscriptionStatus.PAST_DUE
          ? SubscriptionStatus.ACTIVE
          : sub.status,
    },
  });

  return { subscription, paypalMessage, accessEndsAt };
}

export async function refundYearlySubscription(
  restaurantId: string,
  opts?: {
    restaurantName?: string;
    ownerEmail?: string | null;
    adminRecipients?: string[];
  }
): Promise<{
  subscription: RestaurantSubscription;
  refundAmount: number;
  currency: string;
  monthsRemaining: number;
  expectedRefundBy: Date;
  accessEndsAt: Date | null;
  paypalRefundId: string | null;
  emailSent: boolean;
}> {
  const sub = await db.restaurantSubscription.findUnique({
    where: { restaurantId },
  });
  if (!sub) throw new Error('No subscription found');
  if (sub.refundedAt) throw new Error('Already refunded');
  if (sub.refundRequestedAt) throw new Error('Refund already requested');

  const preview = await buildYearlyRefundPreview(restaurantId);
  if (!preview || !canRefundFromPreview(preview)) {
    throw new Error('Refund is not available for this subscription');
  }

  let paypalRefundId: string | null = null;
  // Best-effort PayPal refund when a sale/txn id exists; request still succeeds via admin email.
  if (preview.paypalTransactionId && isPayPalConfigured()) {
    try {
      const result = await refundPayPalSale({
        transactionId: preview.paypalTransactionId,
        amount: preview.refundAmount,
        currency: preview.currency,
        note: `Yearly subscription unused months (${preview.monthsRemaining})`,
      });
      paypalRefundId = result.id;
    } catch (e) {
      console.warn('PayPal refund at request time failed (admin will process):', e);
    }
  }

  const subscription = await db.restaurantSubscription.update({
    where: { restaurantId },
    data: {
      refundRequestedAt: new Date(),
      refundAmount: preview.refundAmount,
      refundCurrency: preview.currency,
      ...(paypalRefundId
        ? { refundedAt: new Date() }
        : {}),
    },
  });

  const latest = await db.subscriptionPayment.findFirst({
    where: { restaurantId },
    orderBy: { paidAt: 'desc' },
    select: { id: true, notes: true },
  });
  if (latest) {
    const note = `[refund_requested ${preview.refundAmount} ${preview.currency} by=${preview.expectedRefundBy.toISOString().slice(0, 10)}${preview.paypalTransactionId ? ` txn=${preview.paypalTransactionId}` : ''}${paypalRefundId ? ` refund=${paypalRefundId}` : ''}]`;
    await db.subscriptionPayment.update({
      where: { id: latest.id },
      data: {
        notes: latest.notes ? `${latest.notes} ${note}` : note,
        paypalTransactionId:
          preview.paypalTransactionId ?? undefined,
      },
    });
  }

  let emailSent = false;
  const recipients = opts?.adminRecipients ?? [];
  if (recipients.length > 0) {
    const { sendSubscriptionRefundRequestEmail } = await import(
      '@/lib/email/subscription-refund-request'
    );
    const mailed = await sendSubscriptionRefundRequestEmail({
      to: recipients,
      restaurantName: opts?.restaurantName ?? restaurantId,
      restaurantId,
      ownerEmail: opts?.ownerEmail ?? null,
      plan: sub.plan,
      billingInterval: 'yearly',
      refundAmount: preview.refundAmount,
      currency: preview.currency,
      monthsRemaining: preview.monthsRemaining,
      accessEndsAt: preview.accessEndsAt,
      expectedRefundBy: preview.expectedRefundBy,
    });
    emailSent = mailed.ok;
    if (!mailed.ok) {
      console.warn('Refund request email failed:', mailed.error);
    }
  }

  return {
    subscription,
    refundAmount: preview.refundAmount,
    currency: preview.currency,
    monthsRemaining: preview.monthsRemaining,
    expectedRefundBy: preview.expectedRefundBy,
    accessEndsAt: preview.accessEndsAt,
    paypalRefundId,
    emailSent,
  };
}

/** Admin: mark a pending owner refund request as completed. */
export async function adminMarkRefundDone(
  restaurantId: string
): Promise<RestaurantSubscription> {
  const sub = await db.restaurantSubscription.findUnique({
    where: { restaurantId },
  });
  if (!sub) throw new Error('No subscription found');
  if (!sub.refundRequestedAt) {
    throw new Error('No pending refund request');
  }
  if (sub.refundedAt) throw new Error('Already refunded');

  return db.restaurantSubscription.update({
    where: { restaurantId },
    data: {
      refundedAt: new Date(),
      // Clear request + amount so restaurant billing pending/refund UI is removed.
      refundRequestedAt: null,
      refundAmount: null,
      refundCurrency: null,
    },
  });
}

/**
 * Admin: dismiss a refund request so the restaurant can request again
 * (Request refund reappears in billing when still eligible).
 */
export async function adminCancelRefundRequest(
  restaurantId: string
): Promise<RestaurantSubscription> {
  const sub = await db.restaurantSubscription.findUnique({
    where: { restaurantId },
  });
  if (!sub) throw new Error('No subscription found');
  if (!sub.refundRequestedAt && !sub.refundedAt) {
    throw new Error('No refund request to cancel');
  }
  if (sub.refundedAt && !sub.refundRequestedAt) {
    throw new Error('Refund already completed');
  }

  return db.restaurantSubscription.update({
    where: { restaurantId },
    data: {
      refundRequestedAt: null,
      refundedAt: null,
      refundAmount: null,
      refundCurrency: null,
    },
  });
}
