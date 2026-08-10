// SPDX-License-Identifier: EUPL-1.2
import { FC, useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import {
  Badge,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../ui';
import { LinkedInIcon } from '../../icons/LinkedInIcon';
import { useTranslation } from '../../../hooks';
import {
  useLinkedInDmaStatus,
  type LinkedInDmaConnectionStatus,
  type LinkedInDmaConsent,
  type LinkedInDmaLifecycleState,
} from '../../../hooks/app/useLinkedInDmaStatus';
import { formatShortDate } from '../../../utils/dateFormatters';

type TFn = (key: string, options?: Record<string, unknown>) => string;

/** Renders the "connected until / expiring soon / paused / expired /
 * revoked / disconnected" line. Story 59.4: `lifecycle_state` never
 * collapses paused/expired/revoked into a generic error — each gets its
 * own honest, distinct copy. */
const LinkedInDmaStatusLine: FC<{
  connectionStatus: LinkedInDmaConnectionStatus;
  lifecycleState: LinkedInDmaLifecycleState;
  consent: LinkedInDmaConsent | null;
  tSettings: TFn;
}> = ({ connectionStatus, lifecycleState, consent, tSettings }) => {
  // Checked FIRST: a 403 leaves the connection itself `connected`, so this
  // state only ever arrives via `lifecycleState`. It must never render the
  // revoked copy — we cannot tell a regional block from a withdrawn app
  // permission from a 403 alone, so the copy claims neither cause and the
  // card offers both remedies (attestation review + reconnect).
  if (lifecycleState === 'region_blocked') {
    return (
      <>
        <p
          className="text-xs text-destructive mt-1"
          data-testid="linkedin-dma-status-line"
        >
          {tSettings('linkedinDma.statusRegionBlocked')}
        </p>
        <p
          className="text-xs text-muted-foreground mt-1"
          data-testid="linkedin-dma-region-blocked-remedies"
        >
          {tSettings('linkedinDma.regionBlockedRemedies')}
        </p>
      </>
    );
  }

  if (connectionStatus === 'consent_revoked') {
    return (
      <p
        className="text-xs text-destructive mt-1"
        data-testid="linkedin-dma-status-line"
      >
        {tSettings('linkedinDma.statusRevoked')}
      </p>
    );
  }

  if (connectionStatus === 'expired') {
    return (
      <p
        className="text-xs text-warning-600 mt-1"
        data-testid="linkedin-dma-status-line"
      >
        {tSettings('linkedinDma.statusExpired')}
      </p>
    );
  }

  if (connectionStatus === 'connected') {
    return (
      <>
        <p
          className="text-xs text-muted-foreground mt-1"
          data-testid="linkedin-dma-status-line"
        >
          {tSettings('linkedinDma.statusConnectedUntil', {
            date: formatShortDate(consent?.expires_at),
          })}
        </p>
        {lifecycleState === 'paused' && (
          <p
            className="text-xs text-muted-foreground mt-1"
            data-testid="linkedin-dma-paused-notice"
          >
            {tSettings('linkedinDma.statusPaused')}
          </p>
        )}
        {consent?.expiring_soon && (
          <p
            className="text-xs text-warning-600 flex items-center gap-1 mt-1"
            data-testid="linkedin-dma-expiring-soon-notice"
          >
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            {tSettings('linkedinDma.statusExpiringSoon')}
          </p>
        )}
      </>
    );
  }

  return (
    <p
      className="text-xs text-muted-foreground mt-1"
      data-testid="linkedin-dma-status-line"
    >
      {tSettings('linkedinDma.statusDisconnected')}
    </p>
  );
};

/** Story 59.4: the auto-sync pause/resume control + the cadence selector.
 * Extracted from the main card body to keep `LinkedInDmaCard` under
 * `check:components`'s size limits (mirrors the disconnect dialog's own
 * extraction below). */
const LinkedInDmaSyncControls: FC<{
  autoSyncEnabled: boolean;
  cadenceDays: number;
  onSetAutoSync: (enabled: boolean) => void;
  onSetCadence: (days: number) => void;
  tSettings: TFn;
}> = ({
  autoSyncEnabled,
  cadenceDays,
  onSetAutoSync,
  onSetCadence,
  tSettings,
}) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2">
    <label className="flex items-center gap-2 text-sm">
      <Checkbox
        checked={autoSyncEnabled}
        onCheckedChange={(checked) => onSetAutoSync(checked === true)}
        data-testid="linkedin-dma-autosync-checkbox"
      />
      {tSettings('linkedinDma.autoSyncLabel')}
    </label>
    <label className="flex items-center gap-2 text-sm text-muted-foreground">
      {tSettings('linkedinDma.cadenceLabel')}
      <select
        value={cadenceDays}
        onChange={(e) => onSetCadence(Number(e.target.value))}
        data-testid="linkedin-dma-cadence-select"
        className="border rounded px-1 py-0.5 text-sm bg-background text-foreground"
      >
        {[14, 21, 30].map((days) => (
          <option key={days} value={days}>
            {tSettings('linkedinDma.cadenceDaysOption', { days })}
          </option>
        ))}
      </select>
    </label>
  </div>
);

const LinkedInDmaDisconnectDialog: FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (deleteSourceRecords: boolean) => void;
  isProcessing: boolean;
}> = ({ open, onOpenChange, onConfirm, isProcessing }) => {
  const { tSettings, tCommon } = useTranslation();
  const [deleteSourceRecords, setDeleteSourceRecords] = useState(false);

  useEffect(() => {
    if (!open) setDeleteSourceRecords(false);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="linkedin-dma-disconnect-dialog">
        <DialogHeader>
          <DialogTitle>
            {tSettings('linkedinDma.confirmDisconnectTitle')}
          </DialogTitle>
          <DialogDescription>
            {tSettings('linkedinDma.confirmDisconnectDescription')}
          </DialogDescription>
        </DialogHeader>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox
            checked={deleteSourceRecords}
            onCheckedChange={(checked) =>
              setDeleteSourceRecords(checked === true)
            }
            data-testid="linkedin-dma-delete-source-records-checkbox"
          />
          {tSettings('linkedinDma.deleteSourceRecordsLabel')}
        </label>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isProcessing}
            data-testid="linkedin-dma-disconnect-cancel"
          >
            {tCommon('cancel')}
          </Button>
          <Button
            variant="destructive"
            onClick={() => onConfirm(deleteSourceRecords)}
            disabled={isProcessing}
            data-testid="linkedin-dma-disconnect-confirm"
          >
            {isProcessing ? (
              <Loader2
                className="h-4 w-4 animate-spin mr-2"
                aria-hidden="true"
              />
            ) : null}
            {tSettings('linkedinDma.confirmDisconnectConfirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/**
 * LinkedIn Data Portability (DMA) card — a SECOND, independent LinkedIn
 * connection alongside the Chrome extension capture flow (see
 * LinkedInExtensionCard). Opt-in, EEA/Switzerland-gated cloud connection
 * built on the EU Digital Markets Act data-portability right: the user must
 * explicitly self-attest EEA/Switzerland residency before "Connect" is
 * enabled — the timezone hint is informational only and never auto-attests.
 */
const LinkedInDmaCard: FC = () => {
  const { tSettings } = useTranslation();
  const {
    status,
    error,
    setAttestation,
    startOAuth,
    disconnect,
    setAutoSync,
    setCadence,
  } = useLinkedInDmaStatus();
  const [actionError, setActionError] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);

  const attested = status?.attested ?? false;
  const consent = status?.consent ?? null;
  const connectionStatus: LinkedInDmaConnectionStatus =
    status?.status ?? 'disconnected';
  const lifecycleState: LinkedInDmaLifecycleState =
    status?.lifecycle_state ?? 'disconnected';
  const isConnected = connectionStatus === 'connected';
  const isExpired = connectionStatus === 'expired';
  const isRevoked = connectionStatus === 'consent_revoked';
  const isRegionBlocked = lifecycleState === 'region_blocked';
  const truncatedCount = status?.last_pull_truncated_count ?? null;
  const showTimezoneHint = Boolean(status?.timezone_hint) && !attested;
  // Reconnecting is the second of the two remedies a 403 gets — the first
  // (review/clear the residency attestation) is the checkbox already
  // rendered below.
  const showRenew =
    isExpired ||
    isRevoked ||
    isRegionBlocked ||
    (isConnected && Boolean(consent?.expiring_soon));

  const handleAttestationChange = useCallback(
    async (checked: boolean) => {
      setActionError(null);
      const ok = await setAttestation(checked);
      if (!ok) setActionError(tSettings('linkedinDma.genericError'));
    },
    [setAttestation, tSettings]
  );

  const handleStartOAuth = useCallback(async () => {
    setActionError(null);
    setIsConnecting(true);
    try {
      const ok = await startOAuth();
      if (!ok) setActionError(tSettings('linkedinDma.genericError'));
    } finally {
      setIsConnecting(false);
    }
  }, [startOAuth, tSettings]);

  const handleDisconnectConfirm = useCallback(
    async (deleteSourceRecords: boolean) => {
      setIsDisconnecting(true);
      try {
        const ok = await disconnect(deleteSourceRecords);
        if (!ok) setActionError(tSettings('linkedinDma.genericError'));
      } finally {
        setIsDisconnecting(false);
        setDisconnectOpen(false);
      }
    },
    [disconnect, tSettings]
  );

  const handleSetAutoSync = useCallback(
    async (enabled: boolean) => {
      setActionError(null);
      const ok = await setAutoSync(enabled);
      if (!ok) setActionError(tSettings('linkedinDma.genericError'));
    },
    [setAutoSync, tSettings]
  );

  const handleSetCadence = useCallback(
    async (cadenceDays: number) => {
      setActionError(null);
      const ok = await setCadence(cadenceDays);
      if (!ok) setActionError(tSettings('linkedinDma.genericError'));
    },
    [setCadence, tSettings]
  );

  return (
    <div
      className="flex items-center justify-between p-3 border rounded-lg"
      data-testid="linkedin-dma-integration-card"
    >
      <div className="flex items-center gap-3">
        <LinkedInIcon
          className="h-8 w-8 text-foreground shrink-0"
          aria-hidden="true"
        />
        <div className="text-left">
          <div className="flex items-center gap-2">
            <h4 className="text-foreground font-medium">
              {tSettings('linkedinDma.title')}
            </h4>
            <Badge variant="outline" data-testid="linkedin-dma-opt-in-badge">
              {tSettings('linkedinDma.optInCloudLabel')}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {tSettings('linkedinDma.description')}
          </p>
          <LinkedInDmaStatusLine
            connectionStatus={connectionStatus}
            lifecycleState={lifecycleState}
            consent={consent}
            tSettings={tSettings}
          />
          {truncatedCount !== null && (
            <p
              className="text-xs text-warning-600 mt-1"
              data-testid="linkedin-dma-truncation-notice"
            >
              {tSettings('linkedinDma.pullTruncated', {
                count: truncatedCount,
              })}
            </p>
          )}
          {isConnected && (
            <LinkedInDmaSyncControls
              autoSyncEnabled={status?.auto_sync_enabled ?? true}
              cadenceDays={status?.cadence_days ?? 21}
              onSetAutoSync={handleSetAutoSync}
              onSetCadence={handleSetCadence}
              tSettings={tSettings}
            />
          )}
          <label className="flex items-center gap-2 text-sm mt-2">
            <Checkbox
              checked={attested}
              onCheckedChange={(checked) =>
                handleAttestationChange(checked === true)
              }
              data-testid="linkedin-dma-attestation-checkbox"
            />
            {tSettings('linkedinDma.attestationLabel')}
          </label>
          {showTimezoneHint && (
            <p
              className="text-xs text-muted-foreground mt-1"
              data-testid="linkedin-dma-timezone-hint"
            >
              {tSettings('linkedinDma.timezoneHint')}
            </p>
          )}
          {!attested && (
            <p
              className="text-xs text-muted-foreground mt-1"
              data-testid="linkedin-dma-geo-gate-explanation"
            >
              {tSettings('linkedinDma.geoGateExplanation')}
            </p>
          )}
          {(actionError || error) && (
            <p
              className="text-xs text-destructive mt-1"
              data-testid="linkedin-dma-error"
            >
              {actionError || tSettings('linkedinDma.genericError')}
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {connectionStatus === 'disconnected' && (
          <Button
            onClick={handleStartOAuth}
            variant="outline"
            size="sm"
            disabled={!attested || isConnecting}
            className="border-action text-action hover:bg-action-accent"
            aria-label={tSettings('linkedinDma.connect')}
            data-testid="linkedin-dma-connect-button"
          >
            {isConnecting ? (
              <Loader2
                className="h-4 w-4 animate-spin mr-2"
                aria-hidden="true"
              />
            ) : null}
            {tSettings('linkedinDma.connect')}
          </Button>
        )}
        {showRenew && (
          <Button
            onClick={handleStartOAuth}
            variant="outline"
            size="sm"
            disabled={isConnecting}
            className="border-action text-action hover:bg-action-accent"
            aria-label={tSettings('linkedinDma.renewConsent')}
            data-testid="linkedin-dma-renew-button"
          >
            {isConnecting ? (
              <Loader2
                className="h-4 w-4 animate-spin mr-2"
                aria-hidden="true"
              />
            ) : null}
            {tSettings('linkedinDma.renewConsent')}
          </Button>
        )}
        {(isConnected || isExpired || isRevoked) && (
          <Button
            onClick={() => setDisconnectOpen(true)}
            variant="ghost"
            size="sm"
            aria-label={tSettings('linkedinDma.disconnect')}
            data-testid="linkedin-dma-disconnect-button"
          >
            {tSettings('linkedinDma.disconnect')}
          </Button>
        )}
      </div>
      {/* Only mounted once opened — avoids the Radix Presence/jsdom quirk
          where Dialog.Content can still render while `open` is false (see
          IntegrationDetailDialog's early-return for the same pattern). */}
      {disconnectOpen && (
        <LinkedInDmaDisconnectDialog
          open={disconnectOpen}
          onOpenChange={setDisconnectOpen}
          onConfirm={handleDisconnectConfirm}
          isProcessing={isDisconnecting}
        />
      )}
    </div>
  );
};

export default LinkedInDmaCard;
