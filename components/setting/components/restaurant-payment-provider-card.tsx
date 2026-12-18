'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { useRouter } from 'next/navigation';
import { CreditCard, Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PremiumGate } from '@/components/premium/premium-gate';

type EnabledMethods = {
  paypal: boolean;
  stripe: boolean;
  wallets: boolean;
  bizum: boolean;
};

type PaymentProviderState = {
  restaurantId?: string;
  provider: 'NONE' | 'PAYPAL' | 'STRIPE' | 'WALLETS';
  enabled: EnabledMethods;
  bizumMarket: boolean;
  paymentTerminalIp: string | null;
  paypal: { configured: boolean; verified: boolean };
  stripe: { configured: boolean; verified: boolean };
  jazzcash: { configured: boolean; verified: boolean };
  easypaisa: { configured: boolean; verified: boolean };
  bizum: { configured: boolean; verified: boolean };
};

export function RestaurantPaymentProviderCard({
  cardPaymentsEnabled = true,
  onlinePaymentsLocked = false,
  terminalPaymentLocked = false,
}: {
  cardPaymentsEnabled?: boolean;
  onlinePaymentsLocked?: boolean;
  terminalPaymentLocked?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [state, setState] = useState<PaymentProviderState | null>(null);
  const [terminalIp, setTerminalIp] = useState('');

  const load = useCallback(async () => {
    const res = await axios.get<{ data?: PaymentProviderState }>(
      '/api/restaurant/payment-provider'
    );
    const nextState = res.data?.data ?? null;
    setState(nextState);
    setTerminalIp(nextState?.paymentTerminalIp ?? '');
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await load();
      } catch {
        if (!cancelled) {
          toast.error(t('settings.cards.paymentProvider.loadFailed'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load, t]);

  async function handleEnabledChange(next: EnabledMethods) {
    if (!state) return;
    setSaving(true);
    try {
      const res = await axios.put<{ data?: PaymentProviderState }>(
        '/api/restaurant/payment-provider',
        { enabled: next, paymentTerminalIp: terminalIp.trim() || null }
      );
      const nextState = res.data?.data ?? null;
      setState(nextState);
      setTerminalIp(nextState?.paymentTerminalIp ?? '');
      toast.success(t('settings.cards.paymentProvider.paymentMethodUpdated'));
    } catch (e: unknown) {
      const msg =
        axios.isAxiosError(e) && typeof e.response?.data?.error === 'string'
          ? e.response.data.error
          : t('settings.cards.paymentProvider.updateFailed');
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveTerminalIp() {
    if (!state) return;
    setSaving(true);
    try {
      const res = await axios.put<{ data?: PaymentProviderState }>(
        '/api/restaurant/payment-provider',
        {
          enabled: state.enabled,
          paymentTerminalIp: terminalIp.trim() || null,
        }
      );
      const nextState = res.data?.data ?? null;
      setState(nextState);
      setTerminalIp(nextState?.paymentTerminalIp ?? '');
      toast.success(t('settings.cards.paymentProvider.terminalIpSaved'));
    } catch (e: unknown) {
      const msg =
        axios.isAxiosError(e) && typeof e.response?.data?.error === 'string'
          ? e.response.data.error
          : t('settings.cards.paymentProvider.terminalIpSaveFailed');
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="flex justify-center items-center py-10">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
        </CardContent>
      </Card>
    );
  }

  const enabled = state?.enabled ?? {
    paypal: false,
    stripe: false,
    wallets: false,
    bizum: false,
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CreditCard className="h-5 w-5" aria-hidden />
          {t('settings.cards.paymentProvider.title')}
        </CardTitle>
        <CardDescription>
          {t('settings.cards.paymentProvider.description')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <PremiumGate
          locked={onlinePaymentsLocked}
          variant="crown"
          className="space-y-5"
        >
          <div className="space-y-2">
            <p className="text-sm font-medium">
              {t('settings.cards.paymentProvider.enabledMethods')}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('settings.cards.paymentProvider.enabledHint')}
            </p>
            {(
              [
                {
                  key: 'paypal' as const,
                  label: 'PayPal',
                  ready: Boolean(state?.paypal.verified),
                  disabled: false,
                },
                {
                  key: 'stripe' as const,
                  label: 'Stripe',
                  ready: Boolean(state?.stripe.verified),
                  disabled: false,
                },
                {
                  key: 'wallets' as const,
                  label: t('settings.cards.paymentProvider.walletsLabel'),
                  ready: Boolean(
                    state?.jazzcash.verified || state?.easypaisa.verified
                  ),
                  disabled: false,
                },
                {
                  key: 'bizum' as const,
                  label: 'Bizum',
                  ready: Boolean(state?.bizum.verified && state?.bizumMarket),
                  disabled: !state?.bizumMarket,
                },
              ] as const
            ).map((method) => (
              <label
                key={method.key}
                className="flex items-center gap-2 text-sm"
              >
                <input
                  type="checkbox"
                  checked={enabled[method.key]}
                  disabled={saving || !method.ready || method.disabled}
                  onChange={(event) => {
                    void handleEnabledChange({
                      ...enabled,
                      [method.key]: event.target.checked,
                    });
                  }}
                />
                <span>
                  {method.label}
                  {method.ready
                    ? ''
                    : ` (${t('settings.cards.paymentProvider.notConfigured')})`}
                </span>
              </label>
            ))}
            <p className="text-xs text-muted-foreground">
              {t('settings.cards.paymentProvider.bizumSpainOnly')}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                {
                  key: 'paypal' as const,
                  href: '/settings/payments/paypal',
                  configured: Boolean(state?.paypal.configured),
                  configureKey: 'settings.cards.paymentProvider.configurePaypal',
                  editKey: 'settings.cards.paymentProvider.editPaypalConfig',
                },
                {
                  key: 'stripe' as const,
                  href: '/settings/payments/stripe',
                  configured: Boolean(state?.stripe.configured),
                  configureKey: 'settings.cards.paymentProvider.configureStripe',
                  editKey: 'settings.cards.paymentProvider.editStripeConfig',
                },
                {
                  key: 'jazzcash' as const,
                  href: '/settings/payments/jazzcash',
                  configured: Boolean(state?.jazzcash.configured),
                  configureKey:
                    'settings.cards.paymentProvider.configureJazzcash',
                  editKey: 'settings.cards.paymentProvider.editJazzcashConfig',
                },
                {
                  key: 'easypaisa' as const,
                  href: '/settings/payments/easypaisa',
                  configured: Boolean(state?.easypaisa.configured),
                  configureKey:
                    'settings.cards.paymentProvider.configureEasypaisa',
                  editKey: 'settings.cards.paymentProvider.editEasypaisaConfig',
                },
                {
                  key: 'bizum' as const,
                  href: '/settings/payments/bizum',
                  configured: Boolean(state?.bizum.configured),
                  configureKey: 'settings.cards.paymentProvider.configureBizum',
                  editKey: 'settings.cards.paymentProvider.editBizumConfig',
                },
              ] as const
            ).map((method) => (
              <Button
                key={method.key}
                type="button"
                variant={method.configured ? 'outline' : 'default'}
                onClick={() => router.push(method.href)}
              >
                {method.configured ? t(method.editKey) : t(method.configureKey)}
              </Button>
            ))}
          </div>
        </PremiumGate>

        {cardPaymentsEnabled ? (
          <PremiumGate
            locked={terminalPaymentLocked}
            variant="crown"
            className="space-y-2"
          >
            <label className="text-sm font-medium" htmlFor="payment-terminal-ip">
              {t('settings.cards.paymentProvider.terminalIpLabel')}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="payment-terminal-ip"
                value={terminalIp}
                onChange={(e) => setTerminalIp(e.target.value)}
                placeholder="192.168.1.50"
                disabled={saving}
                className="max-w-sm"
              />
              <Button
                type="button"
                onClick={() => void handleSaveTerminalIp()}
                disabled={saving}
              >
                {t('settings.cards.paymentProvider.saveTerminalIp')}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {t('settings.cards.paymentProvider.terminalIpHint')}
            </p>
          </PremiumGate>
        ) : null}
      </CardContent>
    </Card>
  );
}
