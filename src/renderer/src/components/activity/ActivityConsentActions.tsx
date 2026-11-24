// SPDX-License-Identifier: EUPL-1.2
/**
 * ActivityConsentActions — DW-321.
 *
 * Expanded body of an activity that consent stopped (`CONSENT_REQUIRED` /
 * `CONSENT_UNAVAILABLE`):
 * - the full consent message, unless the step list below already shows the
 *   failure text (`showMessage: false`), so it is never shown twice;
 * - for a Gmail-sourced workflow (`onConsentChange` given), the "Manage
 *   consent" disclosure revealing the Gmail consent row in place (the same
 *   component as the Suggestions inbox banner). Any other workflow shows the
 *   message only.
 */
import React from 'react';
import { GmailScanConsentCta } from '../integrations/GmailScan/GmailScanConsentCta';

export interface ActivityConsentActionsProps {
  message: string;
  showMessage: boolean;
  /** Re-read consent after the row's grant / revoke; omit for non-Gmail. */
  onConsentChange?: () => void;
}

export const ActivityConsentActions: React.FC<ActivityConsentActionsProps> = ({
  message,
  showMessage,
  onConsentChange,
}) => {
  if (!showMessage && !onConsentChange) return null;
  return (
    <div className="mt-2 space-y-2" data-testid="activity-consent-actions">
      {showMessage && (
        <p className="text-xs text-error-500 whitespace-normal break-words">
          {message}
        </p>
      )}
      {onConsentChange && (
        <GmailScanConsentCta onConsentChange={onConsentChange} />
      )}
    </div>
  );
};
