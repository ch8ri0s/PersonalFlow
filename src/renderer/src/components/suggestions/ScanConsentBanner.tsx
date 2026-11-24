// SPDX-License-Identifier: EUPL-1.2
/**
 * ScanConsentBanner — DW-279.
 *
 * Shown when consent stopped the Suggestions inbox Gmail scan (Refresh, or the
 * automatic scan on an empty inbox). The translated consent copy is a live
 * region, so screen readers announce it; the Manage consent disclosure sits
 * outside it, so expanding it does not re-announce.
 * Renders nothing for any code that is not a consent refusal.
 * A grant from the disclosed consent row calls `onConsentGranted` (DW-312) so
 * the inbox hides the banner; it never starts a scan — the user presses Refresh.
 */
import { useTranslation } from 'react-i18next';
import {
  consentRefusalMessage,
  isConsentRefusalCode,
} from '../../utils/consentRefusalMessage';
import { GmailScanConsentCta } from '../integrations/GmailScan/GmailScanConsentCta';

export const ScanConsentBanner = ({
  code,
  onConsentGranted,
}: {
  code: string | null;
  onConsentGranted?: () => void;
}) => {
  const { t } = useTranslation();
  if (!isConsentRefusalCode(code)) return null;
  const message = consentRefusalMessage(code, t);

  return (
    <div
      className="mb-4 space-y-2"
      data-testid="suggestions-scan-consent-banner"
    >
      {/* Only the message is live: expanding the CTA must not re-announce. */}
      <div
        role="alert"
        className="bg-destructive/10 text-destructive rounded-md p-4"
      >
        <p className="text-sm">{message}</p>
      </div>
      <GmailScanConsentCta onConsentGranted={onConsentGranted} />
    </div>
  );
};
