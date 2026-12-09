// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — what a vCard import did: added / merged / skipped counts,
 * files with no contacts or chosen twice, and every entry that was not
 * imported, named in a real list. Nothing is dropped silently.
 */
import React from 'react';
import { useTranslation } from '../../../hooks';
import type { VCardImportReport } from '../../../ipc/operations/miscOperations';

interface VCardImportReportViewProps {
  report: VCardImportReport;
  /** Receives focus when the report appears (VCardImportFlow). */
  headingRef?: React.Ref<HTMLHeadingElement>;
}

const FILE_NOTE_KEYS = {
  no_contacts: 'bulkImport.vcard.fileNoContacts',
  duplicate: 'bulkImport.vcard.fileDuplicate',
  rejected: 'bulkImport.vcard.fileRejected',
} as const;

const FileNotes: React.FC<{ files: VCardImportReport['files'] }> = ({
  files,
}) => {
  const { t } = useTranslation();
  const noted = files.filter((f) => f.status !== 'read');
  if (noted.length === 0) return null;
  return (
    <ul data-testid="vcard-report-files" className="text-sm space-y-1">
      {noted.map((file) => (
        <li key={file.index}>
          {t(FILE_NOTE_KEYS[file.status as keyof typeof FILE_NOTE_KEYS], {
            name: file.name,
          })}
        </li>
      ))}
    </ul>
  );
};

const NotImportedList: React.FC<{
  entries: VCardImportReport['notImported'];
}> = ({ entries }) => {
  const { t } = useTranslation();
  if (entries.length === 0) return null;
  return (
    <section aria-labelledby="vcard-report-not-imported-heading">
      <h4
        id="vcard-report-not-imported-heading"
        className="text-sm font-medium text-foreground"
      >
        {t('bulkImport.vcard.notImportedHeading', { count: entries.length })}
      </h4>
      <ul
        data-testid="vcard-report-not-imported"
        className="mt-2 text-sm text-muted-foreground list-disc pl-5 space-y-1"
      >
        {entries.map((entry) => (
          <li key={`${entry.fileIndex}-${entry.position}-${entry.reason}`}>
            {t(`bulkImport.vcard.reasons.${entry.reason}`, {
              name:
                entry.name ??
                t('bulkImport.vcard.entryAt', { position: entry.position }),
              file: entry.file,
            })}
          </li>
        ))}
      </ul>
    </section>
  );
};

export const VCardImportReportView: React.FC<VCardImportReportViewProps> = ({
  report,
  headingRef,
}) => {
  const { t } = useTranslation();
  return (
    // Not a live region: focus moves to the heading, and a long
    // not-imported list must not be read out as one status update.
    <section
      data-testid="vcard-report"
      aria-labelledby="vcard-report-heading"
      className="block space-y-4"
    >
      <h2
        id="vcard-report-heading"
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold text-foreground outline-none"
      >
        {t('bulkImport.vcard.reportTitle')}
      </h2>
      <ul data-testid="vcard-report-counts" className="text-sm space-y-1">
        <li>{t('bulkImport.vcard.added', { count: report.added })}</li>
        <li>{t('bulkImport.vcard.merged', { count: report.merged })}</li>
        <li>{t('bulkImport.vcard.skipped', { count: report.skipped })}</li>
      </ul>
      <FileNotes files={report.files} />
      <NotImportedList entries={report.notImported} />
      <p className="text-sm text-muted-foreground">
        {t('bulkImport.vcard.photosGroupsNote')}
      </p>
    </section>
  );
};
