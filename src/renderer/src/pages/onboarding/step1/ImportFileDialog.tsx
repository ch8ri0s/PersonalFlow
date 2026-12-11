// SPDX-License-Identifier: EUPL-1.2
/**
 * The onboarding file import dialog (Story 93.5, EXPERIENCE › File import
 * dialog, UX-DR26/UX-DR37/UX-DR60): `ContactImportFlow` over step 1, never
 * stacked (the row checks `modalCount` before opening it).
 *
 * `min(880px, 100vw-48px)` wide, at most `min(80vh, 100vh-48px)` tall; the
 * body scrolls and is focusable. While an import runs it cannot be closed:
 * no close button, `Esc` / outside click / `onOpenChange(false)` refused, a
 * visible line says why, and `Esc` announces that line in the dialog's own
 * polite region. CSV progress is announced at 25/50/75%; a vCard import is
 * announced once. Focus returns to the row through `onCloseAutoFocus`.
 */
import React, { useCallback, useId, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../../ui/shadcn/dialog';
import { useTranslation } from '../../../hooks/app/useTranslation';
import {
  ContactImportFlow,
  type ContactImportPhase,
} from '../../../components/BulkImport/ContactImportFlow';
import {
  useDialogRegion,
  useImportProgressAnnouncements,
} from './ImportFileDialog.parts';

const KEY = 'onboarding.contacts.importFile.dialog';

export interface ImportFileDialogProps {
  open: boolean;
  /** The user asked to close (never called while an import runs). */
  onClose: () => void;
  onPhaseChange: (phase: ContactImportPhase) => void;
  /** Where focus goes once the dialog has closed (the row's primary control). */
  onCloseAutoFocus: (event: Event) => void;
  /** The live stored contact count (CSV progress). */
  storedCount: number | null;
}

export const ImportFileDialog: React.FC<ImportFileDialogProps> = ({
  open,
  onClose,
  onPhaseChange,
  onCloseAutoFocus,
  storedCount,
}) => {
  const { t } = useTranslation();
  const titleId = useId();
  const [phase, setPhase] = useState<ContactImportPhase | null>(null);
  const [region, announce] = useDialogRegion();
  const importing = phase?.kind === 'importing';
  const csvPercentage = useImportProgressAnnouncements({
    phase,
    storedCount,
    announce,
    t,
  });

  const handlePhase = useCallback(
    (next: ContactImportPhase) => {
      setPhase(next);
      onPhaseChange(next);
    },
    [onPhaseChange]
  );

  const refuseClose = (event: Event) => {
    if (importing) event.preventDefault();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !importing) onClose();
      }}
    >
      <DialogContent
        data-testid="import-file-dialog"
        aria-labelledby={titleId}
        showCloseButton={!importing}
        closeLabel={t(`${KEY}.close`)}
        className="flex max-h-[min(80vh,calc(100vh-48px))] w-[min(880px,calc(100vw-48px))] max-w-none flex-col"
        onEscapeKeyDown={(event) => {
          if (!importing) return;
          event.preventDefault();
          announce(t(`${KEY}.lockNotice`));
        }}
        onPointerDownOutside={refuseClose}
        onInteractOutside={refuseClose}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader>
          <DialogTitle id={titleId}>{t(`${KEY}.title`)}</DialogTitle>
          <DialogDescription>{t(`${KEY}.description`)}</DialogDescription>
        </DialogHeader>
        {importing && (
          <p
            className="text-sm text-foreground"
            data-testid="import-file-dialog-lock-notice"
          >
            {t(`${KEY}.lockNotice`)}
          </p>
        )}
        {/* Focusable so keyboard users can scroll a long step (WCAG 2.1.1). */}
        <section
          aria-labelledby={titleId}
          tabIndex={0} // NOSONAR typescript:S6845 — focusable scroll region
          className="min-h-0 flex-1 overflow-y-auto rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="import-file-dialog-body"
        >
          <ContactImportFlow
            framed={false}
            exportHintsHeadingLevel={3}
            onPhaseChange={handlePhase}
            onClose={onClose}
            csvPercentage={csvPercentage}
          />
        </section>
        <div
          role="status"
          aria-live="polite"
          className="sr-only"
          data-testid="import-file-dialog-status"
        >
          {region && <span key={region.nonce}>{region.text}</span>}
        </div>
      </DialogContent>
    </Dialog>
  );
};
