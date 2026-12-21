// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — the vCard branch of `/import-contacts`: chosen files (each
 * removable) → duplicate options → importing (`aria-busy`) → report, or the
 * failure reason with "Try again" (announced assertively). Each view switch
 * moves focus to the new view's heading so it never falls to the body.
 *
 * Story 93.5: also mounted in the onboarding import dialog, which listens to
 * `onStatusChange` and passes `onClose` instead of `onViewContacts` (the
 * report then offers Close only: "View contacts" would mount the shell).
 */
import React, { useEffect, useRef, useState } from 'react';
import { FileText, X } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { Button } from '../../ui';
import { LoadingSpinner } from '../LoadingSpinner';
import { DuplicateHandlingOptions } from './components/DuplicateHandlingOptions';
import { VCardImportReportView } from './components/VCardImportReportView';
import {
  useVCardImport,
  type VCardDuplicateHandling,
  type VCardImportStatus,
} from './hooks/useVCardImport';

interface VCardImportFlowProps {
  files: File[];
  /** The list after a removal (never empty: removing the last file exits). */
  onFilesChange: (files: File[]) => void;
  /** Back to the file chooser (Back, Import more files, last file removed). */
  onExit: () => void;
  /** Page: the report offers "Import more files" and "View contacts". */
  onViewContacts?: () => void;
  /** Dialog: the report offers Close only. */
  onClose?: () => void;
  /** Each state the import moves to (importing, done, failed). */
  onStatusChange?: (status: VCardImportStatus) => void;
}

/**
 * Stable id per chosen File, assigned the first time the flow sees it (at
 * selection). Same-named or re-chosen files each get their own id.
 */
const fileIds = new WeakMap<File, number>();
let nextFileId = 0;
function fileKey(file: File): number {
  let id = fileIds.get(file);
  if (id === undefined) {
    id = nextFileId++;
    fileIds.set(file, id);
  }
  return id;
}

type HeadingRef = React.RefObject<HTMLHeadingElement | null>;
const headingClass = 'text-lg font-semibold text-foreground outline-none';

const ChosenFiles: React.FC<{
  files: File[];
  onRemoveFile: (file: File) => void;
}> = ({ files, onRemoveFile }) => {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="vcard-files-heading">
      <h3
        id="vcard-files-heading"
        className="text-sm font-medium text-foreground mb-2"
      >
        {t('bulkImport.vcard.filesHeading', { count: files.length })}
      </h3>
      <ul data-testid="vcard-file-list" className="space-y-2">
        {files.map((file) => (
          <li
            key={fileKey(file)}
            className="flex items-center justify-between gap-3 rounded-md border px-3 py-2"
          >
            <span className="flex items-center gap-2 text-sm text-foreground">
              <FileText aria-hidden="true" className="w-4 h-4" />
              {file.name}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onRemoveFile(file)}
              aria-label={t('bulkImport.vcard.removeFile', { name: file.name })}
            >
              <X aria-hidden="true" className="w-4 h-4" />
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
};

const ImportFailed: React.FC<{
  reason: string;
  onRetry: () => void;
  onBack: () => void;
  headingRef: HeadingRef;
}> = ({ reason, onRetry, onBack, headingRef }) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <div
        data-testid="vcard-import-failed"
        className="p-4 rounded-lg border border-error-300 dark:border-error-700 bg-error-50 dark:bg-error-950 text-sm"
      >
        {/* Focus lands on the heading; only the reason is a live alert, so
            the title is not announced twice. */}
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="font-medium text-error-950 dark:text-error-100 outline-none"
        >
          {t('bulkImport.vcard.failedTitle')}
        </h2>
        <p role="alert" className="text-error-700 dark:text-error-300">
          {reason || t('bulkImport.vcard.failedUnknown')}
        </p>
      </div>
      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onBack}>
          {t('bulkImport.back')}
        </Button>
        <Button type="button" onClick={onRetry}>
          {t('bulkImport.vcard.tryAgain')}
        </Button>
      </div>
    </div>
  );
};

export const VCardImportFlow: React.FC<VCardImportFlowProps> = ({
  files,
  onFilesChange,
  onExit,
  onViewContacts,
  onClose,
  onStatusChange,
}) => {
  const { t } = useTranslation();
  const onRemoveFile = (file: File) => {
    const rest = files.filter((f) => f !== file);
    if (rest.length > 0) onFilesChange(rest);
    else onExit();
  };
  const [duplicateHandling, setDuplicateHandling] =
    useState<VCardDuplicateHandling>('skip');
  const { state, startImport } = useVCardImport(onStatusChange);
  const runImport = () => startImport(files, duplicateHandling);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, [state.status]);

  if (state.status === 'importing') {
    return (
      <output
        aria-busy="true"
        data-testid="vcard-importing"
        className="flex flex-col items-center gap-3 py-8"
      >
        <span aria-hidden="true">
          <LoadingSpinner size="md" centered={false} />
        </span>
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-sm text-muted-foreground outline-none"
        >
          {t('bulkImport.vcard.importing', { count: files.length })}
        </h2>
      </output>
    );
  }

  if (state.status === 'failed') {
    return (
      <ImportFailed
        reason={state.reason}
        onRetry={runImport}
        onBack={onExit}
        headingRef={headingRef}
      />
    );
  }

  if (state.status === 'done') {
    return (
      <div className="space-y-6">
        <VCardImportReportView report={state.report} headingRef={headingRef} />
        <div className="flex justify-between">
          {onViewContacts && (
            <>
              <Button type="button" variant="outline" onClick={onExit}>
                {t('bulkImport.vcard.importMore')}
              </Button>
              <Button type="button" onClick={onViewContacts}>
                {t('bulkImport.vcard.viewContacts')}
              </Button>
            </>
          )}
          {onClose && (
            <Button
              type="button"
              className="ml-auto"
              onClick={onClose}
              data-testid="vcard-import-close"
            >
              {t('bulkImport.report.close')}
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div data-testid="vcard-import-flow" className="space-y-6">
      <h2 ref={headingRef} tabIndex={-1} className={headingClass}>
        {t('bulkImport.vcard.title')}
      </h2>
      <ChosenFiles files={files} onRemoveFile={onRemoveFile} />
      <DuplicateHandlingOptions
        value={duplicateHandling}
        onChange={setDuplicateHandling}
        data-testid="vcard-duplicate-handling"
      />
      <div className="flex justify-between">
        <Button type="button" variant="outline" onClick={onExit}>
          {t('bulkImport.back')}
        </Button>
        <Button
          type="button"
          onClick={runImport}
          disabled={files.length === 0}
          data-testid="vcard-import-start"
        >
          {t('bulkImport.vcard.startImport')}
        </Button>
      </div>
    </div>
  );
};
