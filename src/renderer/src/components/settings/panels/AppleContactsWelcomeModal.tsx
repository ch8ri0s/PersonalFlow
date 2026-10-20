// SPDX-License-Identifier: EUPL-1.2
/**
 * Apple Contacts Welcome Modal
 * Story 9-5: First-connection experience with contact previews and import flow
 */

import React, { useState, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
  Progress,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import { getInitials } from '../../../utils/getInitials';
import { logger } from '../../../utils/logger';
import { appleSyncClient, settingsClient } from '../../../ipc/clients';

type ModalState = 'preview' | 'importing' | 'complete';

interface ImportResult {
  created: number;
  updated: number;
  conflicts: number;
  errors: number;
  skippedContactMethods?: {
    invalidEmails: number;
  };
}

const conflictCount = (c: number | unknown[]) =>
  typeof c === 'number' ? c : Array.isArray(c) ? c.length : 0;
const errorCount = (e: number | string[]) =>
  typeof e === 'number' ? e : Array.isArray(e) ? e.length : 0;

export interface AppleContactsWelcomeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sampleNames: string[];
  contactCount: number;
  /**
   * macOS has not authorized Contacts access, so the count is unknown rather
   * than zero. Shown as a permission hint instead of "No contacts found".
   */
  permissionBlocked?: boolean;
  onImportComplete: (result: ImportResult) => void;
  onDismiss: () => void;
}

export const AppleContactsWelcomeModal: React.FC<
  AppleContactsWelcomeModalProps
> = ({
  open,
  onOpenChange,
  sampleNames,
  contactCount,
  permissionBlocked = false,
  onImportComplete,
  onDismiss,
}) => {
  const { t } = useTranslation();
  const [modalState, setModalState] = useState<ModalState>('preview');
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  const handleDismiss = useCallback(async () => {
    try {
      await settingsClient.update({
        key: 'macContacts.importDismissed',
        value: true,
      });
    } catch (err) {
      logger.error('Failed to save import dismissed setting:', { error: err });
    }
    onDismiss();
    // Reset state for next open
    setModalState('preview');
    setImportResult(null);
  }, [onDismiss]);

  const handleImport = useCallback(async () => {
    setModalState('importing');
    try {
      const result = await appleSyncClient.import({
        direction: 'from_apple',
        auto_deduplicate: true,
      });

      if (result.success && result.data) {
        const d = result.data;
        const invalidEmails = d.skipped_contact_methods?.invalid_emails ?? 0;
        const stats: ImportResult = {
          created: d.created,
          updated: d.updated,
          conflicts: conflictCount(d.conflicts),
          errors: errorCount(d.errors),
          ...(invalidEmails > 0 && {
            skippedContactMethods: { invalidEmails },
          }),
        };

        // Save import timestamp and stats
        const now = new Date().toISOString();
        await Promise.all([
          settingsClient.update({
            key: 'macContacts.lastImportAt',
            value: now,
          }),
          settingsClient.update({
            key: 'macContacts.lastImportStats',
            value: JSON.stringify(stats),
          }),
        ]);

        setImportResult(stats);
        setModalState('complete');
      } else {
        logger.error('Import failed:', { error: result.error });
        setModalState('preview');
      }
    } catch (err) {
      logger.error('Import error:', { error: err });
      setModalState('preview');
    }
  }, []);

  const handleDone = useCallback(() => {
    if (importResult) {
      onImportComplete(importResult);
    }
    setModalState('preview');
    setImportResult(null);
  }, [importResult, onImportComplete]);

  const handleOpenChange = useCallback(
    (isOpen: boolean) => {
      if (!isOpen && modalState === 'importing') {
        // Don't close during import
        return;
      }
      if (!isOpen) {
        if (modalState === 'complete') {
          handleDone();
        } else {
          handleDismiss();
        }
        return;
      }
      onOpenChange(isOpen);
    },
    [modalState, handleDismiss, handleDone, onOpenChange]
  );

  const isZeroContacts = !permissionBlocked && contactCount === 0;
  const hasPreview = !permissionBlocked && !isZeroContacts;
  const showAndMore = contactCount > 3 && sampleNames.length >= 3;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="max-w-md"
        data-testid="apple-contacts-welcome-modal"
      >
        <DialogHeader>
          <DialogTitle>
            {t('settings.integrations.macContacts.welcome.title')}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {t('settings.integrations.macContacts.welcome.description')}
          </DialogDescription>
        </DialogHeader>

        {/* Preview State */}
        {modalState === 'preview' && (
          <div className="space-y-4">
            {/* Privacy reassurance */}
            <p className="text-sm text-muted-foreground">
              {t('settings.integrations.macContacts.welcome.privacy')}
            </p>

            {/* macOS Contacts permission missing */}
            {permissionBlocked && (
              <p
                className="text-sm text-warning-600"
                data-testid="welcome-modal-permission-blocked"
              >
                {t(
                  'settings.integrations.macContacts.welcome.permissionBlocked'
                )}
              </p>
            )}

            {/* Zero contacts */}
            {isZeroContacts && (
              <p className="text-sm text-muted-foreground italic">
                {t('settings.integrations.macContacts.welcome.noContacts')}
              </p>
            )}

            {/* Sample contacts */}
            {hasPreview && sampleNames.length > 0 && (
              <div>
                <p className="text-sm font-medium text-foreground mb-2">
                  {t(
                    'settings.integrations.macContacts.welcome.contactsFound',
                    { count: contactCount }
                  )}
                </p>
                <ul className="space-y-2">
                  {sampleNames.slice(0, 3).map((name) => (
                    <li key={name} className="flex items-center gap-2">
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-primary/10 text-primary text-xs font-medium shrink-0">
                        {getInitials(name)}
                      </span>
                      <span className="text-sm text-foreground">{name}</span>
                    </li>
                  ))}
                  {showAndMore && (
                    <li className="text-sm text-muted-foreground pl-9">
                      {t('settings.integrations.macContacts.welcome.andMore', {
                        count: contactCount - 3,
                      })}
                    </li>
                  )}
                </ul>
              </div>
            )}

            {/* How it works */}
            {hasPreview && (
              <div>
                <p className="text-sm font-medium text-foreground mb-1">
                  {t('settings.integrations.macContacts.welcome.howItWorks')}
                </p>
                <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
                  <li>
                    {t(
                      'settings.integrations.macContacts.welcome.bulletCreated'
                    )}
                  </li>
                  <li>
                    {t(
                      'settings.integrations.macContacts.welcome.bulletMatched'
                    )}
                  </li>
                  <li>
                    {t(
                      'settings.integrations.macContacts.welcome.bulletReview'
                    )}
                  </li>
                </ul>
              </div>
            )}

            {/* Footnote */}
            <p className="text-xs text-muted-foreground">
              {t('settings.integrations.macContacts.welcome.footnote')}
            </p>
          </div>
        )}

        {/* Importing State */}
        {modalState === 'importing' && (
          <div className="space-y-4 py-4">
            <Progress value={100} className="w-full animate-pulse" />
            <p className="text-sm text-muted-foreground text-center">
              {t('settings.integrations.macContacts.welcome.importing', {
                count: contactCount,
              })}
            </p>
          </div>
        )}

        {/* Complete State */}
        {modalState === 'complete' && importResult && (
          <div className="space-y-4">
            <p className="text-sm font-medium text-foreground">
              {t('settings.integrations.macContacts.welcome.importComplete')}
            </p>

            {/* 3-bucket summary */}
            <div className="grid grid-cols-3 gap-3">
              <div className="text-center p-3 bg-success-50 rounded-lg">
                <p className="text-2xl font-bold text-success-700">
                  {importResult.created}
                </p>
                <p className="text-xs text-success-600">
                  {t('settings.integrations.macContacts.created')}
                </p>
              </div>
              <div className="text-center p-3 bg-info-50 rounded-lg">
                <p className="text-2xl font-bold text-info-700">
                  {importResult.updated}
                </p>
                <p className="text-xs text-info-600">
                  {t('settings.integrations.macContacts.matched')}
                </p>
              </div>
              <div className="text-center p-3 bg-warning-50 rounded-lg">
                <p className="text-2xl font-bold text-warning-600">
                  {importResult.conflicts}
                </p>
                <p className="text-xs text-warning-600">
                  {t('settings.integrations.macContacts.needsReview')}
                </p>
              </div>
            </div>

            {/* Error bucket (only if errors > 0) */}
            {importResult.errors > 0 && (
              <div className="text-center p-3 bg-error-50 rounded-lg">
                <p className="text-2xl font-bold text-error-700">
                  {importResult.errors}
                </p>
                <p className="text-xs text-error-600">
                  {t('settings.integrations.macContacts.errors')}
                </p>
              </div>
            )}

            {/* Duplicates message */}
            {importResult.conflicts > 0 && (
              <p className="text-sm text-warning-600">
                {t(
                  'settings.integrations.macContacts.welcome.possibleDuplicates',
                  { count: importResult.conflicts }
                )}
              </p>
            )}

            {/* Skipped contact methods (invalid emails) — non-blocking informational */}
            {importResult.skippedContactMethods &&
              importResult.skippedContactMethods.invalidEmails > 0 && (
                <p
                  className="text-xs text-muted-foreground"
                  data-testid="welcome-modal-skipped-contact-methods"
                >
                  {t(
                    'settings.integrations.macContacts.welcome.skippedContactMethods',
                    { count: importResult.skippedContactMethods.invalidEmails }
                  )}{' '}
                  {t(
                    'settings.integrations.macContacts.welcome.skippedContactMethodsHint'
                  )}
                </p>
              )}
          </div>
        )}

        {/* Footer */}
        <DialogFooter>
          {modalState === 'preview' && (
            <>
              <Button
                variant="outline"
                onClick={handleDismiss}
                data-testid="welcome-modal-not-now"
              >
                {t('settings.integrations.macContacts.welcome.notNow')}
              </Button>
              <Button
                onClick={handleImport}
                disabled={!hasPreview}
                data-testid="welcome-modal-import"
              >
                {t('settings.integrations.macContacts.welcome.importButton')}
              </Button>
            </>
          )}
          {modalState === 'complete' && (
            <Button onClick={handleDone} data-testid="welcome-modal-done">
              {t('settings.integrations.macContacts.welcome.doneButton')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
