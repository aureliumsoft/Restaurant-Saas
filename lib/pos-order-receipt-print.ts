import { formatBranchDateTime } from '@/lib/branch-timezone';
import { formatCurrency } from '@/lib/format-money';
import { isKioskSyntheticCustomerPhone } from '@/lib/kiosk-customer';
import {
  DEFAULT_RESTAURANT_REGIONAL,
  RestaurantCountryCode,
  RestaurantCurrencyCode,
  parseRestaurantRegionalSettings,
} from '@/lib/restaurant-regional';
import {
  buildThermalReceiptHeaderHtml,
  escapeHtml,
  getThermalReceiptDocumentCss,
} from '@/lib/thermal-receipt-html';

export type PosOrderReceiptLine = {
  name: string;
  /** Null/undefined hides the qty cell (modifier / branch rows). */
  qty?: number | null;
  /** Null/undefined hides the amount cell (modifier / branch rows). */
  lineTotal?: number | null;
};

export type PrintPosOrderReceiptOptions = {
  orderRef: string;
  ticketNumber?: number | null;
  brandName: string;
  branchName?: string | null;
  logoUrl?: string | null;
  orderMode?: string;
  paymentMethodLabel: string;
  tableLabel?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  address?: string | null;
  note?: string | null;
  cutleryRequested?: boolean | null;
  lines: PosOrderReceiptLine[];
  subtotal: number;
  serviceChargeAmount?: number;
  taxAmount: number;
  discountAmount: number;
  grandTotal: number;
  paidAmount: number;
  paymentMode?: string;
  /** Defaults to "paid". Pass "unpaid" when printing a customer bill before payment. */
  paymentStatusLabel?: string;
  /** When true, hides Paid / Change rows (useful for unpaid customer bills). */
  hidePaidAndChange?: boolean;
  /** HTML document title (defaults to "Order Receipt"). */
  documentTitle?: string;
  currencyCode?: string;
  countryCode?: string;
  timeZone?: string | null;
};

export function printPosOrderReceipt(options: PrintPosOrderReceiptOptions) {
  if (typeof window === 'undefined') return false;

  const {
    orderRef,
    ticketNumber,
    brandName,
    branchName,
    logoUrl,
    orderMode = 'pos',
    paymentMethodLabel,
    tableLabel,
    customerName,
    customerPhone,
    address,
    note,
    cutleryRequested,
    lines,
    subtotal,
    serviceChargeAmount = 0,
    taxAmount,
    discountAmount,
    grandTotal,
    paidAmount,
    paymentMode = 'cash',
    paymentStatusLabel = 'paid',
    hidePaidAndChange = false,
    documentTitle = 'Order Receipt',
    currencyCode = DEFAULT_RESTAURANT_REGIONAL.currencyCode,
    countryCode = DEFAULT_RESTAURANT_REGIONAL.countryCode,
    timeZone,
  } = options;

  const regional = parseRestaurantRegionalSettings({
    currencyCode: currencyCode as RestaurantCurrencyCode,
    countryCode: countryCode as RestaurantCountryCode,
  });
  const money = (n: number) => formatCurrency(n, regional);

  const changeAmount =
    paymentMode === 'cash' ? Math.max(0, paidAmount - grandTotal) : 0;
  const phoneLabel = !customerPhone?.trim()
    ? null
    : isKioskSyntheticCustomerPhone(customerPhone)
      ? 'N/A'
      : customerPhone.trim();

  const rows = lines
    .map((line) => {
      const isMod =
        line.name.startsWith('↳') ||
        line.name.startsWith('-') ||
        line.qty == null;
      const qtyCell =
        line.qty != null && line.qty > 0 ? String(line.qty) : '';
      const amtCell =
        line.lineTotal != null && Number.isFinite(line.lineTotal)
          ? escapeHtml(money(line.lineTotal))
          : '';
      return `<tr>
          <td${isMod ? ' class="mod"' : ''}>${escapeHtml(line.name)}</td>
          <td class="qty">${qtyCell}</td>
          <td class="amt">${amtCell}</td>
        </tr>`;
    })
    .join('');

  const receiptHeader = buildThermalReceiptHeaderHtml({
    logoUrl: receiptLogoForPrint(logoUrl),
    brandName,
    branchName,
    dateTime: formatBranchDateTime(new Date(), timeZone),
  });

  const html = `<!doctype html>
<html>
  <head>
    <title>${escapeHtml(documentTitle)}</title>
    <style>${getThermalReceiptDocumentCss()}</style>
  </head>
  <body>
    <div class="r">
      ${receiptHeader}
      <div class="sep"></div>
      ${ticketNumber != null ? `<div class="receipt-ticket">Token: #${ticketNumber}</div><div class="sep"></div>` : ''}
      <div class="receipt-line"><strong>Tracking ID:</strong> ${escapeHtml(orderRef)}</div>
      <div class="receipt-line"><strong>Mode:</strong> ${escapeHtml(orderMode)}</div>
      <div class="receipt-line"><strong>Payment:</strong> ${escapeHtml(paymentMethodLabel)}</div>
      <div class="receipt-line"><strong>Status:</strong> ${escapeHtml(paymentStatusLabel)}</div>
      ${tableLabel ? `<div class="receipt-line"><strong>Table:</strong> ${escapeHtml(tableLabel)}</div>` : ''}
      ${customerName ? `<div class="receipt-line"><strong>Customer:</strong> ${escapeHtml(customerName)}</div>` : ''}
      ${phoneLabel ? `<div class="receipt-line"><strong>Phone:</strong> ${escapeHtml(phoneLabel)}</div>` : ''}
      ${address ? `<div class="receipt-line"><strong>Address:</strong> ${escapeHtml(address)}</div>` : ''}
      ${cutleryRequested ? `<div class="receipt-line"><strong>Cutlery:</strong> yes</div>` : ''}
      ${note ? `<div class="receipt-line"><strong>Note:</strong> ${escapeHtml(note)}</div>` : ''}
      <div class="sep"></div>
      <table>
        <thead>
          <tr><th>Item</th><th class="qty">Qty</th><th class="amt">Amt</th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="sep"></div>
      <div class="totals">
        <div><span>Subtotal</span><span>${escapeHtml(money(subtotal))}</span></div>
        ${serviceChargeAmount > 0 ? `<div><span>Service charge</span><span>${escapeHtml(money(serviceChargeAmount))}</span></div>` : ''}
        <div><span>Tax</span><span>${escapeHtml(money(taxAmount))}</span></div>
        <div><span>Discount</span><span>${escapeHtml(money(discountAmount))}</span></div>
        ${hidePaidAndChange ? '' : `<div><span>Paid</span><span>${escapeHtml(money(paidAmount))}</span></div>
        <div><span>Change</span><span>${escapeHtml(money(changeAmount))}</span></div>`}
        <div class="grand"><span>${hidePaidAndChange ? 'Amount Due' : 'Total'}</span><span>${escapeHtml(money(grandTotal))}</span></div>
      </div>
      <div class="sep"></div>
      <div class="center">Thank you!</div>
    </div>
  </body>
</html>`;

  const frame = document.createElement('iframe');
  frame.style.position = 'fixed';
  frame.style.right = '0';
  frame.style.bottom = '0';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.setAttribute('aria-hidden', 'true');
  document.body.appendChild(frame);

  const doc = frame.contentWindow?.document;
  if (!doc || !frame.contentWindow) {
    frame.remove();
    return false;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const win = frame.contentWindow;
  let printed = false;
  const trigger = () => {
    if (printed) return;
    printed = true;
    try {
      win?.focus();
      win?.print();
    } finally {
      const release = () => {
        document.body.style.removeProperty('pointer-events');
        document.body.removeAttribute('data-scroll-locked');
        frame.remove();
      };
      win?.addEventListener('afterprint', release, { once: true });
      window.setTimeout(release, 800);
    }
  };

  const pending = Array.from(doc.images).filter((img) => !img.complete);
  if (pending.length === 0) {
    trigger();
  } else {
    for (const img of pending) {
      img.addEventListener('load', trigger, { once: true });
      img.addEventListener('error', trigger, { once: true });
    }
    window.setTimeout(trigger, 180);
  }

  return true;
}

/** A multi-megabyte data URL blocks the print dialog. The name still prints. */
function receiptLogoForPrint(logoUrl: string | null | undefined): string | null {
  const value = logoUrl?.trim() || '';
  if (!value) return null;
  if (value.startsWith('data:') && value.length > 48_000) return null;
  return value;
}
