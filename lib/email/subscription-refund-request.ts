import { getAppBaseUrl } from '@/lib/app-base-url';
import { sendMail } from '@/lib/email/smtp';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendSubscriptionRefundRequestEmail(opts: {
  to: string[];
  restaurantName: string;
  restaurantId: string;
  ownerEmail: string | null;
  plan: string;
  billingInterval: string;
  refundAmount: number;
  currency: string;
  monthsRemaining: number;
  accessEndsAt: Date | null;
  expectedRefundBy: Date;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const { to } = opts;
  if (to.length === 0) {
    return { ok: false, error: 'No recipient addresses configured.' };
  }

  const site = getAppBaseUrl();
  const amountLabel = `${opts.currency} ${opts.refundAmount.toFixed(2)}`;
  const subject = `Foodluk — Refund request: ${opts.restaurantName} (${opts.plan})`;
  const accessEnds = opts.accessEndsAt
    ? opts.accessEndsAt.toISOString().slice(0, 10)
    : '—';
  const expectedBy = opts.expectedRefundBy.toISOString().slice(0, 10);

  const html = `
    <p>A restaurant owner submitted a <strong>yearly subscription refund request</strong>.</p>
    <table style="border-collapse:collapse;font-size:14px">
      <tr><td style="padding:4px 12px 4px 0;font-weight:600">Site</td><td>${escapeHtml(site)}</td></tr>
      <tr><td style="padding:4px 12px 4px 0;font-weight:600">Restaurant</td><td>${escapeHtml(opts.restaurantName)}</td></tr>
      <tr><td style="padding:4px 12px 4px 0;font-weight:600">Restaurant ID</td><td><code>${escapeHtml(opts.restaurantId)}</code></td></tr>
      <tr><td style="padding:4px 12px 4px 0;font-weight:600">Owner email</td><td>${
        opts.ownerEmail
          ? `<a href="mailto:${escapeHtml(opts.ownerEmail)}">${escapeHtml(opts.ownerEmail)}</a>`
          : '—'
      }</td></tr>
      <tr><td style="padding:4px 12px 4px 0;font-weight:600">Plan</td><td>${escapeHtml(opts.plan)}</td></tr>
      <tr><td style="padding:4px 12px 4px 0;font-weight:600">Interval</td><td>${escapeHtml(opts.billingInterval)}</td></tr>
      <tr><td style="padding:4px 12px 4px 0;font-weight:600">Unused months</td><td>${opts.monthsRemaining}</td></tr>
      <tr><td style="padding:4px 12px 4px 0;font-weight:600">Requested amount</td><td><strong>${escapeHtml(amountLabel)}</strong></td></tr>
      <tr><td style="padding:4px 12px 4px 0;font-weight:600">Access ends</td><td>${escapeHtml(accessEnds)}</td></tr>
      <tr><td style="padding:4px 12px 4px 0;font-weight:600">Refund expected by</td><td>${escapeHtml(expectedBy)} (within 15 days after period end)</td></tr>
    </table>
    <p style="margin-top:16px;font-size:13px;color:#555">
      Per policy, yearly refunds are processed within 15 days after the current month cycle ends.
      Review Admin → Subscriptions and process via PayPal if needed.
    </p>
  `.trim();

  const result = await sendMail({
    to,
    subject,
    html,
    replyTo: opts.ownerEmail ?? undefined,
    fromName: 'Foodluk',
  });

  if (!result.ok) {
    console.error('[subscription-refund-request] SMTP error', {
      to,
      message: result.error,
    });
    return { ok: false, error: result.error };
  }

  return { ok: true };
}
