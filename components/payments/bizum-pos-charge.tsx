'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Props = {
  amount: number;
  disabled?: boolean;
  onPaid: (orderRef: string, chargedCents: number) => void;
};

export function BizumPosCharge({ amount, disabled, onPaid }: Props) {
  const { t } = useTranslation();
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [orderRef, setOrderRef] = useState<string | null>(null);
  const [status, setStatus] = useState<
    'idle' | 'pending' | 'otp' | 'paid' | 'denied'
  >('idle');
  const [error, setError] = useState('');
  const paidRef = useRef(false);
  const chargedCentsRef = useRef(0);
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;
  const amountCents = Math.round(amount * 100);

  useEffect(() => {
    paidRef.current = false;
    setOrderRef(null);
    setOtp('');
    setStatus('idle');
    setError('');
  }, [amountCents]);

  useEffect(() => {
    if (!orderRef || (status !== 'pending' && status !== 'otp')) return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(
          `/api/bizum/status?orderRef=${encodeURIComponent(orderRef)}`
        );
        const body = (await res.json().catch(() => ({}))) as { status?: string };
        if (cancelled) return;
        if (body.status === 'paid' && !paidRef.current) {
          paidRef.current = true;
          setStatus('paid');
          onPaidRef.current(orderRef, chargedCentsRef.current);
        } else if (body.status === 'denied') {
          setStatus('denied');
        }
      } catch {
        // Keep polling. The bank notification can arrive on the next tick.
      }
    }, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [orderRef, status]);

  async function sendRequest() {
    setError('');
    chargedCentsRef.current = amountCents;
    setStatus('pending');
    try {
      const res = await fetch('/api/bizum/pos-charge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, phone }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        orderRef?: string;
        status?: string;
        error?: string;
      };
      if (!res.ok || !body.orderRef) {
        setStatus('idle');
        setError(body.error || t('pos.bizumFailed'));
        return;
      }
      setOrderRef(body.orderRef);
      if (body.status === 'paid') {
        paidRef.current = true;
        setStatus('paid');
        onPaid(body.orderRef, chargedCentsRef.current);
      } else if (body.status === 'otp') {
        setStatus('otp');
      } else {
        setStatus('pending');
      }
    } catch {
      setStatus('idle');
      setError(t('pos.bizumFailed'));
    }
  }

  async function confirmOtp() {
    if (!orderRef) return;
    setError('');
    try {
      const res = await fetch('/api/bizum/pos-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderRef, otp }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        status?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(body.error || t('pos.bizumFailed'));
        return;
      }
      if (body.status === 'paid' && !paidRef.current) {
        paidRef.current = true;
        setStatus('paid');
        onPaid(orderRef, chargedCentsRef.current);
        return;
      }
      setStatus('pending');
    } catch {
      setError(t('pos.bizumFailed'));
    }
  }

  return (
    <div className="space-y-2 rounded-xl bg-muted/40 px-3 py-3">
      <label className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {t('pos.bizumPhone')}
      </label>
      <Input
        value={phone}
        inputMode="tel"
        autoComplete="tel"
        placeholder="600000000"
        disabled={disabled || status === 'pending' || status === 'otp' || status === 'paid'}
        onChange={(e) => setPhone(e.target.value)}
      />
      {status === 'paid' ? (
        <p className="flex items-center gap-2 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4" />
          {t('pos.bizumPaid')}
        </p>
      ) : status === 'otp' ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">{t('pos.bizumOtpHint')}</p>
          <Input
            value={otp}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder={t('pos.bizumOtp')}
            disabled={disabled}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
          />
          <Button
            type="button"
            className="h-11 w-full bg-[#00a9ce] text-white hover:bg-[#008eae]"
            disabled={disabled || otp.length < 4}
            onClick={() => void confirmOtp()}
          >
            {t('pos.bizumConfirmOtp')}
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          className="h-11 w-full bg-[#00a9ce] text-white hover:bg-[#008eae]"
          disabled={disabled || status === 'pending' || !phone.trim()}
          onClick={() => void sendRequest()}
        >
          {status === 'pending' ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {t('pos.bizumWaiting')}
            </>
          ) : (
            t('pos.bizumSend')
          )}
        </Button>
      )}
      {status === 'denied' ? (
        <p className="text-xs text-destructive">{t('pos.bizumDenied')}</p>
      ) : null}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
