// SPDX-License-Identifier: EUPL-1.2
/**
 * IntegrationConsentDialog — Story 62.2 (AC2, AC3, AC4, AC6, AC10, AC12)
 *
 * Disclosure shown before an integration is connected: what PersonalFLOW
 * reads, what it never touches, and what the user can do afterwards. The
 * manifest lists are rendered by `IntegrationDataAccess` rather than a
 * second copy of that markup.
 *
 * When the integration still needs a value from the user before it can
 * connect (`setup` — Outlook's Microsoft application id), the dialog collects
 * it here and hands it to `onAllow`.
 *
 * Purely presentational — `useConsentGatedConnect` owns the open state, the
 * grant write and the error string, so this component never touches IPC.
 */
import { FC, useCallback, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../ui';
import { useTranslation } from '../../../hooks/app/useTranslation';
import IntegrationDataAccess from './IntegrationDataAccess';
import OutlookAppRegistrationFields from './OutlookAppRegistrationFields';
import {
  EMPTY_CONNECT_SETUP_VALUES,
  isConnectSetupComplete,
  type ConnectSetup,
  type ConnectSetupValues,
} from '../../../hooks/privacy/connectSetup';

/**
 * The three "You can" statements FR37 requires — all three, or AC3 fails.
 * Stable ids keep the React keys off array indices.
 */
const ALWAYS_AVAILABLE_ITEMS = [
  { id: 'revoke', key: 'consentDialog.youCanRevoke' },
  { id: 'auditLog', key: 'consentDialog.youCanViewAuditLog' },
] as const;

/**
 * Integrations with no "delete synced data" path (yet): they offer export
 * only. Outlook's delete control arrives with its first writer (Story 54.2).
 */
const EXPORT_ONLY_INTEGRATION_TYPES: ReadonlySet<string> = new Set([
  'gmail',
  'outlook',
]);

/** "You can" block — lifted out to keep the dialog's JSX depth in budget. */
const YouCanSection: FC<{ integrationType: string }> = ({
  integrationType,
}) => {
  const { tSettings } = useTranslation();
  const auditLogPath = tSettings('consentDialog.auditLogPath');
  const retentionItem = EXPORT_ONLY_INTEGRATION_TYPES.has(integrationType)
    ? { id: 'export', key: 'consentDialog.youCanExport' }
    : { id: 'exportOrDelete', key: 'consentDialog.youCanExportOrDelete' };
  const items = [...ALWAYS_AVAILABLE_ITEMS, retentionItem];

  return (
    <section
      className="rounded-md bg-muted/50 p-3"
      data-testid="integration-consent-you-can"
    >
      <h4 className="mb-1 text-sm font-semibold">
        {tSettings('consentDialog.youCanTitle')}
      </h4>
      <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        {items.map((item) => (
          <li
            key={item.id}
            data-testid={`integration-consent-you-can-${item.id}`}
          >
            {tSettings(item.key, { path: auditLogPath })}
          </li>
        ))}
      </ul>
    </section>
  );
};

interface ManifestReadiness {
  openId: number;
  integrationType: string;
}

/**
 * Manifest readiness scoped to one open of the dialog. A row's dialog stays
 * mounted and only toggles `open`, so readiness must not outlive a close:
 * each open gets its own id, and every open/close transition clears
 * readiness during render — before any reopened frame can show Allow
 * enabled.
 */
function useOpenScopedManifestReadiness(
  open: boolean,
  integrationType: string
) {
  const [openId, setOpenId] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  const [ready, setReady] = useState<ManifestReadiness | null>(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    setReady(null);
    if (open) setOpenId(openId + 1);
  }
  const onReadyChange = useCallback(
    (type: string, isReady: boolean) => {
      setReady((current) => {
        if (isReady) return { openId, integrationType: type };
        return current?.integrationType === type ? null : current;
      });
    },
    [openId]
  );
  const isReady =
    open &&
    ready?.openId === openId &&
    ready.integrationType === integrationType;
  return { onReadyChange, isReady };
}

export interface IntegrationConsentDialogProps {
  open: boolean;
  /** Consent/manifest `integration_type` — e.g. `gmail`, `mac_contacts` */
  integrationType: string;
  /** True while the consent grant is being written */
  isGranting: boolean;
  /** Consent-specific failure message; keeps the dialog open (AC6) */
  error: string | null;
  /** A value the integration needs before connecting, collected here. */
  setup?: ConnectSetup | null;
  /** Receives the collected setup values when `setup` is set. */
  onAllow: (setupValues?: ConnectSetupValues) => void;
  onCancel: () => void;
}

export const IntegrationConsentDialog: FC<IntegrationConsentDialogProps> = ({
  open,
  integrationType,
  isGranting,
  error,
  setup,
  onAllow,
  onCancel,
}) => {
  const { tSettings } = useTranslation();
  const manifest = useOpenScopedManifestReadiness(open, integrationType);
  const [setupValues, setSetupValues] = useState(
    setup?.initialValues ?? EMPTY_CONNECT_SETUP_VALUES
  );
  const canAllow =
    !isGranting &&
    manifest.isReady &&
    isConnectSetupComplete(setup?.kind, setupValues);

  return (
    <Dialog
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next && !isGranting) onCancel();
      }}
    >
      <DialogContent
        className="max-h-[85vh] max-w-lg overflow-y-auto"
        data-testid="integration-consent-dialog"
      >
        <DialogHeader>
          <DialogTitle>{tSettings('consentDialog.title')}</DialogTitle>
          <DialogDescription>
            {tSettings('consentDialog.description')}
          </DialogDescription>
        </DialogHeader>

        <IntegrationDataAccess
          integrationType={integrationType}
          onReadyChange={manifest.onReadyChange}
          data-testid="integration-consent-data-access"
        />

        <YouCanSection integrationType={integrationType} />

        {setup?.kind === 'outlookAppRegistration' && (
          <OutlookAppRegistrationFields
            values={setupValues}
            disabled={isGranting}
            onChange={setSetupValues}
          />
        )}

        {error && (
          <p
            className="text-xs text-destructive"
            role="alert"
            data-testid="integration-consent-error"
          >
            {error}
          </p>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={onCancel}
            disabled={isGranting}
            data-testid="integration-consent-cancel"
          >
            {tSettings('consentDialog.cancel')}
          </Button>
          <Button
            disabled={!canAllow}
            onClick={() => onAllow(setup ? setupValues : undefined)}
            data-testid="integration-consent-allow"
          >
            {isGranting && (
              <Loader2
                className="mr-2 h-4 w-4 animate-spin"
                aria-hidden="true"
              />
            )}
            {isGranting
              ? tSettings('consentDialog.granting')
              : tSettings('consentDialog.allow')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default IntegrationConsentDialog;
