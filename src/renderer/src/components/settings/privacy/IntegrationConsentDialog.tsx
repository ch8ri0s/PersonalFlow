// SPDX-License-Identifier: EUPL-1.2
/**
 * IntegrationConsentDialog — Story 62.2 (AC2, AC3, AC4, AC6, AC10, AC12)
 *
 * Disclosure shown before an integration is connected: what PersonalFLOW
 * reads, what it never touches, and what the user can do afterwards. The
 * manifest lists are rendered by `IntegrationDataAccess` rather than a
 * second copy of that markup.
 *
 * Purely presentational — `useConsentGatedConnect` owns the open state, the
 * grant write and the error string, so this component never touches IPC.
 */
import { FC } from 'react';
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

/**
 * The three "You can" statements FR37 requires — all three, or AC3 fails.
 * Stable ids keep the React keys off array indices.
 */
const YOU_CAN_ITEMS = [
  { id: 'revoke', key: 'consentDialog.youCanRevoke' },
  { id: 'auditLog', key: 'consentDialog.youCanViewAuditLog' },
  { id: 'exportOrDelete', key: 'consentDialog.youCanExportOrDelete' },
] as const;

/** "You can" block — lifted out to keep the dialog's JSX depth in budget. */
const YouCanSection: FC = () => {
  const { tSettings } = useTranslation();
  const auditLogPath = tSettings('consentDialog.auditLogPath');

  return (
    <section
      className="rounded-md bg-muted/50 p-3"
      data-testid="integration-consent-you-can"
    >
      <h4 className="mb-1 text-sm font-semibold">
        {tSettings('consentDialog.youCanTitle')}
      </h4>
      <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        {YOU_CAN_ITEMS.map((item) => (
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

export interface IntegrationConsentDialogProps {
  open: boolean;
  /** Consent/manifest `integration_type` — e.g. `gmail`, `mac_contacts` */
  integrationType: string;
  /** True while the consent grant is being written */
  isGranting: boolean;
  /** Consent-specific failure message; keeps the dialog open (AC6) */
  error: string | null;
  onAllow: () => void;
  onCancel: () => void;
}

export const IntegrationConsentDialog: FC<IntegrationConsentDialogProps> = ({
  open,
  integrationType,
  isGranting,
  error,
  onAllow,
  onCancel,
}) => {
  const { tSettings } = useTranslation();

  return (
    <Dialog
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next) onCancel();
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
          data-testid="integration-consent-data-access"
        />

        <YouCanSection />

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
            data-testid="integration-consent-cancel"
          >
            {tSettings('consentDialog.cancel')}
          </Button>
          <Button
            disabled={isGranting}
            onClick={onAllow}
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
