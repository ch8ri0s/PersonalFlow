// SPDX-License-Identifier: EUPL-1.2
/**
 * Write-back consent banner for the Apple Contacts panel (PR #966, D2).
 *
 * Write-back can be switched on while `mac_contacts` consent refuses — a
 * toggle-only user the backfill no longer grandfathers (DW-164), or consent
 * withdrawn later. The write gate then defers every write: queued changes stay
 * pending and replay once writes are allowed again. That deferral must never
 * be silent, so this banner names the pending count and offers the consent
 * action. The block reason comes from the same consent + seal snapshot and
 * interlock the Integrations cards use (`deriveConsentBlockReason`), so the
 * banner and the main-process gate agree.
 */
import React, { useCallback, useEffect } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useConsentStatusSnapshot } from '../../../hooks/app/useConsentStatusSnapshot';
import { deriveConsentBlockReason } from '../../../utils/consentBlocked';
import { toIntegrationType } from '../../../utils/integrationServiceMapping';

export interface WriteBackConsentBannerProps {
  writeBackEnabled: boolean;
  /** Queued changes waiting to be written to Apple Contacts. */
  pendingCount: number;
  /**
   * Run the consent flow for `macContacts` (disclosure + grant), then the
   * given follow-up once consent is recorded.
   */
  onAllow: (afterGrant: () => Promise<void>) => void;
  /** Drain the queue after consent is granted. */
  onProcessQueue: () => Promise<void>;
  t: (key: string, opts?: Record<string, unknown>) => string;
}

const MAC_CONTACTS = toIntegrationType('macContacts');

export const WriteBackConsentBanner: React.FC<WriteBackConsentBannerProps> = ({
  writeBackEnabled,
  pendingCount,
  onAllow,
  onProcessQueue,
  t,
}) => {
  const { snapshot, refresh } = useConsentStatusSnapshot();

  useEffect(() => {
    if (writeBackEnabled) void refresh();
  }, [writeBackEnabled, refresh]);

  const handleAllow = useCallback(() => {
    onAllow(async () => {
      await refresh();
      await onProcessQueue();
    });
  }, [onAllow, onProcessQueue, refresh]);

  if (!writeBackEnabled) return null;
  const blockReason = deriveConsentBlockReason({
    consent: snapshot.consents.find((c) => c.integrationType === MAC_CONTACTS),
    sealPresent: snapshot.sealPresent,
    readFailed: snapshot.readFailed,
  });
  if (blockReason === undefined) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="write-back-consent-banner"
      className="flex items-start gap-3 rounded-lg border border-warning-300 bg-warning-50 p-4 dark:border-warning-700 dark:bg-warning-800/30"
    >
      <ShieldAlert
        className="h-5 w-5 shrink-0 text-warning-600 dark:text-warning-400"
        aria-hidden="true"
      />
      <div className="flex-1">
        <p className="text-sm font-medium text-foreground">
          {t('settings.integrations.macContacts.writeBack.consentBannerTitle')}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {pendingCount > 0
            ? t(
                'settings.integrations.macContacts.writeBack.consentBannerMessage',
                { count: pendingCount }
              )
            : t(
                'settings.integrations.macContacts.writeBack.consentBannerNoPending'
              )}
        </p>
      </div>
      <button
        type="button"
        onClick={handleAllow}
        data-testid="write-back-consent-allow"
        className="shrink-0 rounded-lg bg-info-600 px-3 py-2 text-sm text-white transition-colors hover:bg-info-700"
      >
        {t('settings.integrations.macContacts.writeBack.consentBannerAction')}
      </button>
    </div>
  );
};

export default WriteBackConsentBanner;
