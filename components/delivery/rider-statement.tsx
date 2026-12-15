'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import axios from 'axios';
import { Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Statement = {
  rider: { id: string; legalName: string; idNumber: string; staffName: string };
  summary: { owed: number; settled: number; remaining: number; status: string };
  rangeSummary: {
    owed: number;
    settled: number;
    remaining: number;
    status: string;
    deliveredCount: number;
    totalKm: number;
  };
  trips: Array<{
    id: string;
    shortOrderId: string;
    addressLine: string;
    distanceKm: number | null;
    payAmount: number | null;
    amountSettled: number;
    closedAt: string | null;
  }>;
  payments: Array<{ id: string; amount: number; paidAt: string }>;
};

const STATUS_LABEL: Record<string, string> = {
  unpaid: 'Unpaid',
  partial: 'Partially paid',
  paid: 'Paid',
};

export function RiderStatement({ riderId }: { riderId: string }) {
  const [loading, setLoading] = useState(true);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (from) params.set('from', new Date(`${from}T00:00:00`).toISOString());
    if (to) params.set('to', new Date(`${to}T23:59:59.999`).toISOString());
    const res = await axios.get<{ data: Statement }>(
      `/api/restaurant/riders/${riderId}/statement?${params.toString()}`
    );
    setStatement(res.data.data);
  }, [from, riderId, to]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await load();
      } catch {
        if (!cancelled) toast.error('Could not load the statement');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function recordPayment() {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      toast.error('Enter the amount paid');
      return;
    }
    setSaving(true);
    try {
      await axios.post(`/api/restaurant/riders/${riderId}/payments`, { amount: value });
      setAmount('');
      toast.success('Payment recorded');
      await load();
    } catch (error) {
      const message = axios.isAxiosError(error) ? error.response?.data?.error : null;
      toast.error(typeof message === 'string' ? message : 'Could not record payment');
    } finally {
      setSaving(false);
    }
  }

  if (loading || !statement) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  const money = (value: number) => value.toFixed(2);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{statement.rider.legalName}</h1>
          <p className="text-sm text-muted-foreground">
            {statement.rider.staffName}
            {statement.rider.idNumber ? ` · ${statement.rider.idNumber}` : ''}
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href="/delivery/riders">Riders</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Balance · {STATUS_LABEL[statement.summary.status] ?? statement.summary.status}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-3">
          <p>Owed {money(statement.summary.owed)}</p>
          <p>Paid {money(statement.summary.settled)}</p>
          <p>Remaining {money(statement.summary.remaining)}</p>
        </CardContent>
      </Card>

      {from || to ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">This period</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm sm:grid-cols-3">
            <p>{statement.rangeSummary.deliveredCount} delivered</p>
            <p>{statement.rangeSummary.totalKm.toFixed(2)} km</p>
            <p>Owed {money(statement.rangeSummary.owed)}</p>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Record a payment</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="grid gap-2">
            <Label htmlFor="paid-amount">Amount</Label>
            <Input
              id="paid-amount"
              type="number"
              min={0}
              step="0.01"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
          <Button type="button" disabled={saving} onClick={() => void recordPayment()}>
            Mark paid
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Delivered trips</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            <Button type="button" variant="outline" onClick={() => void load()}>
              Apply
            </Button>
          </div>
          {statement.trips.length === 0 ? (
            <p className="text-sm text-muted-foreground">No delivered trips in this range.</p>
          ) : (
            statement.trips.map((trip) => (
              <div key={trip.id} className="border-t py-2 text-sm">
                <p className="font-medium">#{trip.shortOrderId}</p>
                <p>{trip.addressLine}</p>
                <p className="text-muted-foreground">
                  {trip.distanceKm != null ? `${trip.distanceKm.toFixed(2)} km` : 'No distance'}
                  {trip.payAmount != null ? ` · ${money(trip.payAmount)}` : ' · not in the total'}
                  {` · settled ${money(trip.amountSettled)}`}
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Payments</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {statement.payments.length === 0 ? (
            <p className="text-muted-foreground">No payments recorded.</p>
          ) : (
            statement.payments.map((payment) => (
              <p key={payment.id}>
                {money(payment.amount)} · {new Date(payment.paidAt).toLocaleString()}
              </p>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
