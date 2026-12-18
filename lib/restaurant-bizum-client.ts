import crypto from 'crypto';

/**
 * Bizum Comercio as issued by Spanish banks: a Redsys virtual POS with
 * payment method "z". Each restaurant stores its own merchant code, terminal,
 * and Base64 signing key. Test and live hosts are the bank's documented ones.
 */

export type BizumMode = 'test' | 'live';

export type RestaurantBizumRuntimeConfig = {
  merchantCode: string;
  terminal: string;
  secretKey: string;
  mode: BizumMode;
};

const GATEWAY = {
  test: {
    redirect: 'https://sis-t.redsys.es:25443/sis/realizarPago',
    rtpCheck: 'https://sis-t.redsys.es:25443/sis/rest/RTP/checkRtpUsuario',
    rtpPay: 'https://sis-t.redsys.es:25443/sis/rest/RTP/trataPeticionREST',
    rtpBackup: 'https://sis-t.redsys.es:25443/sis/rest/RTP/respaldarUsuarioRTP',
    rtpValidate: 'https://sis-t.redsys.es:25443/sis/rest/RTP/validarRespaldoUsuarioRTP',
  },
  live: {
    redirect: 'https://sis.redsys.es/sis/realizarPago',
    rtpCheck: 'https://sis.redsys.es/sis/rest/RTP/checkRtpUsuario',
    rtpPay: 'https://sis.redsys.es/sis/rest/RTP/trataPeticionREST',
    rtpBackup: 'https://sis.redsys.es/sis/rest/RTP/respaldarUsuarioRTP',
    rtpValidate: 'https://sis.redsys.es/sis/rest/RTP/validarRespaldoUsuarioRTP',
  },
} as const;

const SIGNATURE_ERRORS = new Set(['SIS0041', 'SIS0042', 'SIS0093']);
const MERCHANT_ERRORS = new Set([
  'SIS0007',
  'SIS0008',
  'SIS0009',
  'SIS0010',
  'SIS0011',
  'SIS0051',
]);

export function normalizeBizumMode(value: string | null | undefined): BizumMode {
  return value === 'live' ? 'live' : 'test';
}

export function isBizumMarket(
  countryCode: string | null | undefined,
  currencyCode: string | null | undefined
): boolean {
  return (
    (countryCode ?? '').trim().toUpperCase() === 'ES' &&
    (currencyCode ?? '').trim().toUpperCase() === 'EUR'
  );
}

/** Spanish mobile, stored as +34 followed by 9 digits starting with 6 or 7. */
export function normalizeBizumPhone(raw: string | null | undefined): string | null {
  const compact = (raw ?? '').trim().replace(/[\s()-]/g, '');
  if (!compact) return null;
  let digits = compact;
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('34') && digits.length === 11) digits = digits.slice(2);
  if (!/^[67]\d{8}$/.test(digits)) return null;
  return `+34${digits}`;
}

/** Redsys FUC is 9 digits. Shorter codes are left-padded with zeros. */
export function padBizumMerchantCode(value: string): string {
  const merchantCode = value.trim();
  if (!/^\d{1,9}$/.test(merchantCode)) {
    throw new Error(
      'Merchant code must be the numeric FUC from your bank (up to 9 digits).'
    );
  }
  return merchantCode.padStart(9, '0');
}

/** Redsys terminal is 3 digits. Shorter numbers are left-padded with zeros. */
export function padBizumTerminal(value: string): string {
  const terminal = value.trim();
  if (!/^\d{1,3}$/.test(terminal)) {
    throw new Error('Terminal must be 1 to 3 digits.');
  }
  return terminal.padStart(3, '0');
}

export class BizumRequestError extends Error {
  /** True when the bank refused the operation. False when the outcome is still unknown. */
  readonly definite: boolean;

  constructor(message: string, definite: boolean) {
    super(message);
    this.name = 'BizumRequestError';
    this.definite = definite;
  }
}

export function assertBizumMerchantFields(params: {
  merchantCode: string;
  terminal: string;
  secretKey: string;
}): { merchantCode: string; terminal: string; secretKey: string } {
  const merchantCode = padBizumMerchantCode(params.merchantCode);
  const terminal = padBizumTerminal(params.terminal);
  const secretKey = params.secretKey.trim().replace(/\s/g, '');
  decodeMerchantKey(secretKey);
  return { merchantCode, terminal, secretKey };
}

export function amountToBizumCents(amountMajor: number): string {
  const cents = Math.round(amountMajor * 100);
  if (!Number.isFinite(cents) || cents <= 0 || cents > 99999999) {
    throw new Error('Bizum amount must be a positive euro total.');
  }
  return String(cents);
}

/** 4–12 alphanumeric characters, and the first four are digits. */
export function makeBizumOrderId(): string {
  const stamp = Date.now().toString().slice(-8);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${stamp}${rand}`.slice(0, 12);
}

export function bizumRedirectUrl(mode: BizumMode): string {
  return GATEWAY[mode].redirect;
}

export function buildBizumRedirectForm(params: {
  config: RestaurantBizumRuntimeConfig;
  amountMajor: number;
  orderId: string;
  merchantUrl: string;
  urlOk: string;
  urlKo: string;
  phone?: string | null;
  productDescription?: string;
}): { gatewayUrl: string; fields: Record<string, string> } {
  const phone = params.phone ? normalizeBizumPhone(params.phone) : null;
  const merchant: Record<string, string> = {
    DS_MERCHANT_AMOUNT: amountToBizumCents(params.amountMajor),
    DS_MERCHANT_ORDER: params.orderId,
    DS_MERCHANT_MERCHANTCODE: params.config.merchantCode,
    DS_MERCHANT_CURRENCY: '978',
    DS_MERCHANT_TRANSACTIONTYPE: '0',
    DS_MERCHANT_TERMINAL: params.config.terminal,
    DS_MERCHANT_PAYMETHODS: 'z',
    DS_MERCHANT_OPERATIONTYPE: '0',
    DS_MERCHANT_MERCHANTURL: params.merchantUrl,
    DS_MERCHANT_URLOK: params.urlOk,
    DS_MERCHANT_URLKO: params.urlKo,
  };
  if (phone) merchant.DS_MERCHANT_BIZUM_MOBILENUMBER = phone;
  const description = params.productDescription?.trim();
  if (description) {
    merchant.DS_MERCHANT_PRODUCTDESCRIPTION = description.slice(0, 125);
  }
  return {
    gatewayUrl: bizumRedirectUrl(params.config.mode),
    fields: signMerchantParameters(
      merchant,
      params.orderId,
      params.config.secretKey
    ),
  };
}

export type BizumGatewayResult = {
  params: Record<string, string>;
  errorCode: string | null;
};

export async function testBizumCredentials(
  config: RestaurantBizumRuntimeConfig
): Promise<void> {
  const orderId = makeBizumOrderId();
  const result = await postSigned(
    GATEWAY[config.mode].rtpCheck,
    {
      DS_MERCHANT_ORDER: orderId,
      DS_MERCHANT_MERCHANTCODE: config.merchantCode,
      DS_MERCHANT_TERMINAL: config.terminal,
      DS_MERCHANT_BIZUM_MOBILENUMBER: '+34700000000',
    },
    orderId,
    config.secretKey
  );
  assertBankAcceptedCredentials(result);
}

export async function startBizumRtpPayment(params: {
  config: RestaurantBizumRuntimeConfig;
  amountMajor: number;
  orderId: string;
  phone: string;
  merchantUrl: string;
}): Promise<BizumGatewayResult> {
  const phone = normalizeBizumPhone(params.phone);
  if (!phone) {
    throw new Error('Enter a Spanish mobile number that starts with 6 or 7.');
  }
  const result = await postSigned(
    GATEWAY[params.config.mode].rtpPay,
    {
      DS_MERCHANT_AMOUNT: amountToBizumCents(params.amountMajor),
      DS_MERCHANT_ORDER: params.orderId,
      DS_MERCHANT_MERCHANTCODE: params.config.merchantCode,
      DS_MERCHANT_CURRENCY: '978',
      DS_MERCHANT_TRANSACTIONTYPE: '0',
      DS_MERCHANT_TERMINAL: params.config.terminal,
      DS_MERCHANT_PAYMETHODS: 'z',
      DS_MERCHANT_OPERATIONTYPE: '0',
      DS_MERCHANT_BIZUM_MOBILENUMBER: phone,
      DS_MERCHANT_MERCHANTURL: params.merchantUrl,
    },
    params.orderId,
    params.config.secretKey
  );
  if (result.errorCode) {
    throw new BizumRequestError(bizumErrorMessage(result.errorCode, result.params), true);
  }
  const rtp = pickParam(result.params, 'Ds_RtpResponse');
  const response = pickParam(result.params, 'Ds_Response');
  if (rtp === 'BIZ00233') return result;
  if (rtp && rtp !== 'BIZ00000') {
    throw new BizumRequestError(bizumErrorMessage(rtp, result.params), true);
  }
  if (
    !response ||
    isBizumResponseSuccessful(response) ||
    isBizumPendingResponse(response)
  ) {
    return result;
  }
  throw new BizumRequestError(bizumErrorMessage(response, result.params), true);
}

/** 9998 and 0900 mean the bank is still waiting for the customer. */
function isBizumPendingResponse(code: string): boolean {
  const value = code.trim();
  return value === '9998' || value === '0900';
}

/** BIZ00233: the bank app could not authenticate, and an OTP backup is allowed. */
export function bizumBackupRequired(params: Record<string, string>): boolean {
  return pickParam(params, 'Ds_RtpResponse') === 'BIZ00233';
}

function backupMerchant(params: {
  config: RestaurantBizumRuntimeConfig;
  amountMajor: number;
  orderId: string;
  phone: string;
  otp?: string;
}): Record<string, string> {
  const phone = normalizeBizumPhone(params.phone);
  if (!phone) {
    throw new Error('Enter a Spanish mobile number that starts with 6 or 7.');
  }
  const merchant: Record<string, string> = {
    DS_MERCHANT_AMOUNT: amountToBizumCents(params.amountMajor),
    DS_MERCHANT_ORDER: params.orderId,
    DS_MERCHANT_MERCHANTCODE: params.config.merchantCode,
    DS_MERCHANT_CURRENCY: '978',
    DS_MERCHANT_TERMINAL: params.config.terminal,
    DS_MERCHANT_OPERATIONTYPE: '0',
    DS_MERCHANT_PAYMETHODS: 'z',
    DS_MERCHANT_BIZUM_MOBILENUMBER: phone,
  };
  if (params.otp) merchant.DS_MERCHANT_OTP = params.otp;
  return merchant;
}

export async function invokeBizumBackup(params: {
  config: RestaurantBizumRuntimeConfig;
  amountMajor: number;
  orderId: string;
  phone: string;
}): Promise<void> {
  const result = await postSigned(
    GATEWAY[params.config.mode].rtpBackup,
    backupMerchant(params),
    params.orderId,
    params.config.secretKey
  );
  assertRtpOk(result);
}

export async function validateBizumBackup(params: {
  config: RestaurantBizumRuntimeConfig;
  amountMajor: number;
  orderId: string;
  phone: string;
  otp: string;
}): Promise<BizumGatewayResult> {
  const otp = params.otp.trim();
  if (!/^\d{4,8}$/.test(otp)) {
    throw new Error('Enter the numeric code from the bank message.');
  }
  const result = await postSigned(
    GATEWAY[params.config.mode].rtpValidate,
    backupMerchant({ ...params, otp }),
    params.orderId,
    params.config.secretKey
  );
  assertRtpOk(result);
  return result;
}

function assertRtpOk(result: BizumGatewayResult): void {
  if (result.errorCode) {
    throw new BizumRequestError(bizumErrorMessage(result.errorCode, result.params), true);
  }
  const rtp = pickParam(result.params, 'Ds_RtpResponse');
  const status = pickParam(result.params, 'Ds_RtpStatus');
  if (rtp && rtp !== 'BIZ00000') {
    throw new BizumRequestError(bizumErrorMessage(rtp, result.params), true);
  }
  if (status && status.toUpperCase() !== 'OK' && rtp !== 'BIZ00000') {
    throw new BizumRequestError(bizumErrorMessage(status, result.params), true);
  }
}

export function readBizumNotification(fields: Record<string, string>): {
  orderId: string;
  responseCode: string;
  params: Record<string, string>;
  merchantParameters: string;
  signature: string;
  signatureVersion: string;
} {
  const merchantParameters = pickField(fields, 'Ds_MerchantParameters');
  const signature = pickField(fields, 'Ds_Signature');
  if (!merchantParameters || !signature) {
    throw new Error('Bizum notification is missing signature fields.');
  }
  const params = decodeMerchantParameters(merchantParameters);
  const orderId = pickParam(params, 'Ds_Order');
  if (!orderId) throw new Error('Bizum notification is missing the order id.');
  return {
    orderId,
    responseCode: pickParam(params, 'Ds_Response'),
    params,
    merchantParameters,
    signature,
    signatureVersion: pickField(fields, 'Ds_SignatureVersion'),
  };
}

export function verifyBizumSignature(params: {
  merchantParameters: string;
  signature: string;
  signatureVersion?: string;
  orderId: string;
  secretKey: string;
}): boolean {
  const version = (params.signatureVersion ?? '').toUpperCase();
  const candidates =
    version.includes('512')
      ? [signSha512V2(params.merchantParameters, params.orderId, params.secretKey)]
      : version.includes('256')
        ? [signSha256V1(params.merchantParameters, params.orderId, params.secretKey)]
        : [
            signSha512V2(params.merchantParameters, params.orderId, params.secretKey),
            signSha256V1(params.merchantParameters, params.orderId, params.secretKey),
          ];
  return candidates.some((expected) => signaturesEqual(expected, params.signature));
}

export function isBizumResponseSuccessful(code: string | null | undefined): boolean {
  const value = (code ?? '').trim();
  if (!/^\d{1,4}$/.test(value)) return false;
  const n = Number(value);
  return n >= 0 && n <= 99;
}

function signMerchantParameters(
  merchant: Record<string, string>,
  orderId: string,
  secretKey: string
): Record<string, string> {
  const encoded = Buffer.from(JSON.stringify(merchant), 'utf8').toString('base64');
  return {
    Ds_SignatureVersion: 'HMAC_SHA512_V2',
    Ds_MerchantParameters: encoded,
    Ds_Signature: signSha512V2(encoded, orderId, secretKey),
  };
}

function signaturesEqual(expected: string, received: string): boolean {
  const left = decodeBase64(expected);
  const right = decodeBase64(received);
  if (left.length === 0 || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

/** Current Bizum guide: AES-128-CBC of the order, then HMAC-SHA512. */
function signSha512V2(
  merchantParametersBase64: string,
  orderId: string,
  secretKey: string
): string {
  const keyBuf = Buffer.from(secretKey.slice(0, 16).padEnd(16, '0'), 'utf8');
  const cipher = crypto.createCipheriv('aes-128-cbc', keyBuf, Buffer.alloc(16, 0));
  const encrypted = Buffer.concat([
    cipher.update(orderId, 'utf8'),
    cipher.final(),
  ]);
  return crypto
    .createHmac('sha512', encrypted.toString('base64'))
    .update(merchantParametersBase64)
    .digest('base64url');
}

function signSha256V1(
  merchantParametersBase64: string,
  orderId: string,
  secretKey: string
): string {
  const diversified = encrypt3DES(orderId, decodeMerchantKey(secretKey));
  return crypto
    .createHmac('sha256', diversified)
    .update(merchantParametersBase64)
    .digest('base64');
}

/**
 * Redsys diversifies the key with 3DES-CBC, zero IV, and zero padding.
 * OpenSSL then appends a PKCS7 block which the official samples strip.
 */
function encrypt3DES(message: string, key: Buffer): Buffer {
  const data = Buffer.from(message, 'utf8');
  const paddedLen = Math.ceil(data.length / 8) * 8;
  const padded = Buffer.alloc(paddedLen, 0);
  data.copy(padded);
  const cipher = crypto.createCipheriv('des-ede3-cbc', key, Buffer.alloc(8, 0));
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(padded), cipher.final()]);
}

function decodeMerchantKey(secretKey: string): Buffer {
  const key = decodeBase64(secretKey.trim().replace(/\s/g, ''));
  if (key.length === 24) return key;
  if (key.length === 16) return Buffer.concat([key, key.subarray(0, 8)]);
  throw new Error(
    'Secret key must be the Base64 signing key from your bank’s virtual POS.'
  );
}

function decodeBase64(value: string): Buffer {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const pad =
    normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

function decodeMerchantParameters(encoded: string): Record<string, string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeBase64(encoded).toString('utf8'));
  } catch {
    throw new Error('Bizum notification could not be decoded.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Bizum notification could not be decoded.');
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (value != null) out[key] = String(value);
  }
  return out;
}

async function postSigned(
  url: string,
  merchant: Record<string, string>,
  orderId: string,
  secretKey: string
): Promise<BizumGatewayResult> {
  const fields = signMerchantParameters(merchant, orderId, secretKey);
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    if (e instanceof BizumRequestError) throw e;
    throw new BizumRequestError(
      'Could not reach the bank’s Bizum test or live service. Check the mode and try again.',
      false
    );
  }
  const text = await response.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    throw new BizumRequestError(
      'The bank returned an unreadable Bizum response.',
      false
    );
  }
  const errorCode =
    typeof body.errorCode === 'string'
      ? body.errorCode
      : typeof body.errorcode === 'string'
        ? body.errorcode
        : null;
  const encoded =
    typeof body.Ds_MerchantParameters === 'string'
      ? body.Ds_MerchantParameters
      : typeof body.Ds_Merchant_Parameters === 'string'
        ? body.Ds_Merchant_Parameters
        : '';
  const signature =
    typeof body.Ds_Signature === 'string' ? body.Ds_Signature : '';
  const signatureVersion =
    typeof body.Ds_SignatureVersion === 'string' ? body.Ds_SignatureVersion : '';
  if (encoded) {
    let paramsForOrder: Record<string, string> = {};
    try {
      paramsForOrder = decodeMerchantParameters(encoded);
    } catch {
      throw new BizumRequestError(
        'The bank returned an unreadable Bizum response.',
        false
      );
    }
    const responseOrder = pickParam(paramsForOrder, 'Ds_Order') || orderId;
    const signed = verifyBizumSignature({
      merchantParameters: encoded,
      signature,
      signatureVersion,
      orderId: responseOrder,
      secretKey,
    });
    if (!signed || (responseOrder && responseOrder !== orderId)) {
      throw new BizumRequestError(
        'The bank response signature was not valid.',
        false
      );
    }
  }
  const params = encoded ? decodeMerchantParameters(encoded) : {};
  if (!response.ok && !errorCode && Object.keys(params).length === 0) {
    throw new BizumRequestError(
      'The bank rejected the Bizum request.',
      false
    );
  }
  return { params, errorCode };
}

function assertBankAcceptedCredentials(result: BizumGatewayResult): void {
  const code = result.errorCode || pickParam(result.params, 'Ds_Response');
  if (code && (SIGNATURE_ERRORS.has(code) || MERCHANT_ERRORS.has(code))) {
    throw new Error(bizumErrorMessage(code, result.params));
  }
  const rtp = pickParam(result.params, 'Ds_RtpResponse');
  const status = pickParam(result.params, 'Ds_RtpStatus');
  if (rtp || status) return;
  if (result.errorCode) throw new Error(bizumErrorMessage(result.errorCode, result.params));
  throw new Error(
    'The bank did not accept these Bizum credentials. Check the merchant code, terminal, key, and test or live mode.'
  );
}

function bizumErrorMessage(
  code: string,
  params: Record<string, string>
): string {
  const description =
    pickParam(params, 'Ds_RtpDescription') ||
    pickParam(params, 'Ds_ResponseDescription');
  if (SIGNATURE_ERRORS.has(code)) {
    return 'The bank rejected the signing key. Paste the Base64 key from the virtual POS and match test or live mode.';
  }
  if (MERCHANT_ERRORS.has(code)) {
    return 'The bank did not recognise this merchant code or terminal.';
  }
  if (description) return description;
  return `Bizum request was rejected (${code}).`;
}

function pickParam(params: Record<string, string>, name: string): string {
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(params)) {
    if (key.toLowerCase() === target) return value;
  }
  return '';
}

export function pickBizumField(
  fields: Record<string, string>,
  name: string
): string {
  return pickField(fields, name);
}

function pickField(fields: Record<string, string>, name: string): string {
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(fields)) {
    if (key.toLowerCase() === target) return value;
  }
  return '';
}
