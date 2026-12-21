// SPDX-License-Identifier: EUPL-1.2
/**
 * IntegrationConsentRow — Story 62.5 (AC1–AC4, AC6, AC7)
 *
 * Consent control for an activation integration inside the detail dialog:
 * Revoke when granted; Review-and-allow when absent or revoked; BOTH when the
 * stored record is unreadable (Epic 62 retro item 23), since either write
 * records the user's choice again (and rewrites a corrupt row). Owns its own
 * `useConsent()` read so a write refreshes this surface (the parent dialog
 * must not keep a second hook instance).
 *
 * Review-and-allow reuses the presentational IntegrationConsentDialog with a
 * grant-only handler — never `useConsentGatedConnect`, never a pending-grant
 * marker (those arm connect confirmation for the next OAuth event).
 */
import { FC, useCallback, useMemo, useState } from 'react';
import {
  Loader2,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  type LucideIcon,
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import {
  useConsent,
  type IntegrationConsent,
  type IntegrationType,
} from '../../../hooks/useConsent';
import { privacyClient } from '../../../ipc/clients';
import { logger } from '../../../utils/logger';
import { isUnreadableConsentRow } from '../../../utils/consentBlocked';
import IntegrationConsentDialog from './IntegrationConsentDialog';

export interface IntegrationConsentRowProps {
  integrationType: IntegrationType;
  /** Story 62.6 AC3 — parent re-polls statuses via loadAllStatuses after grant/revoke. */
  onConsentChange?: () => void;
  /** DW-312 — called only after a grant succeeds (never after a revoke). */
  onConsentGranted?: () => void;
}

type ConsentUiState = 'granted' | 'revoked' | 'absent' | 'unavailable';
type TSettings = (key: string, vars?: Record<string, string>) => string;

/**
 * Match the main-process interlock: an inconsistent `granted: true` with a
 * surviving `revokedAt` must surface as revoked (fail closed), never as
 * Granted / Revoke — otherwise Settings offers a control that contradicts the
 * gates.
 *
 * An unreadable row ({@link isUnreadableConsentRow}, the same predicate the
 * status cards use) is `unavailable` — never "Not granted", which would read
 * as a decision the user made (FR25). A missing row stays absent, unless the
 * whole list failed to load (`listLoadFailed`, DW-225): then the row's state
 * is unknown, not "Not granted", and Revoke must stay reachable.
 */
function deriveState(
  consent: IntegrationConsent | undefined,
  listLoadFailed: boolean
): ConsentUiState {
  if (isUnreadableConsentRow(consent)) return 'unavailable';
  if (listLoadFailed && !consent) return 'unavailable';
  const revokedAt = consent?.revokedAt;
  if (consent?.granted === true && revokedAt == null) return 'granted';
  if (revokedAt != null) return 'revoked';
  return 'absent';
}

function formatDated(
  iso: string | null | undefined,
  key: string,
  tSettings: TSettings
): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return tSettings(key, { date: date.toLocaleDateString() });
}

function statusLabel(
  uiState: ConsentUiState,
  consent: IntegrationConsent | undefined,
  isLoading: boolean,
  tSettings: TSettings
): string {
  if (isLoading && !consent) return tSettings('integrationConsent.loading');
  if (uiState === 'unavailable') {
    return tSettings('integrationConsent.unavailable');
  }
  if (uiState === 'granted') {
    return (
      formatDated(
        consent?.grantedAt,
        'integrationConsent.grantedAt',
        tSettings
      ) ?? tSettings('integrationConsent.stateGranted')
    );
  }
  if (uiState === 'revoked') {
    return (
      formatDated(
        consent?.revokedAt,
        'integrationConsent.revokedAt',
        tSettings
      ) ?? tSettings('integrationConsent.stateRevoked')
    );
  }
  return tSettings('integrationConsent.notGranted');
}

function badgeLabelFor(uiState: ConsentUiState, tSettings: TSettings): string {
  if (uiState === 'granted')
    return tSettings('integrationConsent.stateGranted');
  if (uiState === 'revoked')
    return tSettings('integrationConsent.stateRevoked');
  if (uiState === 'unavailable')
    return tSettings('integrationConsent.stateUnavailable');
  return tSettings('integrationConsent.stateNotGranted');
}

/**
 * `unavailable` gets its own icon: ShieldOff is what Revoked and Not granted
 * show, and an unreadable record is not a decision the user made (FR25).
 */
function badgeIconFor(uiState: ConsentUiState): LucideIcon {
  if (uiState === 'granted') return ShieldCheck;
  if (uiState === 'unavailable') return ShieldAlert;
  return ShieldOff;
}

interface RevokeConfirmDialogProps {
  open: boolean;
  busy: boolean;
  error: string | null;
  exportOrDeleteKey: string;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

const RevokeConfirmDialog: FC<RevokeConfirmDialogProps> = ({
  open,
  busy,
  error,
  exportOrDeleteKey,
  onOpenChange,
  onConfirm,
}) => {
  const { tSettings } = useTranslation();
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (busy && !next) return;
        onOpenChange(next);
      }}
    >
      <AlertDialogContent data-testid="integration-consent-revoke-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {tSettings('integrationConsent.revokeConfirmTitle')}
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p data-testid="integration-consent-revoke-retain">
                {tSettings('integrationConsent.revokeConfirmRetain')}
              </p>
              <p data-testid="integration-consent-revoke-stop-refresh">
                {tSettings('integrationConsent.revokeConfirmStopRefresh')}
              </p>
              <p data-testid="integration-consent-revoke-export-or-delete">
                {tSettings(exportOrDeleteKey)}
              </p>
              {error && (
                <p
                  className="text-destructive"
                  role="alert"
                  data-testid="integration-consent-revoke-error"
                >
                  {error}
                </p>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel
            disabled={busy}
            data-testid="integration-consent-revoke-cancel"
          >
            {tSettings('integrationConsent.revokeConfirmCancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
            data-testid="integration-consent-revoke-confirm"
          >
            {busy && (
              <Loader2
                className="h-4 w-4 mr-2 animate-spin"
                aria-hidden="true"
              />
            )}
            {tSettings('integrationConsent.revokeConfirmAction')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

interface ConsentActionButtonProps {
  uiState: ConsentUiState;
  busy: boolean;
  controlsDisabled: boolean;
  reviewDisabled: boolean;
  onRevoke: () => void;
  onReview: () => void;
}

/**
 * Granted → Revoke; absent / revoked → Review-and-allow; unavailable → BOTH.
 * An unreadable record may still be a live grant the user wants to withdraw,
 * and either write stores `granted` as a boolean, recording the choice again.
 */
const ConsentActionButton: FC<ConsentActionButtonProps> = ({
  uiState,
  busy,
  controlsDisabled,
  reviewDisabled,
  onRevoke,
  onReview,
}) => {
  const { tSettings } = useTranslation();
  const revokeButton = (
    <Button
      variant="outline"
      size="sm"
      disabled={controlsDisabled}
      onClick={onRevoke}
      data-testid="integration-consent-revoke"
    >
      {busy && (
        <Loader2 className="h-3 w-3 mr-2 animate-spin" aria-hidden="true" />
      )}
      {tSettings('integrationConsent.revoke')}
    </Button>
  );
  const reviewButton = (
    <Button
      size="sm"
      disabled={reviewDisabled}
      onClick={onReview}
      data-testid="integration-consent-review-and-allow"
    >
      {tSettings('integrationConsent.reviewAndAllow')}
    </Button>
  );
  if (uiState === 'granted') return revokeButton;
  if (uiState === 'unavailable') {
    return (
      <div className="flex shrink-0 items-center gap-2">
        {revokeButton}
        {reviewButton}
      </div>
    );
  }
  return reviewButton;
};

const IntegrationConsentRow: FC<IntegrationConsentRowProps> = ({
  integrationType,
  onConsentChange,
  onConsentGranted,
}) => {
  const { tSettings } = useTranslation();
  const { consents, grantConsent, revokeConsent, isLoading, loadError } =
    useConsent();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);

  const consent = useMemo(
    () => consents.find((c) => c.integrationType === integrationType),
    [consents, integrationType]
  );
  const uiState = deriveState(consent, loadError != null);
  const controlsDisabled = busy || isLoading;
  const statusText = statusLabel(uiState, consent, isLoading, tSettings);
  const badgeLabel = badgeLabelFor(uiState, tSettings);
  const BadgeIcon = badgeIconFor(uiState);
  const exportOrDeleteKey =
    integrationType === 'mac_contacts'
      ? 'integrationConsent.revokeConfirmExportOrDeleteMac'
      : 'integrationConsent.revokeConfirmExportOrDeleteGmail';

  const handleRevokeConfirm = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await revokeConsent(integrationType);
      setRevokeOpen(false);
      onConsentChange?.();
    } catch (err) {
      logger.error('Failed to revoke integration consent', {
        integrationType,
        error: err instanceof Error ? err.message : String(err),
      });
      setError(tSettings('integrationConsent.error'));
    } finally {
      setBusy(false);
    }
  }, [integrationType, onConsentChange, revokeConsent, tSettings]);

  const handleAllow = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await grantConsent(integrationType);
      setReviewOpen(false);
      onConsentChange?.();
      onConsentGranted?.();
    } catch (err) {
      logger.error('Failed to grant integration consent', {
        integrationType,
        error: err instanceof Error ? err.message : String(err),
      });
      setError(tSettings('integrationConsent.error'));
    } finally {
      setBusy(false);
    }
  }, [
    grantConsent,
    integrationType,
    onConsentChange,
    onConsentGranted,
    tSettings,
  ]);

  const handleCancelReview = useCallback(() => {
    setReviewOpen(false);
    void privacyClient.declineConsent({ integrationType }).catch((err) => {
      logger.warn('Failed to record consent decline from settings row', {
        integrationType,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, [integrationType]);

  return (
    <div className="mt-3 pt-3 border-t" data-testid="integration-consent-row">
      <div className="flex items-start justify-between gap-3">
        <div className="text-left">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium text-foreground">
              {tSettings('integrationConsent.title')}
            </p>
            <Badge
              variant={uiState === 'granted' ? 'default' : 'outline'}
              data-testid="integration-consent-badge"
            >
              <BadgeIcon className="h-3 w-3 mr-1" aria-hidden="true" />
              {badgeLabel}
            </Badge>
          </div>
          <p
            className="text-xs text-muted-foreground mt-1"
            data-testid="integration-consent-status"
          >
            {statusText}
          </p>
          {/* Only the row's own translated write error shows. The hook's error
              is raw backend text: a load failure already reads "could not
              verify", and a failed write sets this translated `error`. */}
          {error && (
            <p
              className="text-xs text-destructive mt-1"
              role="alert"
              data-testid="integration-consent-error"
            >
              {error}
            </p>
          )}
        </div>

        <ConsentActionButton
          uiState={uiState}
          busy={busy}
          controlsDisabled={controlsDisabled}
          reviewDisabled={controlsDisabled || (isLoading && !consent)}
          onRevoke={() => setRevokeOpen(true)}
          onReview={() => {
            setError(null);
            setReviewOpen(true);
          }}
        />
      </div>

      <RevokeConfirmDialog
        open={revokeOpen}
        busy={busy}
        error={error}
        exportOrDeleteKey={exportOrDeleteKey}
        onOpenChange={setRevokeOpen}
        onConfirm={() => void handleRevokeConfirm()}
      />

      <IntegrationConsentDialog
        open={reviewOpen}
        integrationType={integrationType}
        isGranting={busy}
        error={error}
        onAllow={() => void handleAllow()}
        onCancel={handleCancelReview}
      />
    </div>
  );
};

export default IntegrationConsentRow;
