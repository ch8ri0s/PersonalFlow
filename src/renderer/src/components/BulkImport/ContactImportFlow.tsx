// SPDX-License-Identifier: EUPL-1.2
/**
 * The contact file import flow (Story 93.5): file chooser → CSV wizard
 * (mapping → validation → options → execution) or the vCard flow → report.
 * DW-1132: validation also checks the rows against existing contacts, the
 * options step previews each row's outcome, Cancel leaves the wizard before
 * anything is imported, and Stop ends a running import between batches.
 * Shared by `/import-contacts` (Stories 10.1, 90.1, 90.2) and the onboarding
 * import dialog (`pages/onboarding/step1/ImportFileDialog.tsx`).
 *
 * The page passes `onViewContacts` (its reports offer "View contacts" and
 * "Import another file"); the dialog passes `onClose` (its reports offer
 * Close only) and listens to `onPhaseChange`. The export steps show first
 * while a file is chosen (expanded off macOS, collapsible on macOS).
 */
import React, { useCallback, useState } from 'react';
import { useTranslation } from '../../hooks/app/useTranslation';
import { isMac } from '../../utils/platform';
import { cn } from '../../lib/utils';
import { ContactFileChooser } from './ContactFileChooser';
import { VCardImportFlow } from './VCardImportFlow';
import { ExportHints } from './ExportHints';
import { ImportStepsProgress } from './components/ImportStepsProgress';
import { ColumnMappingInterface } from './ColumnMappingInterface';
import { ValidationResults } from './ValidationResults';
import { ImportOptionsPanel } from './ImportOptionsPanel';
import { ImportExecution } from './ImportExecution';
import {
  useCsvImportWizard,
  type CsvImportWizard,
} from './hooks/useCsvImportWizard';
import type { CsvImportStatus } from './hooks/useImportExecution';
import type { VCardImportStatus } from './hooks/useVCardImport';

export type ContactImportFormat = 'csv' | 'vcard';

/** What the flow is doing, for a host that tracks it (the dialog). */
export type ContactImportPhase =
  | { kind: 'importing'; format: 'csv'; totalRows: number }
  | { kind: 'importing'; format: 'vcard'; fileCount: number }
  | { kind: 'done'; format: ContactImportFormat; added: number }
  | { kind: 'failed'; format: ContactImportFormat; reason: string };

export interface ContactImportFlowProps {
  /** Each import phase (importing, then done or failed). */
  onPhaseChange?: (phase: ContactImportPhase) => void;
  /** Page: reports offer "View contacts" and "Import another file". */
  onViewContacts?: () => void;
  /** Dialog: reports offer Close only. */
  onClose?: () => void;
  /** 2 on a page, 3 inside a titled dialog. */
  exportHintsHeadingLevel?: 2 | 3;
  /** CSV progress computed by the host; omitted, the page's own poll runs. */
  csvPercentage?: number | null;
  /** Page: each part sits in its own card. Dialog: no cards. */
  framed?: boolean;
}

const cardClass = (framed: boolean, padding: string) =>
  framed ? cn('rounded-lg border bg-card', padding) : undefined;

interface CsvStepContentProps {
  wizard: CsvImportWizard;
  onVCardsSelected: (files: File[]) => void;
  onStatusChange: (status: CsvImportStatus) => void;
  onViewContacts?: () => void;
  onClose?: () => void;
  csvPercentage?: number | null;
}

/** Rows of the duplicate check that match an existing contact. */
const matchedCountOf = (wizard: CsvImportWizard): number | null =>
  wizard.duplicatePreview
    ? wizard.duplicatePreview.rows.filter((row) => row.match !== null).length
    : null;

/** Steps before the import starts: leaving them writes no contact. */
const CANCELLABLE_STEPS = new Set(['mapping', 'validation', 'options']);

const CsvStepContent: React.FC<CsvStepContentProps> = ({
  wizard,
  onVCardsSelected,
  onStatusChange,
  onViewContacts,
  onClose,
  csvPercentage,
}) => {
  const { t } = useTranslation();
  const { currentStep, session, validationResult, importOptions } = wizard;
  return (
    <>
      {currentStep === 'upload' && (
        <div>
          <h2 className="text-lg font-semibold text-foreground mb-6">
            {t('bulkImport.chooseFilesTitle')}
          </h2>
          <ContactFileChooser
            onCsvSelected={wizard.handleFileSelected}
            onVCardsSelected={onVCardsSelected}
            isUploading={wizard.isUploading}
            uploadError={wizard.uploadError}
          />
        </div>
      )}
      {currentStep === 'mapping' && session && (
        <ColumnMappingInterface
          csvColumns={session.csvColumns}
          previewRows={session.previewRows}
          onMappingsConfigured={wizard.handleMappingsConfigured}
          onBack={wizard.handleBackToUpload}
        />
      )}
      {currentStep === 'validation' && session && (
        <ValidationResults
          sessionId={session.sessionId}
          validationResult={validationResult}
          isValidating={wizard.isValidating}
          onStartValidation={wizard.handleStartValidation}
          onDownloadErrorReport={wizard.handleDownloadErrorReport}
          onProceedToImport={() => wizard.goTo('options')}
          onBack={() => wizard.goTo('mapping')}
          matchedCount={matchedCountOf(wizard)}
        />
      )}
      {currentStep === 'options' && session && validationResult && (
        <ImportOptionsPanel
          onOptionsConfigured={wizard.handleOptionsConfigured}
          onBack={() => wizard.goTo('validation')}
          validRowCount={validationResult.validCount}
          duplicateCount={validationResult.duplicateCount}
          duplicatePreview={wizard.duplicatePreview}
          duplicateCheckFailed={wizard.duplicateCheckFailed}
          validationErrors={validationResult.errors}
        />
      )}
      {currentStep === 'execution' && session && importOptions && (
        <ImportExecution
          sessionId={session.sessionId}
          mappings={wizard.mappings}
          importOptions={importOptions}
          onStatusChange={onStatusChange}
          percentage={csvPercentage}
          onBack={() => wizard.goTo('options')}
          onViewContacts={onViewContacts}
          onImportAnother={onViewContacts && wizard.handleBackToUpload}
          onClose={onClose}
        />
      )}
      {CANCELLABLE_STEPS.has(currentStep) && (
        <div className="mt-6 flex justify-end border-t pt-4">
          <button
            type="button"
            data-testid="csv-import-cancel"
            onClick={wizard.handleCancel}
            className="text-sm font-medium text-muted-foreground underline-offset-4 hover:underline"
          >
            {t('bulkImport.cancelImport')}
          </button>
        </div>
      )}
    </>
  );
};

export const ContactImportFlow: React.FC<ContactImportFlowProps> = ({
  onPhaseChange,
  onViewContacts,
  onClose,
  exportHintsHeadingLevel = 2,
  csvPercentage,
  framed = true,
}) => {
  const wizard = useCsvImportWizard();
  const [vcardFiles, setVcardFiles] = useState<File[] | null>(null);
  const totalRows = wizard.session?.totalRows ?? 0;

  const onCsvStatus = useCallback(
    (status: CsvImportStatus) => {
      if (status.status === 'importing') {
        onPhaseChange?.({ kind: 'importing', format: 'csv', totalRows });
      } else if (status.status === 'done') {
        onPhaseChange?.({
          kind: 'done',
          format: 'csv',
          added: status.report.added,
        });
      } else {
        onPhaseChange?.({
          kind: 'failed',
          format: 'csv',
          reason: status.reason,
        });
      }
    },
    [onPhaseChange, totalRows]
  );

  const fileCount = vcardFiles?.length ?? 0;
  const onVCardStatus = useCallback(
    (status: VCardImportStatus) => {
      if (status.status === 'importing') {
        onPhaseChange?.({ kind: 'importing', format: 'vcard', fileCount });
      } else if (status.status === 'done') {
        onPhaseChange?.({
          kind: 'done',
          format: 'vcard',
          added: status.report.added,
        });
      } else {
        onPhaseChange?.({
          kind: 'failed',
          format: 'vcard',
          reason: status.reason,
        });
      }
    },
    [onPhaseChange, fileCount]
  );

  return (
    <div className="space-y-6" data-testid="page-import-contacts-content">
      {vcardFiles && (
        <div className={cardClass(framed, 'p-8')}>
          <VCardImportFlow
            files={vcardFiles}
            onFilesChange={setVcardFiles}
            onExit={() => setVcardFiles(null)}
            onViewContacts={onViewContacts}
            onClose={onClose}
            onStatusChange={onVCardStatus}
          />
        </div>
      )}
      <div hidden={vcardFiles !== null} className="space-y-6">
        {/* Story 90.2: export steps first while a file is being chosen */}
        {wizard.currentStep === 'upload' && (
          <ExportHints
            collapsible={isMac()}
            headingLevel={exportHintsHeadingLevel}
          />
        )}
        <div
          className={cardClass(framed, 'p-6')}
          data-testid="page-import-contacts-steps-container"
        >
          <ImportStepsProgress currentStep={wizard.currentStep} />
        </div>
      </div>
      <div className={cardClass(framed, 'p-8')} hidden={vcardFiles !== null}>
        <CsvStepContent
          wizard={wizard}
          onVCardsSelected={(files) => {
            wizard.clearUploadError();
            setVcardFiles(files);
          }}
          onStatusChange={onCsvStatus}
          onViewContacts={onViewContacts}
          onClose={onClose}
          csvPercentage={csvPercentage}
        />
      </div>
    </div>
  );
};
