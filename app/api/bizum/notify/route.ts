import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { applyBizumNotification } from '@/lib/bizum-intent';
import { getRequestOrigin } from '@/lib/request-origin';

export const runtime = 'nodejs';

async function readFields(req: NextRequest): Promise<Record<string, string>> {
  const fields: Record<string, string> = {};
  const contentType = req.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const json = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    for (const [key, value] of Object.entries(json)) {
      if (value != null) fields[key] = String(value);
    }
  } else {
    const form = await req.formData().catch(() => null);
    form?.forEach((value, key) => {
      fields[key] = String(value);
    });
  }
  req.nextUrl.searchParams.forEach((value, key) => {
    if (!(key in fields)) fields[key] = value;
  });
  return fields;
}

export async function POST(req: NextRequest) {
  const origin = await getRequestOrigin();
  try {
    const fields = await readFields(req);
    const result = await applyBizumNotification({ fields, baseUrl: origin });
    if (!result.ok) {
      console.error('Bizum notification rejected', result.reason);
      return new NextResponse('KO', { status: result.reason === 'bad_signature' ? 400 : 200 });
    }
    return new NextResponse('OK', { status: 200 });
  } catch (e) {
    console.error('Bizum notification failed:', e);
    return new NextResponse('KO', { status: 400 });
  }
}
