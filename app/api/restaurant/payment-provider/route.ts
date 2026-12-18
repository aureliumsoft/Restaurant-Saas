import { CustomerPaymentProvider } from '@prisma/client';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import {
  getRestaurantPaymentProviderDto,
  setRestaurantEnabledPaymentMethods,
  setRestaurantPaymentProvider,
} from '@/lib/restaurant-payment-credentials';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';

export const runtime = 'nodejs';

const enabledSchema = z.object({
  paypal: z.boolean(),
  stripe: z.boolean(),
  wallets: z.boolean(),
  bizum: z.boolean(),
});

const bodySchema = z.object({
  provider: z.nativeEnum(CustomerPaymentProvider).optional(),
  enabled: enabledSchema.optional(),
  paymentTerminalIp: z.string().max(45).optional().nullable(),
});

export async function GET() {
  const session = await requireRestaurantSession();
  if (!session.ok) return session.response;

  try {
    const data = await getRestaurantPaymentProviderDto(session.ctx.restaurant.id);
    return NextResponse.json({ data });
  } catch (e) {
    console.error('payment-provider GET failed:', e);
    return NextResponse.json(
      { error: 'Could not load payment provider settings.' },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  const session = await requireRestaurantSession();
  if (!session.ok) return session.response;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success || (!parsed.data.enabled && !parsed.data.provider)) {
    return NextResponse.json({ error: 'Choose at least one payment method.' }, { status: 400 });
  }

  const { assertModuleNotPaid } = await import(
    '@/lib/subscription-plan-enforcement'
  );

  const terminalIp =
    typeof parsed.data.paymentTerminalIp === 'string'
      ? parsed.data.paymentTerminalIp.trim()
      : parsed.data.paymentTerminalIp;
  if (terminalIp) {
    const terminalDenied = await assertModuleNotPaid(
      session.ctx.restaurant.id,
      'terminalPayment',
      'Terminal payment'
    );
    if (terminalDenied) return terminalDenied;
  }

  const onlineRequested = parsed.data.enabled
    ? Object.values(parsed.data.enabled).some(Boolean)
    : parsed.data.provider !== CustomerPaymentProvider.NONE;
  if (onlineRequested) {
    const onlinePaid = await assertModuleNotPaid(
      session.ctx.restaurant.id,
      'onlinePayments',
      'Online payments'
    );
    if (onlinePaid) return onlinePaid;
  }

  try {
    if (parsed.data.enabled) {
      await setRestaurantEnabledPaymentMethods(
        session.ctx.restaurant.id,
        parsed.data.enabled,
        parsed.data.paymentTerminalIp
      );
    } else if (parsed.data.provider) {
      await setRestaurantPaymentProvider(
        session.ctx.restaurant.id,
        parsed.data.provider,
        parsed.data.paymentTerminalIp
      );
    }
    const data = await getRestaurantPaymentProviderDto(session.ctx.restaurant.id);
    return NextResponse.json({ data });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Could not update payment provider.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
