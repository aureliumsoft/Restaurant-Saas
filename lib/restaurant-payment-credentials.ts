import { CustomerPaymentProvider } from '@prisma/client';

import {
  decryptSecret,
  encryptSecret,
  maskSecret,
} from '@/lib/credentials-encryption';
import { db } from '@/lib/db';
import {
  normalizePayPalCountryCode,
  resolvePayPalBuyerCountry,
} from '@/lib/paypal-buyer-countries';
import {
  parseRestaurantRegionalSettings,
  RESTAURANT_REGIONAL_DB_SELECT,
} from '@/lib/restaurant-regional';
import { toPayPalCurrencyCode } from '@/lib/format-money';
import {
  normalizeEasypaisaMode,
  toRestaurantEasypaisaRuntimeConfig,
  type RestaurantEasypaisaRuntimeConfig,
} from '@/lib/restaurant-easypaisa-client';
import {
  normalizeJazzCashMode,
  toRestaurantJazzCashRuntimeConfig,
  type RestaurantJazzCashRuntimeConfig,
} from '@/lib/restaurant-jazzcash-client';
import {
  normalizePayPalMode,
  toRestaurantPayPalRuntimeConfig,
  type RestaurantPayPalRuntimeConfig,
} from '@/lib/restaurant-paypal-client';
import {
  normalizeStripeMode,
  toRestaurantStripeRuntimeConfig,
  type RestaurantStripeRuntimeConfig,
} from '@/lib/restaurant-stripe-client';
import {
  isBizumMarket,
  normalizeBizumMode,
  padBizumMerchantCode,
  padBizumTerminal,
  type RestaurantBizumRuntimeConfig,
} from '@/lib/restaurant-bizum-client';

export type EnabledPaymentMethods = {
  paypal: boolean;
  stripe: boolean;
  wallets: boolean;
  bizum: boolean;
};

export type RestaurantPaymentProviderDto = {
  restaurantId: string;
  provider: CustomerPaymentProvider;
  enabled: EnabledPaymentMethods;
  bizumMarket: boolean;
  paymentTerminalIp: string | null;
  paypal: {
    configured: boolean;
    verified: boolean;
    clientId: string | null;
    clientIdMasked: string | null;
    hasClientSecret: boolean;
    webhookId: string | null;
    mode: string | null;
    currency: string | null;
    countryCode: string | null;
    lastVerifiedAt: string | null;
  };
  stripe: {
    configured: boolean;
    verified: boolean;
    publishableKey: string | null;
    publishableKeyMasked: string | null;
    hasSecretKey: boolean;
    hasWebhookSecret: boolean;
    mode: string | null;
    lastVerifiedAt: string | null;
  };
  jazzcash: {
    configured: boolean;
    verified: boolean;
    merchantId: string | null;
    merchantIdMasked: string | null;
    hasPassword: boolean;
    hasIntegritySalt: boolean;
    returnUrl: string | null;
    mode: string | null;
    lastVerifiedAt: string | null;
  };
  easypaisa: {
    configured: boolean;
    verified: boolean;
    storeId: string | null;
    storeIdMasked: string | null;
    hasHashKey: boolean;
    username: string | null;
    hasPassword: boolean;
    mode: string | null;
    lastVerifiedAt: string | null;
  };
  bizum: {
    configured: boolean;
    verified: boolean;
    merchantCode: string | null;
    merchantCodeMasked: string | null;
    terminal: string | null;
    hasSecretKey: boolean;
    mode: string | null;
    lastVerifiedAt: string | null;
  };
};

export type PublicRestaurantPaymentConfig = {
  provider: CustomerPaymentProvider;
  ready: boolean;
  currencyCode: string;
  countryCode: string;
  paypal?: {
    clientId: string;
    currency: string;
    mode: 'sandbox' | 'live';
    buyerCountry: string;
  };
  stripe?: {
    publishableKey: string;
    mode: 'test' | 'live';
    currency: string;
  };
  wallets?: {
    jazzcash?: { ready: true };
    easypaisa?: { ready: true };
  };
  bizum?: { ready: true };
  codEnabled: boolean;
};

function paypalDto(
  row: Awaited<
    ReturnType<typeof db.restaurantPayPalCredentials.findUnique>
  > | null
) {
  if (!row) {
    return {
      configured: false,
      verified: false,
      clientId: null,
      clientIdMasked: null,
      hasClientSecret: false,
      webhookId: null,
      mode: null,
      currency: null,
      countryCode: null,
      lastVerifiedAt: null,
    };
  }
  return {
    configured: true,
    verified: row.isVerified,
    clientId: row.clientId,
    clientIdMasked: maskSecret(row.clientId),
    hasClientSecret: Boolean(row.clientSecretEnc),
    webhookId: row.webhookId,
    mode: row.mode,
    currency: row.currency,
    countryCode: row.countryCode,
    lastVerifiedAt: row.lastVerifiedAt?.toISOString() ?? null,
  };
}

function stripeDto(
  row: Awaited<
    ReturnType<typeof db.restaurantStripeCredentials.findUnique>
  > | null
) {
  if (!row) {
    return {
      configured: false,
      verified: false,
      publishableKey: null,
      publishableKeyMasked: null,
      hasSecretKey: false,
      hasWebhookSecret: false,
      mode: null,
      lastVerifiedAt: null,
    };
  }
  return {
    configured: true,
    verified: row.isVerified,
    publishableKey: row.publishableKey,
    publishableKeyMasked: maskSecret(row.publishableKey),
    hasSecretKey: Boolean(row.secretKeyEnc),
    hasWebhookSecret: Boolean(row.webhookSecretEnc),
    mode: row.mode,
    lastVerifiedAt: row.lastVerifiedAt?.toISOString() ?? null,
  };
}

function jazzCashDto(
  row: Awaited<
    ReturnType<typeof db.restaurantJazzCashCredentials.findUnique>
  > | null
) {
  if (!row) {
    return {
      configured: false,
      verified: false,
      merchantId: null,
      merchantIdMasked: null,
      hasPassword: false,
      hasIntegritySalt: false,
      returnUrl: null,
      mode: null,
      lastVerifiedAt: null,
    };
  }
  return {
    configured: true,
    verified: row.isVerified,
    merchantId: row.merchantId,
    merchantIdMasked: maskSecret(row.merchantId),
    hasPassword: Boolean(row.passwordEnc),
    hasIntegritySalt: Boolean(row.integritySaltEnc),
    returnUrl: row.returnUrl ?? null,
    mode: row.mode,
    lastVerifiedAt: row.lastVerifiedAt?.toISOString() ?? null,
  };
}

function easypaisaDto(
  row: Awaited<
    ReturnType<typeof db.restaurantEasypaisaCredentials.findUnique>
  > | null
) {
  if (!row) {
    return {
      configured: false,
      verified: false,
      storeId: null,
      storeIdMasked: null,
      hasHashKey: false,
      username: null,
      hasPassword: false,
      mode: null,
      lastVerifiedAt: null,
    };
  }
  return {
    configured: true,
    verified: row.isVerified,
    storeId: row.storeId,
    storeIdMasked: maskSecret(row.storeId),
    hasHashKey: Boolean(row.hashKeyEnc),
    username: row.username,
    hasPassword: Boolean(row.passwordEnc),
    mode: row.mode,
    lastVerifiedAt: row.lastVerifiedAt?.toISOString() ?? null,
  };
}

function bizumDto(
  row: Awaited<
    ReturnType<typeof db.restaurantBizumCredentials.findUnique>
  > | null
) {
  if (!row) {
    return {
      configured: false,
      verified: false,
      merchantCode: null,
      merchantCodeMasked: null,
      terminal: null,
      hasSecretKey: false,
      mode: null,
      lastVerifiedAt: null,
    };
  }
  return {
    configured: true,
    verified: row.isVerified,
    merchantCode: row.merchantCode,
    merchantCodeMasked: maskSecret(row.merchantCode),
    terminal: row.terminal,
    hasSecretKey: Boolean(row.secretKeyEnc),
    mode: row.mode,
    lastVerifiedAt: row.lastVerifiedAt?.toISOString() ?? null,
  };
}

export function isRestaurantPayPalCredentialsReady(
  row: { clientId: string; clientSecretEnc: string; isVerified: boolean } | null
): boolean {
  return Boolean(row?.clientId && row.clientSecretEnc && row.isVerified);
}

export function isRestaurantStripeCredentialsReady(
  row: {
    publishableKey: string;
    secretKeyEnc: string;
    isVerified: boolean;
  } | null
): boolean {
  return Boolean(row?.publishableKey && row.secretKeyEnc && row.isVerified);
}

export function isRestaurantJazzCashCredentialsReady(
  row: {
    merchantId: string;
    passwordEnc: string;
    integritySaltEnc: string;
    isVerified: boolean;
  } | null
): boolean {
  return Boolean(
    row?.merchantId &&
      row.passwordEnc &&
      row.integritySaltEnc &&
      row.isVerified
  );
}

export function isRestaurantEasypaisaCredentialsReady(
  row: {
    storeId: string;
    hashKeyEnc: string;
    isVerified: boolean;
  } | null
): boolean {
  return Boolean(row?.storeId && row.hashKeyEnc && row.isVerified);
}

export function isRestaurantBizumCredentialsReady(
  row: {
    merchantCode: string;
    terminal: string;
    secretKeyEnc: string;
    isVerified: boolean;
  } | null
): boolean {
  return Boolean(
    row?.merchantCode && row.terminal && row.secretKeyEnc && row.isVerified
  );
}

function legacyProviderFromFlags(
  flags: Pick<EnabledPaymentMethods, 'paypal' | 'stripe' | 'wallets'>,
  current: CustomerPaymentProvider
): CustomerPaymentProvider {
  const active: CustomerPaymentProvider[] = [];
  if (flags.paypal) active.push(CustomerPaymentProvider.PAYPAL);
  if (flags.stripe) active.push(CustomerPaymentProvider.STRIPE);
  if (flags.wallets) active.push(CustomerPaymentProvider.WALLETS);
  if (active.length === 0) return CustomerPaymentProvider.NONE;
  if (active.includes(current)) return current;
  return active[0];
}

async function syncLegacyPaymentProvider(restaurantId: string) {
  const row = await db.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      customerPaymentProvider: true,
      paypalPaymentsEnabled: true,
      stripePaymentsEnabled: true,
      walletPaymentsEnabled: true,
    },
  });
  if (!row) return;
  const next = legacyProviderFromFlags(
    {
      paypal: row.paypalPaymentsEnabled,
      stripe: row.stripePaymentsEnabled,
      wallets: row.walletPaymentsEnabled,
    },
    row.customerPaymentProvider
  );
  if (next === row.customerPaymentProvider) return;
  await db.restaurant.update({
    where: { id: restaurantId },
    data: { customerPaymentProvider: next },
  });
}

export async function getRestaurantPaymentProviderDto(
  restaurantId: string
): Promise<RestaurantPaymentProviderDto> {
  const restaurant = await db.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      customerPaymentProvider: true,
      paypalPaymentsEnabled: true,
      stripePaymentsEnabled: true,
      walletPaymentsEnabled: true,
      bizumPaymentsEnabled: true,
      paymentTerminalIp: true,
      paypalCredentials: true,
      stripeCredentials: true,
      jazzCashCredentials: true,
      easypaisaCredentials: true,
      bizumCredentials: true,
      ...RESTAURANT_REGIONAL_DB_SELECT,
    },
  });
  if (!restaurant) {
    throw new Error('Restaurant not found.');
  }
  const regional = parseRestaurantRegionalSettings(restaurant);
  return {
    restaurantId,
    provider: restaurant.customerPaymentProvider,
    enabled: {
      paypal: restaurant.paypalPaymentsEnabled,
      stripe: restaurant.stripePaymentsEnabled,
      wallets: restaurant.walletPaymentsEnabled,
      bizum: restaurant.bizumPaymentsEnabled,
    },
    bizumMarket: isBizumMarket(regional.countryCode, regional.currencyCode),
    paymentTerminalIp: restaurant.paymentTerminalIp ?? null,
    paypal: paypalDto(restaurant.paypalCredentials),
    stripe: stripeDto(restaurant.stripeCredentials),
    jazzcash: jazzCashDto(restaurant.jazzCashCredentials),
    easypaisa: easypaisaDto(restaurant.easypaisaCredentials),
    bizum: bizumDto(restaurant.bizumCredentials),
  };
}

export async function setRestaurantPaymentProvider(
  restaurantId: string,
  provider: CustomerPaymentProvider,
  paymentTerminalIp?: string | null
) {
  if (provider === CustomerPaymentProvider.PAYPAL) {
    const creds = await db.restaurantPayPalCredentials.findUnique({
      where: { restaurantId },
    });
    if (!isRestaurantPayPalCredentialsReady(creds)) {
      throw new Error(
        'Save and verify PayPal credentials before activating PayPal.'
      );
    }
  }
  if (provider === CustomerPaymentProvider.STRIPE) {
    const creds = await db.restaurantStripeCredentials.findUnique({
      where: { restaurantId },
    });
    if (!isRestaurantStripeCredentialsReady(creds)) {
      throw new Error(
        'Save and verify Stripe credentials before activating Stripe.'
      );
    }
  }
  if (provider === CustomerPaymentProvider.WALLETS) {
    const [jazz, easy] = await Promise.all([
      db.restaurantJazzCashCredentials.findUnique({ where: { restaurantId } }),
      db.restaurantEasypaisaCredentials.findUnique({ where: { restaurantId } }),
    ]);
    if (
      !isRestaurantJazzCashCredentialsReady(jazz) &&
      !isRestaurantEasypaisaCredentialsReady(easy)
    ) {
      throw new Error(
        'Save and verify JazzCash and/or Easypaisa credentials before activating wallets.'
      );
    }
  }

  const enabled = {
    paypal: provider === CustomerPaymentProvider.PAYPAL,
    stripe: provider === CustomerPaymentProvider.STRIPE,
    wallets: provider === CustomerPaymentProvider.WALLETS,
    bizum: false,
  };
  const current = await db.restaurant.findUnique({
    where: { id: restaurantId },
    select: { bizumPaymentsEnabled: true },
  });
  await db.restaurant.update({
    where: { id: restaurantId },
    data: {
      customerPaymentProvider: provider,
      paypalPaymentsEnabled: enabled.paypal,
      stripePaymentsEnabled: enabled.stripe,
      walletPaymentsEnabled: enabled.wallets,
      bizumPaymentsEnabled:
        provider === CustomerPaymentProvider.NONE
          ? false
          : (current?.bizumPaymentsEnabled ?? false),
      ...(paymentTerminalIp !== undefined
        ? { paymentTerminalIp: paymentTerminalIp?.trim() || null }
        : {}),
    },
  });
}

export async function setRestaurantEnabledPaymentMethods(
  restaurantId: string,
  enabled: EnabledPaymentMethods,
  paymentTerminalIp?: string | null
) {
  const restaurant = await db.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      customerPaymentProvider: true,
      paypalCredentials: true,
      stripeCredentials: true,
      jazzCashCredentials: true,
      easypaisaCredentials: true,
      bizumCredentials: true,
      ...RESTAURANT_REGIONAL_DB_SELECT,
    },
  });
  if (!restaurant) throw new Error('Restaurant not found.');

  if (
    enabled.paypal &&
    !isRestaurantPayPalCredentialsReady(restaurant.paypalCredentials)
  ) {
    throw new Error('Save and verify PayPal credentials before turning PayPal on.');
  }
  if (
    enabled.stripe &&
    !isRestaurantStripeCredentialsReady(restaurant.stripeCredentials)
  ) {
    throw new Error('Save and verify Stripe credentials before turning Stripe on.');
  }
  if (
    enabled.wallets &&
    !isRestaurantJazzCashCredentialsReady(restaurant.jazzCashCredentials) &&
    !isRestaurantEasypaisaCredentialsReady(restaurant.easypaisaCredentials)
  ) {
    throw new Error(
      'Save and verify JazzCash and/or Easypaisa credentials before turning wallets on.'
    );
  }
  if (enabled.bizum) {
    if (!isRestaurantBizumCredentialsReady(restaurant.bizumCredentials)) {
      throw new Error('Save and verify Bizum credentials before turning Bizum on.');
    }
    const regional = parseRestaurantRegionalSettings(restaurant);
    if (!isBizumMarket(regional.countryCode, regional.currencyCode)) {
      throw new Error(
        'Bizum can be turned on only when the restaurant country is Spain and the currency is EUR.'
      );
    }
  }

  await db.restaurant.update({
    where: { id: restaurantId },
    data: {
      paypalPaymentsEnabled: enabled.paypal,
      stripePaymentsEnabled: enabled.stripe,
      walletPaymentsEnabled: enabled.wallets,
      bizumPaymentsEnabled: enabled.bizum,
      customerPaymentProvider: legacyProviderFromFlags(
        enabled,
        restaurant.customerPaymentProvider
      ),
      ...(paymentTerminalIp !== undefined
        ? { paymentTerminalIp: paymentTerminalIp?.trim() || null }
        : {}),
    },
  });
}

export async function getRestaurantPayPalRuntimeConfigBySlug(
  slug: string
): Promise<{
  restaurantId: string;
  slug: string;
  provider: CustomerPaymentProvider;
  config: RestaurantPayPalRuntimeConfig;
} | null> {
  const restaurant = await db.restaurant.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      customerPaymentProvider: true,
      paypalPaymentsEnabled: true,
      paypalCredentials: true,
      ...RESTAURANT_REGIONAL_DB_SELECT,
    },
  });
  if (
    !restaurant ||
    !restaurant.paypalPaymentsEnabled ||
    !isRestaurantPayPalCredentialsReady(restaurant.paypalCredentials)
  ) {
    return null;
  }
  const creds = restaurant.paypalCredentials!;
  const regional = parseRestaurantRegionalSettings(restaurant);
  return {
    restaurantId: restaurant.id,
    slug: restaurant.slug,
    provider: restaurant.customerPaymentProvider,
    config: toRestaurantPayPalRuntimeConfig({
      clientId: creds.clientId,
      clientSecret: decryptSecret(creds.clientSecretEnc),
      mode: creds.mode,
      currency: creds.currency || regional.currencyCode,
      // Restaurant regional country (ES/PK) is the source of truth so Spanish
      // stores are not stuck on the old PayPal default of DE.
      countryCode: regional.countryCode || creds.countryCode,
    }),
  };
}

export async function getRestaurantPayPalRuntimeConfigByRestaurantId(
  restaurantId: string
): Promise<RestaurantPayPalRuntimeConfig | null> {
  const row = await db.restaurantPayPalCredentials.findUnique({
    where: { restaurantId },
  });
  if (!isRestaurantPayPalCredentialsReady(row)) return null;
  return toRestaurantPayPalRuntimeConfig({
    clientId: row!.clientId,
    clientSecret: decryptSecret(row!.clientSecretEnc),
    mode: row!.mode,
    currency: row!.currency,
    countryCode: row!.countryCode,
  });
}

export async function getRestaurantStripeRuntimeConfigBySlug(
  slug: string
): Promise<{
  restaurantId: string;
  slug: string;
  provider: CustomerPaymentProvider;
  config: RestaurantStripeRuntimeConfig;
} | null> {
  const restaurant = await db.restaurant.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      customerPaymentProvider: true,
      stripePaymentsEnabled: true,
      stripeCredentials: true,
    },
  });
  if (
    !restaurant ||
    !restaurant.stripePaymentsEnabled ||
    !isRestaurantStripeCredentialsReady(restaurant.stripeCredentials)
  ) {
    return null;
  }
  const creds = restaurant.stripeCredentials!;
  return {
    restaurantId: restaurant.id,
    slug: restaurant.slug,
    provider: restaurant.customerPaymentProvider,
    config: toRestaurantStripeRuntimeConfig({
      publishableKey: creds.publishableKey,
      secretKey: decryptSecret(creds.secretKeyEnc),
      webhookSecret: creds.webhookSecretEnc
        ? decryptSecret(creds.webhookSecretEnc)
        : null,
      mode: creds.mode,
    }),
  };
}

export async function getRestaurantStripeRuntimeConfigByRestaurantId(
  restaurantId: string
): Promise<RestaurantStripeRuntimeConfig | null> {
  const row = await db.restaurantStripeCredentials.findUnique({
    where: { restaurantId },
  });
  if (!isRestaurantStripeCredentialsReady(row)) return null;
  return toRestaurantStripeRuntimeConfig({
    publishableKey: row!.publishableKey,
    secretKey: decryptSecret(row!.secretKeyEnc),
    webhookSecret: row!.webhookSecretEnc
      ? decryptSecret(row!.webhookSecretEnc)
      : null,
    mode: row!.mode,
  });
}

export async function getRestaurantJazzCashRuntimeConfigBySlug(
  slug: string
): Promise<{
  restaurantId: string;
  slug: string;
  provider: CustomerPaymentProvider;
  config: RestaurantJazzCashRuntimeConfig;
} | null> {
  const restaurant = await db.restaurant.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      customerPaymentProvider: true,
      walletPaymentsEnabled: true,
      jazzCashCredentials: true,
    },
  });
  if (
    !restaurant ||
    !restaurant.walletPaymentsEnabled ||
    !isRestaurantJazzCashCredentialsReady(restaurant.jazzCashCredentials)
  ) {
    return null;
  }
  const creds = restaurant.jazzCashCredentials!;
  return {
    restaurantId: restaurant.id,
    slug: restaurant.slug,
    provider: restaurant.customerPaymentProvider,
    config: toRestaurantJazzCashRuntimeConfig({
      merchantId: creds.merchantId,
      password: decryptSecret(creds.passwordEnc),
      integritySalt: decryptSecret(creds.integritySaltEnc),
      mode: creds.mode,
      returnUrl: creds.returnUrl,
    }),
  };
}

export async function getRestaurantJazzCashRuntimeConfigByRestaurantId(
  restaurantId: string
): Promise<RestaurantJazzCashRuntimeConfig | null> {
  const restaurant = await db.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      customerPaymentProvider: true,
      walletPaymentsEnabled: true,
      jazzCashCredentials: true,
    },
  });
  if (
    !restaurant ||
    !restaurant.walletPaymentsEnabled ||
    !isRestaurantJazzCashCredentialsReady(restaurant.jazzCashCredentials)
  ) {
    return null;
  }
  const creds = restaurant.jazzCashCredentials!;
  return toRestaurantJazzCashRuntimeConfig({
    merchantId: creds.merchantId,
    password: decryptSecret(creds.passwordEnc),
    integritySalt: decryptSecret(creds.integritySaltEnc),
    mode: creds.mode,
    returnUrl: creds.returnUrl,
  });
}

export async function getRestaurantEasypaisaRuntimeConfigBySlug(
  slug: string
): Promise<{
  restaurantId: string;
  slug: string;
  provider: CustomerPaymentProvider;
  config: RestaurantEasypaisaRuntimeConfig;
} | null> {
  const restaurant = await db.restaurant.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      customerPaymentProvider: true,
      walletPaymentsEnabled: true,
      easypaisaCredentials: true,
    },
  });
  if (
    !restaurant ||
    !restaurant.walletPaymentsEnabled ||
    !isRestaurantEasypaisaCredentialsReady(restaurant.easypaisaCredentials)
  ) {
    return null;
  }
  const creds = restaurant.easypaisaCredentials!;
  return {
    restaurantId: restaurant.id,
    slug: restaurant.slug,
    provider: restaurant.customerPaymentProvider,
    config: toRestaurantEasypaisaRuntimeConfig({
      storeId: creds.storeId,
      hashKey: decryptSecret(creds.hashKeyEnc),
      username: creds.username,
      password: creds.passwordEnc ? decryptSecret(creds.passwordEnc) : null,
      mode: creds.mode,
    }),
  };
}

export async function getRestaurantEasypaisaRuntimeConfigByRestaurantId(
  restaurantId: string
): Promise<RestaurantEasypaisaRuntimeConfig | null> {
  const restaurant = await db.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      customerPaymentProvider: true,
      walletPaymentsEnabled: true,
      easypaisaCredentials: true,
    },
  });
  if (
    !restaurant ||
    !restaurant.walletPaymentsEnabled ||
    !isRestaurantEasypaisaCredentialsReady(restaurant.easypaisaCredentials)
  ) {
    return null;
  }
  const creds = restaurant.easypaisaCredentials!;
  return toRestaurantEasypaisaRuntimeConfig({
    storeId: creds.storeId,
    hashKey: decryptSecret(creds.hashKeyEnc),
    username: creds.username,
    password: creds.passwordEnc ? decryptSecret(creds.passwordEnc) : null,
    mode: creds.mode,
  });
}

export async function getPublicRestaurantPaymentConfigBySlug(
  slug: string
): Promise<PublicRestaurantPaymentConfig | null> {
  const restaurant = await db.restaurant.findUnique({
    where: { slug },
    select: {
      customerPaymentProvider: true,
      paypalPaymentsEnabled: true,
      stripePaymentsEnabled: true,
      walletPaymentsEnabled: true,
      bizumPaymentsEnabled: true,
      codEnabled: true,
      paypalCredentials: true,
      stripeCredentials: true,
      jazzCashCredentials: true,
      easypaisaCredentials: true,
      bizumCredentials: true,
      ...RESTAURANT_REGIONAL_DB_SELECT,
    },
  });
  if (!restaurant) return null;

  const regional = parseRestaurantRegionalSettings(restaurant);
  const restaurantCurrency = toPayPalCurrencyCode(regional.currencyCode);
  const restaurantCountry = regional.countryCode;
  const config: PublicRestaurantPaymentConfig = {
    provider: restaurant.customerPaymentProvider,
    ready: false,
    currencyCode: restaurantCurrency,
    countryCode: restaurantCountry,
    codEnabled: restaurant.codEnabled,
  };

  if (
    restaurant.paypalPaymentsEnabled &&
    isRestaurantPayPalCredentialsReady(restaurant.paypalCredentials)
  ) {
    const creds = restaurant.paypalCredentials!;
    const paypalCurrency = toPayPalCurrencyCode(
      creds.currency || restaurantCurrency
    );
    const paypalCountry = resolvePayPalBuyerCountry(
      restaurantCountry || creds.countryCode,
      paypalCurrency
    );
    config.currencyCode = paypalCurrency;
    config.countryCode = paypalCountry;
    config.paypal = {
      clientId: creds.clientId,
      currency: paypalCurrency,
      mode: normalizePayPalMode(creds.mode),
      buyerCountry: paypalCountry,
    };
  }

  if (
    restaurant.stripePaymentsEnabled &&
    isRestaurantStripeCredentialsReady(restaurant.stripeCredentials)
  ) {
    const creds = restaurant.stripeCredentials!;
    config.stripe = {
      publishableKey: creds.publishableKey,
      mode: normalizeStripeMode(creds.mode, creds.publishableKey, undefined),
      currency: restaurantCurrency,
    };
  }

  if (restaurant.walletPaymentsEnabled) {
    const jazzReady = isRestaurantJazzCashCredentialsReady(
      restaurant.jazzCashCredentials
    );
    const easyReady = isRestaurantEasypaisaCredentialsReady(
      restaurant.easypaisaCredentials
    );
    const wallets: PublicRestaurantPaymentConfig['wallets'] = {};
    if (jazzReady) wallets.jazzcash = { ready: true };
    if (easyReady) wallets.easypaisa = { ready: true };
    if (jazzReady || easyReady) config.wallets = wallets;
  }

  if (
    restaurant.bizumPaymentsEnabled &&
    isRestaurantBizumCredentialsReady(restaurant.bizumCredentials) &&
    isBizumMarket(restaurantCountry, restaurantCurrency)
  ) {
    config.bizum = { ready: true };
  }

  config.ready = Boolean(
    config.paypal || config.stripe || config.wallets || config.bizum
  );
  return config;
}

export async function getRestaurantBizumRuntimeConfigBySlug(
  slug: string
): Promise<{
  restaurantId: string;
  slug: string;
  config: RestaurantBizumRuntimeConfig;
} | null> {
  const restaurant = await db.restaurant.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      bizumPaymentsEnabled: true,
      bizumCredentials: true,
      ...RESTAURANT_REGIONAL_DB_SELECT,
    },
  });
  if (
    !restaurant ||
    !restaurant.bizumPaymentsEnabled ||
    !isRestaurantBizumCredentialsReady(restaurant.bizumCredentials)
  ) {
    return null;
  }
  const regional = parseRestaurantRegionalSettings(restaurant);
  if (!isBizumMarket(regional.countryCode, regional.currencyCode)) return null;
  return bizumRuntimeFromRow(restaurant.id, restaurant.slug, restaurant.bizumCredentials!);
}

export async function getRestaurantBizumRuntimeConfigByRestaurantId(
  restaurantId: string
): Promise<RestaurantBizumRuntimeConfig | null> {
  const restaurant = await db.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      bizumPaymentsEnabled: true,
      bizumCredentials: true,
      ...RESTAURANT_REGIONAL_DB_SELECT,
    },
  });
  if (
    !restaurant ||
    !restaurant.bizumPaymentsEnabled ||
    !isRestaurantBizumCredentialsReady(restaurant.bizumCredentials)
  ) {
    return null;
  }
  const regional = parseRestaurantRegionalSettings(restaurant);
  if (!isBizumMarket(regional.countryCode, regional.currencyCode)) return null;
  return bizumRuntimeFromRow(restaurantId, '', restaurant.bizumCredentials!).config;
}

function bizumRuntimeFromRow(
  restaurantId: string,
  slug: string,
  creds: {
    merchantCode: string;
    terminal: string;
    secretKeyEnc: string;
    mode: string;
  }
) {
  return {
    restaurantId,
    slug,
    config: {
      merchantCode: padBizumMerchantCode(creds.merchantCode),
      terminal: padBizumTerminal(creds.terminal),
      secretKey: decryptSecret(creds.secretKeyEnc),
      mode: normalizeBizumMode(creds.mode),
    } satisfies RestaurantBizumRuntimeConfig,
  };
}

export async function upsertRestaurantPayPalCredentials(params: {
  restaurantId: string;
  clientId: string;
  clientSecret?: string;
  webhookId?: string | null;
  mode: string;
  currency: string;
  countryCode: string;
  isVerified: boolean;
}) {
  const existing = await db.restaurantPayPalCredentials.findUnique({
    where: { restaurantId: params.restaurantId },
  });
  const clientSecret =
    params.clientSecret?.trim() ||
    (existing ? decryptSecret(existing.clientSecretEnc) : '');
  if (!clientSecret) {
    throw new Error('Client secret is required.');
  }

  const countryCode = normalizePayPalCountryCode(
    params.countryCode,
    resolvePayPalBuyerCountry(null, params.currency)
  );

  const row = await db.restaurantPayPalCredentials.upsert({
    where: { restaurantId: params.restaurantId },
    create: {
      restaurantId: params.restaurantId,
      clientId: params.clientId.trim(),
      clientSecretEnc: encryptSecret(clientSecret),
      webhookId: params.webhookId?.trim() || null,
      mode: normalizePayPalMode(params.mode),
      currency: params.currency.trim().toUpperCase() || 'EUR',
      countryCode,
      isVerified: params.isVerified,
      lastVerifiedAt: params.isVerified ? new Date() : null,
    },
    update: {
      clientId: params.clientId.trim(),
      clientSecretEnc: encryptSecret(clientSecret),
      webhookId: params.webhookId?.trim() || null,
      mode: normalizePayPalMode(params.mode),
      currency: params.currency.trim().toUpperCase() || 'EUR',
      countryCode,
      isVerified: params.isVerified,
      lastVerifiedAt: params.isVerified ? new Date() : null,
    },
  });
  return paypalDto(row);
}

export async function upsertRestaurantStripeCredentials(params: {
  restaurantId: string;
  publishableKey: string;
  secretKey?: string;
  webhookSecret?: string | null;
  mode: string;
  isVerified: boolean;
}) {
  const existing = await db.restaurantStripeCredentials.findUnique({
    where: { restaurantId: params.restaurantId },
  });
  const secretKey =
    params.secretKey?.trim() ||
    (existing ? decryptSecret(existing.secretKeyEnc) : '');
  if (!secretKey) {
    throw new Error('Secret key is required.');
  }

  const webhookSecret =
    params.webhookSecret === undefined
      ? existing?.webhookSecretEnc
        ? decryptSecret(existing.webhookSecretEnc)
        : null
      : params.webhookSecret?.trim() || null;

  const row = await db.restaurantStripeCredentials.upsert({
    where: { restaurantId: params.restaurantId },
    create: {
      restaurantId: params.restaurantId,
      publishableKey: params.publishableKey.trim(),
      secretKeyEnc: encryptSecret(secretKey),
      webhookSecretEnc: webhookSecret ? encryptSecret(webhookSecret) : null,
      mode: normalizeStripeMode(
        params.mode,
        params.publishableKey,
        secretKey
      ),
      isVerified: params.isVerified,
      lastVerifiedAt: params.isVerified ? new Date() : null,
    },
    update: {
      publishableKey: params.publishableKey.trim(),
      secretKeyEnc: encryptSecret(secretKey),
      webhookSecretEnc: webhookSecret ? encryptSecret(webhookSecret) : null,
      mode: normalizeStripeMode(
        params.mode,
        params.publishableKey,
        secretKey
      ),
      isVerified: params.isVerified,
      lastVerifiedAt: params.isVerified ? new Date() : null,
    },
  });
  return stripeDto(row);
}

export async function upsertRestaurantJazzCashCredentials(params: {
  restaurantId: string;
  merchantId: string;
  password?: string;
  integritySalt?: string;
  returnUrl?: string | null;
  mode: string;
  isVerified: boolean;
}) {
  const existing = await db.restaurantJazzCashCredentials.findUnique({
    where: { restaurantId: params.restaurantId },
  });
  const password =
    params.password?.trim() ||
    (existing ? decryptSecret(existing.passwordEnc) : '');
  const integritySalt =
    params.integritySalt?.trim() ||
    (existing ? decryptSecret(existing.integritySaltEnc) : '');
  if (!password) throw new Error('Password is required.');
  if (!integritySalt) throw new Error('Integrity salt is required.');

  const returnUrl =
    params.returnUrl === undefined
      ? existing?.returnUrl ?? null
      : params.returnUrl?.trim() || null;

  const row = await db.restaurantJazzCashCredentials.upsert({
    where: { restaurantId: params.restaurantId },
    create: {
      restaurantId: params.restaurantId,
      merchantId: params.merchantId.trim(),
      passwordEnc: encryptSecret(password),
      integritySaltEnc: encryptSecret(integritySalt),
      returnUrl,
      mode: normalizeJazzCashMode(params.mode),
      isVerified: params.isVerified,
      lastVerifiedAt: params.isVerified ? new Date() : null,
    },
    update: {
      merchantId: params.merchantId.trim(),
      passwordEnc: encryptSecret(password),
      integritySaltEnc: encryptSecret(integritySalt),
      returnUrl,
      mode: normalizeJazzCashMode(params.mode),
      isVerified: params.isVerified,
      lastVerifiedAt: params.isVerified ? new Date() : null,
    },
  });
  return jazzCashDto(row);
}

export async function upsertRestaurantEasypaisaCredentials(params: {
  restaurantId: string;
  storeId: string;
  hashKey?: string;
  username?: string | null;
  password?: string | null;
  mode: string;
  isVerified: boolean;
}) {
  const existing = await db.restaurantEasypaisaCredentials.findUnique({
    where: { restaurantId: params.restaurantId },
  });
  const hashKey =
    params.hashKey?.trim() ||
    (existing ? decryptSecret(existing.hashKeyEnc) : '');
  if (!hashKey) throw new Error('Hash key is required.');

  const password =
    params.password === undefined
      ? existing?.passwordEnc
        ? decryptSecret(existing.passwordEnc)
        : null
      : params.password?.trim() || null;

  const username =
    params.username === undefined
      ? existing?.username ?? null
      : params.username?.trim() || null;

  const row = await db.restaurantEasypaisaCredentials.upsert({
    where: { restaurantId: params.restaurantId },
    create: {
      restaurantId: params.restaurantId,
      storeId: params.storeId.trim(),
      hashKeyEnc: encryptSecret(hashKey),
      username,
      passwordEnc: password ? encryptSecret(password) : null,
      mode: normalizeEasypaisaMode(params.mode),
      isVerified: params.isVerified,
      lastVerifiedAt: params.isVerified ? new Date() : null,
    },
    update: {
      storeId: params.storeId.trim(),
      hashKeyEnc: encryptSecret(hashKey),
      username,
      passwordEnc: password ? encryptSecret(password) : null,
      mode: normalizeEasypaisaMode(params.mode),
      isVerified: params.isVerified,
      lastVerifiedAt: params.isVerified ? new Date() : null,
    },
  });
  return easypaisaDto(row);
}

export async function deleteRestaurantPayPalCredentials(restaurantId: string) {
  await db.restaurantPayPalCredentials.deleteMany({ where: { restaurantId } });
  await db.restaurant.updateMany({
    where: { id: restaurantId },
    data: { paypalPaymentsEnabled: false },
  });
  await syncLegacyPaymentProvider(restaurantId);
}

export async function deleteRestaurantStripeCredentials(restaurantId: string) {
  await db.restaurantStripeCredentials.deleteMany({ where: { restaurantId } });
  await db.restaurant.updateMany({
    where: { id: restaurantId },
    data: { stripePaymentsEnabled: false },
  });
  await syncLegacyPaymentProvider(restaurantId);
}

async function maybeDisableWalletsIfNoneReady(restaurantId: string) {
  const [jazz, easy] = await Promise.all([
    db.restaurantJazzCashCredentials.findUnique({ where: { restaurantId } }),
    db.restaurantEasypaisaCredentials.findUnique({ where: { restaurantId } }),
  ]);
  if (
    isRestaurantJazzCashCredentialsReady(jazz) ||
    isRestaurantEasypaisaCredentialsReady(easy)
  ) {
    return;
  }
  await db.restaurant.updateMany({
    where: { id: restaurantId },
    data: { walletPaymentsEnabled: false },
  });
  await syncLegacyPaymentProvider(restaurantId);
}

export async function deleteRestaurantJazzCashCredentials(
  restaurantId: string
) {
  await db.restaurantJazzCashCredentials.deleteMany({ where: { restaurantId } });
  await maybeDisableWalletsIfNoneReady(restaurantId);
}

export async function deleteRestaurantEasypaisaCredentials(
  restaurantId: string
) {
  await db.restaurantEasypaisaCredentials.deleteMany({
    where: { restaurantId },
  });
  await maybeDisableWalletsIfNoneReady(restaurantId);
}

export async function upsertRestaurantBizumCredentials(params: {
  restaurantId: string;
  merchantCode: string;
  terminal: string;
  secretKey?: string;
  mode: string;
  isVerified: boolean;
}) {
  const existing = await db.restaurantBizumCredentials.findUnique({
    where: { restaurantId: params.restaurantId },
  });
  const secretKey =
    params.secretKey?.trim() ||
    (existing ? decryptSecret(existing.secretKeyEnc) : '');
  if (!secretKey) throw new Error('Secret key is required.');

  const row = await db.restaurantBizumCredentials.upsert({
    where: { restaurantId: params.restaurantId },
    create: {
      restaurantId: params.restaurantId,
      merchantCode: params.merchantCode.trim(),
      terminal: params.terminal.trim(),
      secretKeyEnc: encryptSecret(secretKey),
      mode: normalizeBizumMode(params.mode),
      isVerified: params.isVerified,
      lastVerifiedAt: params.isVerified ? new Date() : null,
    },
    update: {
      merchantCode: params.merchantCode.trim(),
      terminal: params.terminal.trim(),
      secretKeyEnc: encryptSecret(secretKey),
      mode: normalizeBizumMode(params.mode),
      isVerified: params.isVerified,
      lastVerifiedAt: params.isVerified ? new Date() : null,
    },
  });
  return bizumDto(row);
}

export async function deleteRestaurantBizumCredentials(restaurantId: string) {
  await db.restaurantBizumCredentials.deleteMany({ where: { restaurantId } });
  await db.restaurant.updateMany({
    where: { id: restaurantId },
    data: { bizumPaymentsEnabled: false },
  });
}
