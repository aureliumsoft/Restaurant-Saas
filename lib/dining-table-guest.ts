import type { Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient | {
  diningTable: Prisma.TransactionClient['diningTable'];
};

export function normalizeGuestEmail(email: string | null | undefined): string {
  return String(email ?? '')
    .trim()
    .toLowerCase();
}

/**
 * Bind the signed-in guest to a table, or reject if another Gmail already owns it
 * while the table is reserved.
 */
export async function bindOrAssertTableGuest(
  tx: Tx,
  opts: {
    diningTableId: string;
    accountId: string;
    email: string;
  }
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const table = await tx.diningTable.findUnique({
    where: { id: opts.diningTableId },
    select: {
      id: true,
      status: true,
      guestEmail: true,
      guestAccountId: true,
    },
  });
  if (!table) {
    return { ok: false, error: 'Table not found', status: 404 };
  }

  const email = normalizeGuestEmail(opts.email);
  const boundEmail = normalizeGuestEmail(table.guestEmail);
  const reserved = String(table.status).toUpperCase() === 'RESERVED';
  const reservedForOtherGuest =
    reserved &&
    ((boundEmail.length > 0 && email.length > 0 && boundEmail !== email) ||
      (Boolean(table.guestAccountId) &&
        table.guestAccountId !== opts.accountId));

  if (reservedForOtherGuest) {
    return {
      ok: false,
      error:
        'This table is reserved for another guest. Sign in with the same Gmail used earlier.',
      status: 403,
    };
  }

  const shouldBind =
    !reserved ||
    !boundEmail ||
    boundEmail === email ||
    table.guestAccountId === opts.accountId;

  if (shouldBind) {
    await tx.diningTable.update({
      where: { id: table.id },
      data: {
        guestEmail: opts.email.trim(),
        guestAccountId: opts.accountId,
      },
    });
  }

  return { ok: true };
}

export async function clearDiningTableGuest(
  tx: Tx,
  diningTableId: string | null | undefined
): Promise<void> {
  if (!diningTableId) return;
  await tx.diningTable.updateMany({
    where: { id: diningTableId },
    data: { guestEmail: null, guestAccountId: null },
  });
}
