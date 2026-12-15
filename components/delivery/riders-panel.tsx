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

type RiderRow = {
  id: string;
  legalName: string;
  idNumber: string;
  phone: string;
  onShift: boolean;
  isActive: boolean;
  staffName: string;
  staffEmail: string | null;
};

type StaffOption = { id: string; name: string; email: string | null };

export function RidersPanel() {
  const [loading, setLoading] = useState(true);
  const [riders, setRiders] = useState<RiderRow[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [legalName, setLegalName] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [codEnabled, setCodEnabled] = useState(false);
  const [payPerKm, setPayPerKm] = useState('0');

  const load = useCallback(async () => {
    const [ridersRes, settingsRes] = await Promise.all([
      axios.get<{ data: { riders: RiderRow[]; staff: StaffOption[] } }>(
        '/api/restaurant/riders'
      ),
      axios.get<{ data: { codEnabled: boolean; riderPayPerKm: number } }>(
        '/api/restaurant/delivery-settings'
      ),
    ]);
    setRiders(ridersRes.data.data.riders);
    setStaff(ridersRes.data.data.staff);
    setCodEnabled(settingsRes.data.data.codEnabled);
    setPayPerKm(String(settingsRes.data.data.riderPayPerKm));
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await load();
      } catch {
        if (!cancelled) toast.error('Could not load riders');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function saveSettings() {
    setSaving(true);
    try {
      await axios.put('/api/restaurant/delivery-settings', {
        codEnabled,
        riderPayPerKm: Number(payPerKm) || 0,
      });
      toast.success('Delivery settings saved');
    } catch {
      toast.error('Could not save delivery settings');
    } finally {
      setSaving(false);
    }
  }

  async function addRider() {
    if (!employeeId || !legalName.trim()) {
      toast.error('Choose a staff member and enter the legal name');
      return;
    }
    setSaving(true);
    try {
      await axios.post('/api/restaurant/riders', {
        employeeId,
        legalName: legalName.trim(),
        idNumber: idNumber.trim(),
        phone: phone.trim(),
      });
      setLegalName('');
      setIdNumber('');
      setPhone('');
      setEmployeeId('');
      toast.success('Rider added');
      await load();
    } catch (error) {
      const message = axios.isAxiosError(error) ? error.response?.data?.error : null;
      toast.error(typeof message === 'string' ? message : 'Could not add rider');
    } finally {
      setSaving(false);
    }
  }

  async function patchRider(id: string, body: Record<string, boolean>) {
    try {
      await axios.patch(`/api/restaurant/riders/${id}`, body);
      await load();
    } catch {
      toast.error('Could not update rider');
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Riders</h1>
        <Button variant="outline" asChild>
          <Link href="/delivery">Dispatch</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Delivery settings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={codEnabled}
              onChange={(event) => setCodEnabled(event.target.checked)}
            />
            Cash on delivery
          </label>
          <div className="grid max-w-xs gap-2">
            <Label htmlFor="pay-per-km">Pay per kilometer</Label>
            <Input
              id="pay-per-km"
              type="number"
              min={0}
              step="0.01"
              value={payPerKm}
              onChange={(event) => setPayPerKm(event.target.value)}
            />
          </div>
          <Button type="button" disabled={saving} onClick={() => void saveSettings()}>
            Save settings
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add rider</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="rider-staff">Staff account</Label>
            <select
              id="rider-staff"
              className="h-10 rounded-md border bg-background px-3"
              value={employeeId}
              onChange={(event) => setEmployeeId(event.target.value)}
            >
              <option value="">Choose staff</option>
              {staff.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                  {person.email ? ` · ${person.email}` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="legal-name">Legal name</Label>
            <Input id="legal-name" value={legalName} onChange={(event) => setLegalName(event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="id-number">ID number</Label>
            <Input id="id-number" value={idNumber} onChange={(event) => setIdNumber(event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="rider-phone">Phone</Label>
            <Input id="rider-phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
          </div>
          <div>
            <Button type="button" disabled={saving} onClick={() => void addRider()}>
              Add rider
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3">
        {riders.map((rider) => (
          <Card key={rider.id}>
            <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm">
                <p className="font-medium">{rider.legalName}</p>
                <p className="text-muted-foreground">
                  {rider.staffName}
                  {rider.idNumber ? ` · ${rider.idNumber}` : ''}
                  {rider.phone ? ` · ${rider.phone}` : ''}
                </p>
                <p className="text-muted-foreground">
                  {rider.onShift ? 'On shift' : 'Off shift'}
                  {rider.isActive ? '' : ' · Inactive'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void patchRider(rider.id, { onShift: !rider.onShift })}
                >
                  {rider.onShift ? 'End shift' : 'Start shift'}
                </Button>
                <Button variant="outline" asChild>
                  <Link href={`/delivery/riders/${rider.id}`}>Pay statement</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
