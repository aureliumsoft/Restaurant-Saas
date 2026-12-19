import { resources } from '@/lib/i18n/resources';
import { getServerUiLanguage } from '@/lib/i18n/server-ui-language';

export async function QrOrderUnavailable() {
  const lang = await getServerUiLanguage();
  const copy = resources[lang].translation.tableQrNotAvailable;

  return (
    <div className="qr-order-root flex min-h-dvh items-center justify-center p-6">
      <p className="text-center text-sm text-[#64748b]">{copy}</p>
    </div>
  );
}
