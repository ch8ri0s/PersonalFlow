// SPDX-License-Identifier: EUPL-1.2
/**
 * GmailScanConsentCta — DW-202.
 *
 * "Manage consent" disclosure for a Gmail scan that consent stopped
 * (`CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`). It reveals the Settings consent
 * row, which shows the current state and owns the grant-only Review & allow
 * path. It never goes through `useConsentGatedConnect`: for `gmail` that hook
 * expects an OAuth attempt id and arms pending-grant markers. Restoring consent
 * does not rescan; the surface keeps its own Try Again / Retry.
 * `onConsentGranted` (DW-312) fires only after a successful grant from the row,
 * so a host can clear its consent-stopped state.
 */
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../ui/shadcn/button';
import IntegrationConsentRow from '../../settings/privacy/IntegrationConsentRow';

export interface GmailScanConsentCtaProps {
  onConsentGranted?: () => void;
}

export const GmailScanConsentCta = ({
  onConsentGranted,
}: GmailScanConsentCtaProps = {}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const regionId = useId();

  return (
    <div data-testid="gmail-scan-consent-cta">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={open}
        aria-controls={open ? regionId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        data-testid="gmail-scan-manage-consent"
      >
        {t('settings.integrations.manageConsent')}
      </Button>
      {open && (
        <div id={regionId} className="text-left">
          <IntegrationConsentRow
            integrationType="gmail"
            onConsentGranted={onConsentGranted}
          />
        </div>
      )}
    </div>
  );
};
