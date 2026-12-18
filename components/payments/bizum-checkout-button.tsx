'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

function submitHostedForm(gatewayUrl: string, fields: Record<string, string>): void {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = gatewayUrl;
  form.acceptCharset = 'UTF-8';
  form.style.display = 'none';
  for (const [key, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = key;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}

export type BizumCheckoutInput = {
  amount: number;
  currency?: string;
  phone?: string;
  title: string;
  restaurantSlug: string;
  source: 'online' | 'kiosk';
  endpoint?: '/api/customer/orders' | '/api/kiosk/orders';
  payload?: unknown;
  metadata?: Record<string, string>;
  successPath: string;
  cancelPath: string;
};

export async function startBizumHostedCheckout(input: BizumCheckoutInput): Promise<void> {
  const res = await fetch('/api/bizum/create-order-checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: input.amount,
      currency: input.currency ?? 'EUR',
      phone: input.phone || undefined,
      title: input.title,
      source: input.source,
      endpoint: input.endpoint,
      payload: input.payload,
      successPath: input.successPath,
      cancelPath: input.cancelPath,
      metadata: {
        ...(input.metadata ?? {}),
        restaurantSlug: input.restaurantSlug,
        source: input.source,
      },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    gatewayUrl?: string;
    fields?: Record<string, string>;
    error?: unknown;
  };
  if (!res.ok || !body.gatewayUrl || !body.fields) {
    throw new Error(
      typeof body.error === 'string' ? body.error : 'Could not start Bizum checkout.'
    );
  }
  submitHostedForm(body.gatewayUrl, body.fields);
}

export function BizumCheckoutButton({
  amount,
  currency = 'EUR',
  title,
  restaurantSlug,
  source,
  endpoint,
  payload,
  metadata,
  successPath,
  cancelPath,
  disabled,
  onProcessingChange,
  onError,
}: BizumCheckoutInput & {
  disabled?: boolean;
  onProcessingChange?: (processing: boolean) => void;
  onError?: (message: string) => void;
}) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [phone, setPhone] = useState('');

  async function handlePay() {
    if (disabled || loading) return;
    setLoading(true);
    onProcessingChange?.(true);
    try {
      await startBizumHostedCheckout({
        amount,
        currency,
        phone,
        title,
        restaurantSlug,
        source,
        endpoint,
        payload,
        metadata,
        successPath,
        cancelPath,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not start Bizum checkout.';
      onError?.(msg);
      setLoading(false);
      onProcessingChange?.(false);
    }
  }

  return (
    <div className="space-y-2">
      <Input
        value={phone}
        inputMode="tel"
        autoComplete="tel"
        placeholder={t('bizumPhonePlaceholder')}
        aria-label={t('bizumPhoneLabel')}
        onChange={(e) => setPhone(e.target.value)}
        disabled={disabled || loading}
      />
      <Button
        type="button"
        className="w-full bg-[#00a9ce] text-white hover:bg-[#008eae]"
        onClick={() => void handlePay()}
        disabled={disabled || loading}
      >
        {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
        {t('payWithBizum')}
      </Button>
    </div>
  );
}
