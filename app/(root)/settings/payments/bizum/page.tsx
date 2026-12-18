'use client';

import { useEffect, useState } from 'react';
import axios from 'axios';
import Link from 'next/link';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';

import {
  extractApiErrorFromBody,
  extractApiErrorMessage,
} from '@/lib/extract-api-error';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';

type TestStatus = 'idle' | 'passed' | 'failed';

type BizumFormState = {
  merchantCode: string;
  terminal: string;
  secretKey: string;
  mode: 'test' | 'live';
  hasSecretKey: boolean;
  verified: boolean;
};

export default function BizumCredentialsPage() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [testStatus, setTestStatus] = useState<TestStatus>('idle');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<BizumFormState>({
    merchantCode: '',
    terminal: '',
    secretKey: '',
    mode: 'test',
    hasSecretKey: false,
    verified: false,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await axios.get<{
          data?: {
            merchantCode?: string | null;
            terminal?: string | null;
            mode?: string | null;
            hasSecretKey?: boolean;
            verified?: boolean;
          };
        }>('/api/restaurant/payments/bizum');
        const data = res.data?.data;
        if (!cancelled && data) {
          setForm((prev) => ({
            ...prev,
            merchantCode: data.merchantCode ?? '',
            terminal: data.terminal ?? '',
            mode: data.mode === 'live' ? 'live' : 'test',
            hasSecretKey: data.hasSecretKey === true,
            verified: data.verified === true,
          }));
          if (data.verified === true) setTestStatus('passed');
        }
      } catch {
        if (!cancelled) {
          toast.error(t('settings.paymentCredentials.loadFailed', { provider: 'Bizum' }));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  function markDirty() {
    setTestStatus('idle');
    setForm((prev) => ({ ...prev, verified: false }));
  }

  async function handleTest() {
    setTesting(true);
    try {
      const res = await axios.post(
        '/api/restaurant/payments/bizum/test',
        {
          merchantCode: form.merchantCode,
          terminal: form.terminal,
          secretKey: form.secretKey || undefined,
          mode: form.mode,
        },
        { validateStatus: (status) => status < 500 }
      );
      if (res.status >= 200 && res.status < 300) {
        setTestStatus('passed');
        toast.success(
          t('settings.paymentCredentials.testSuccessCredentials', { provider: 'Bizum' })
        );
        return;
      }
      setTestStatus('failed');
      toast.error(
        extractApiErrorFromBody(
          res.data,
          t('settings.paymentCredentials.testFailedCredentials', { provider: 'Bizum' })
        )
      );
    } catch (e: unknown) {
      setTestStatus('failed');
      toast.error(
        extractApiErrorMessage(
          e,
          t('settings.paymentCredentials.testFailedCredentials', { provider: 'Bizum' })
        )
      );
    } finally {
      setTesting(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const res = await axios.put('/api/restaurant/payments/bizum', {
        merchantCode: form.merchantCode,
        terminal: form.terminal,
        secretKey: form.secretKey || undefined,
        mode: form.mode,
      });
      const data = res.data?.data;
      setForm((prev) => ({
        ...prev,
        secretKey: '',
        hasSecretKey: data?.hasSecretKey === true,
        verified: data?.verified === true,
      }));
      setTestStatus('passed');
      toast.success(t('settings.paymentCredentials.saveSuccess', { provider: 'Bizum' }));
    } catch (e: unknown) {
      setTestStatus('failed');
      setForm((prev) => ({ ...prev, verified: false }));
      toast.error(
        extractApiErrorMessage(e, t('settings.paymentCredentials.saveFailed', { provider: 'Bizum' }))
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDisconnect() {
    if (!window.confirm(t('settings.paymentCredentials.disconnectConfirm', { provider: 'Bizum' }))) {
      return;
    }
    try {
      await axios.delete('/api/restaurant/payments/bizum');
      setForm({
        merchantCode: '',
        terminal: '',
        secretKey: '',
        mode: 'test',
        hasSecretKey: false,
        verified: false,
      });
      setTestStatus('idle');
      toast.success(t('settings.paymentCredentials.disconnectSuccess', { provider: 'Bizum' }));
    } catch {
      toast.error(t('settings.paymentCredentials.disconnectFailed', { provider: 'Bizum' }));
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-6">
      <Button type="button" variant="ghost" className="gap-2" asChild>
        <Link href="/settings?section=payments">
          <ArrowLeft className="h-4 w-4" />
          {t('settings.paymentCredentials.backToPaymentMethods')}
        </Link>
      </Button>

      <Card>
        <CardHeader>
          <CardTitle>{t('settings.bizum.title')}</CardTitle>
          <CardDescription>{t('settings.bizum.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {form.verified && testStatus !== 'failed' ? (
            <p className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">
              {t('settings.paymentCredentials.credentialsVerifiedSaved')}
            </p>
          ) : null}
          <p className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-950">
            {t('settings.bizum.help')}
          </p>
          <div className="space-y-2">
            <Label htmlFor="bizum-merchant">{t('settings.bizum.merchantCode')}</Label>
            <Input
              id="bizum-merchant"
              value={form.merchantCode}
              inputMode="numeric"
              autoComplete="off"
              onChange={(e) => {
                markDirty();
                setForm((prev) => ({ ...prev, merchantCode: e.target.value }));
              }}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="bizum-terminal">{t('settings.bizum.terminal')}</Label>
            <Input
              id="bizum-terminal"
              value={form.terminal}
              inputMode="numeric"
              autoComplete="off"
              onChange={(e) => {
                markDirty();
                setForm((prev) => ({ ...prev, terminal: e.target.value }));
              }}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="bizum-key">{t('settings.bizum.secretKey')}</Label>
            <Input
              id="bizum-key"
              type="password"
              value={form.secretKey}
              autoComplete="new-password"
              placeholder={
                form.hasSecretKey
                  ? t('settings.bizum.secretKept')
                  : t('settings.bizum.secretRequired')
              }
              onChange={(e) => {
                markDirty();
                setForm((prev) => ({ ...prev, secretKey: e.target.value }));
              }}
            />
          </div>
          <div className="space-y-2">
            <Label>{t('settings.bizum.mode')}</Label>
            <Select
              value={form.mode}
              onValueChange={(value: 'test' | 'live') => {
                markDirty();
                setForm((prev) => ({ ...prev, mode: value }));
              }}
            >
              <SelectTrigger className="max-w-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="test">{t('settings.bizum.test')}</SelectItem>
                <SelectItem value="live">{t('settings.bizum.live')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
        <CardFooter className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={testing || saving} onClick={() => void handleTest()}>
            {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {t('settings.bizum.testCredentials')}
          </Button>
          <Button type="button" disabled={saving || testing} onClick={() => void handleSave()}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            {t('settings.paymentCredentials.saveCredentials')}
          </Button>
          <Button type="button" variant="ghost" onClick={() => void handleDisconnect()}>
            {t('settings.paymentCredentials.disconnect')}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
