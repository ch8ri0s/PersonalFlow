// SPDX-License-Identifier: EUPL-1.2
/**
 * In-app opt-in for LinkedIn Chrome-extension contact capture.
 *
 * The extension's HTTP capture routes are refused (403 `consent_required`)
 * until the user grants consent HERE — this row is the only path that ever
 * writes `granted: true` for the `linkedin_extension_capture` consent_type.
 * Seeded false, revocable at any time.
 *
 * Granting is confirmed through a dialog that spells out exactly what the
 * extension reads, so the recorded consent maps to a disclosure the user
 * actually saw. Revoking is immediate (removing a permission needs no
 * ceremony).
 */
import { FC, useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldCheck, ShieldOff } from 'lucide-react';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import { logger } from '../../../utils/logger';

interface ConsentSnapshot {
  granted: boolean;
  granted_at: string | null;
}

interface InvokeResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/** Data categories disclosed before granting. Keys resolve under
 * `settings.linkedinExtension.*`; stable ids keep React keys off indices. */
const DISCLOSURE_ITEMS = [
  { id: 'name', key: 'consentReadsName' },
  { id: 'headline', key: 'consentReadsHeadline' },
  { id: 'jobTitle', key: 'consentReadsJobTitle' },
  { id: 'company', key: 'consentReadsCompany' },
  { id: 'location', key: 'consentReadsLocation' },
  { id: 'photo', key: 'consentReadsPhoto' },
  { id: 'contactInfo', key: 'consentReadsContactInfo' },
] as const;

const LinkedInCaptureConsentRow: FC = () => {
  const { tSettings } = useTranslation();
  const [granted, setGranted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const result: InvokeResult<ConsentSnapshot> = await globalThis.kg.invoke(
        'linkedin:getExtensionCaptureConsent',
        {}
      );
      // Fail closed in the UI too: anything other than an explicit grant
      // renders as "not allowed".
      setGranted(result?.success === true && result.data?.granted === true);
    } catch (err) {
      logger.error('Failed to read LinkedIn capture consent', {
        error: err instanceof Error ? err.message : String(err),
      });
      setGranted(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setConsent = useCallback(
    async (next: boolean) => {
      setBusy(true);
      setError(null);
      try {
        const result: InvokeResult<ConsentSnapshot> =
          await globalThis.kg.invoke('linkedin:setExtensionCaptureConsent', {
            granted: next,
          });
        if (result?.success) {
          setGranted(result.data?.granted === true);
        } else {
          setError(tSettings('linkedinExtension.consentError'));
        }
      } catch (err) {
        logger.error('Failed to update LinkedIn capture consent', {
          error: err instanceof Error ? err.message : String(err),
        });
        setError(tSettings('linkedinExtension.consentError'));
      } finally {
        setBusy(false);
        setDialogOpen(false);
      }
    },
    [tSettings]
  );

  return (
    <div
      className="mt-3 pt-3 border-t"
      data-testid="linkedin-capture-consent-row"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="text-left">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium text-foreground">
              {tSettings('linkedinExtension.consentTitle')}
            </p>
            <Badge
              variant={granted ? 'default' : 'outline'}
              data-testid="linkedin-capture-consent-badge"
            >
              {granted ? (
                <ShieldCheck className="h-3 w-3 mr-1" aria-hidden="true" />
              ) : (
                <ShieldOff className="h-3 w-3 mr-1" aria-hidden="true" />
              )}
              {granted
                ? tSettings('linkedinExtension.consentAllowed')
                : tSettings('linkedinExtension.consentNotAllowed')}
            </Badge>
          </div>
          <p
            className="text-xs text-muted-foreground mt-1"
            data-testid="linkedin-capture-consent-status"
          >
            {granted
              ? tSettings('linkedinExtension.consentGrantedHint')
              : tSettings('linkedinExtension.consentBlockedHint')}
          </p>
          {error && (
            <p
              className="text-xs text-destructive mt-1"
              role="alert"
              data-testid="linkedin-capture-consent-error"
            >
              {error}
            </p>
          )}
        </div>

        {granted ? (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void setConsent(false)}
            aria-label={tSettings('linkedinExtension.consentRevoke')}
            data-testid="linkedin-capture-consent-revoke"
          >
            {busy && (
              <Loader2
                className="h-3 w-3 mr-2 animate-spin"
                aria-hidden="true"
              />
            )}
            {tSettings('linkedinExtension.consentRevoke')}
          </Button>
        ) : (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => setDialogOpen(true)}
            aria-label={tSettings('linkedinExtension.consentAllow')}
            data-testid="linkedin-capture-consent-allow"
          >
            {tSettings('linkedinExtension.consentAllow')}
          </Button>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent data-testid="linkedin-capture-consent-dialog">
          <DialogHeader>
            <DialogTitle>
              {tSettings('linkedinExtension.consentDialogTitle')}
            </DialogTitle>
            <DialogDescription>
              {tSettings('linkedinExtension.consentDisclosureIntro')}
            </DialogDescription>
          </DialogHeader>
          <ul className="text-sm text-muted-foreground list-disc pl-5 space-y-1">
            {DISCLOSURE_ITEMS.map((item) => (
              <li key={item.id}>
                {tSettings(`linkedinExtension.${item.key}`)}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            {tSettings('linkedinExtension.consentDisclosureFooter')}
          </p>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDialogOpen(false)}
              data-testid="linkedin-capture-consent-cancel"
            >
              {tSettings('linkedinExtension.consentDialogCancel')}
            </Button>
            <Button
              disabled={busy}
              onClick={() => void setConsent(true)}
              data-testid="linkedin-capture-consent-confirm"
            >
              {busy && (
                <Loader2
                  className="h-4 w-4 mr-2 animate-spin"
                  aria-hidden="true"
                />
              )}
              {tSettings('linkedinExtension.consentDialogConfirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default LinkedInCaptureConsentRow;
