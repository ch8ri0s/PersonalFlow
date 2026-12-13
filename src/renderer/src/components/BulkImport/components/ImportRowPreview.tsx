// SPDX-License-Identifier: EUPL-1.2
/**
 * The CSV import preview (DW-1132): per row, what the import is expected to
 * do — create, update, skip — and the rows with errors, before anything is
 * written. Rows come from `buildImportPreview`; the outcome follows the
 * duplicate handling chosen above it, so changing it updates the table.
 *
 * By default only the rows that need a look (matched, errors, repeated in
 * the file) are listed; "Show all rows" lists the file. Long lists stop at
 * MAX_ROWS with a note.
 */
import React, { useId, useMemo, useState } from 'react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import {
  countPreview,
  type PreviewCounts,
  type PreviewRow,
} from '../importPreview';

export const MAX_PREVIEW_ROWS = 200;

const needsAttention = (row: PreviewRow) =>
  row.action !== 'create' ||
  row.warnings.length > 0 ||
  row.match !== null ||
  row.sameAsRow !== null ||
  row.repeatedInFile;

const CountsLine: React.FC<{ counts: PreviewCounts }> = ({ counts }) => {
  const { t } = useTranslation();
  return (
    <ul
      className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-foreground"
      data-testid="import-preview-counts"
    >
      <li data-testid="import-preview-count-create">
        {t('bulkImport.preview.counts.create', { count: counts.create })}
      </li>
      <li data-testid="import-preview-count-update">
        {t('bulkImport.preview.counts.update', { count: counts.update })}
      </li>
      <li data-testid="import-preview-count-skip">
        {t('bulkImport.preview.counts.skip', { count: counts.skip })}
      </li>
      <li data-testid="import-preview-count-error">
        {t('bulkImport.preview.counts.error', { count: counts.error })}
      </li>
    </ul>
  );
};

const matchLabel = (row: PreviewRow) =>
  row.match?.name ?? row.match?.email ?? '';

type Translate = ReturnType<typeof useTranslation>['t'];

/**
 * DW-1132 review: the validation problems main reports, shown in the UI
 * language. Keyed by field first: the validate step reports a bad email or
 * phone twice (once as `<field>:missing_required` from its required-field
 * pass, once as `<field>:invalid_format`), and only the identity problem is
 * `contact:missing_required`. A field not listed falls back to main's own
 * (English) message. Equal texts are shown once.
 */
const REASON_KEYS: Record<string, string> = {
  'contact:missing_required': 'missingRequired',
  email: 'emailInvalid',
  phone: 'phoneInvalid',
};

type Problem = PreviewRow['errors'][number];

function reasonText(problem: Problem, t: Translate): string {
  const key =
    REASON_KEYS[`${problem.fieldName}:${problem.errorType}`] ??
    REASON_KEYS[problem.fieldName];
  return key ? t(`bulkImport.preview.reason.${key}`) : problem.errorMessage;
}

function reasonsText(problems: Problem[], t: Translate): string {
  return [...new Set(problems.map((p) => reasonText(p, t)))].join('; ');
}

/** The outcome of a row matched to a contact an earlier row creates. */
function sameAsRowText(row: PreviewRow, t: Translate): string {
  const values = { row: row.sameAsRow };
  if (row.action === 'skip')
    return t('bulkImport.preview.outcome.skipSameAsRow', values);
  if (row.action === 'update')
    return t('bulkImport.preview.outcome.updateSameAsRow', values);
  return t('bulkImport.preview.outcome.createDespiteSameAsRow', values);
}

function outcomeText(row: PreviewRow, t: Translate): string {
  if (row.action === 'error') {
    return t('bulkImport.preview.outcome.error', {
      reasons: reasonsText(row.errors, t),
    });
  }
  if (row.sameAsRow !== null) return sameAsRowText(row, t);
  const existing = matchLabel(row);
  if (row.action === 'skip')
    return t('bulkImport.preview.outcome.skip', { existing });
  if (row.action === 'update')
    return t('bulkImport.preview.outcome.update', { existing });
  return row.match
    ? t('bulkImport.preview.outcome.createDespiteMatch', { existing })
    : t('bulkImport.preview.outcome.create');
}

const OutcomeCell: React.FC<{ row: PreviewRow }> = ({ row }) => {
  const { t } = useTranslation();
  const text = outcomeText(row, t);
  return (
    <td className="px-3 py-2 align-top">
      <span data-testid={`import-preview-outcome-${row.rowNumber}`}>
        {text}
      </span>
      {row.warnings.length > 0 && (
        <span
          className="block text-xs text-muted-foreground"
          data-testid={`import-preview-warning-${row.rowNumber}`}
        >
          {t('bulkImport.preview.savedAsWritten', {
            reasons: reasonsText(row.warnings, t),
          })}
        </span>
      )}
      {row.repeatedInFile && (
        <span className="block text-xs text-muted-foreground">
          {t('bulkImport.preview.repeatedInFile')}
        </span>
      )}
    </td>
  );
};

/** The listed rows, in a scrolling, keyboard-reachable region. */
const PreviewTable: React.FC<{ rows: PreviewRow[] }> = ({ rows }) => {
  const { t } = useTranslation();
  return (
    <div
      // DW-1132 review: a scrolling region must take keyboard focus
      // (axe scrollable-region-focusable) and say what it holds.
      role="region"
      tabIndex={0}
      aria-label={t('bulkImport.preview.tableLabel')}
      className="max-h-80 overflow-auto rounded-lg border focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="import-preview-table-region"
    >
      <table className="w-full text-sm" data-testid="import-preview-table">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">
              {t('bulkImport.preview.rowColumn')}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {t('bulkImport.preview.contactColumn')}
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              {t('bulkImport.preview.outcomeColumn')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.rowNumber}
              className="border-t"
              data-testid={`import-preview-row-${row.rowNumber}`}
            >
              <td className="px-3 py-2 align-top tabular-nums">
                {row.rowNumber}
              </td>
              <td className="px-3 py-2 align-top">
                {row.name ?? row.email ?? t('bulkImport.preview.noName')}
                {row.name && row.email && (
                  <span className="block text-xs text-muted-foreground">
                    {row.email}
                  </span>
                )}
              </td>
              <OutcomeCell row={row} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

interface ImportRowPreviewProps {
  rows: PreviewRow[];
}

export const ImportRowPreview: React.FC<ImportRowPreviewProps> = ({ rows }) => {
  const { t } = useTranslation();
  const headingId = useId();
  const [showAll, setShowAll] = useState(false);
  const counts = useMemo(() => countPreview(rows), [rows]);
  const listed = useMemo(
    () => (showAll ? rows : rows.filter(needsAttention)),
    [rows, showAll]
  );
  const shown = listed.slice(0, MAX_PREVIEW_ROWS);

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3"
      data-testid="import-preview"
    >
      <h4 id={headingId} className="text-sm font-semibold text-foreground">
        {t('bulkImport.preview.title')}
      </h4>
      <CountsLine counts={counts} />
      <p className="text-xs text-muted-foreground">
        {t('bulkImport.preview.errorRowsNote')}
      </p>
      {/* DW-1297: only exact email repeats inside the file are forecast;
          a one-row file has none, so the note would be noise. */}
      {rows.length > 1 && (
        <p
          className="text-xs text-muted-foreground"
          data-testid="import-preview-in-file-note"
        >
          {t('bulkImport.preview.inFileNearDuplicatesNote')}
        </p>
      )}

      <label className="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          checked={showAll}
          onChange={(event) => setShowAll(event.target.checked)}
          data-testid="import-preview-show-all"
        />
        {t('bulkImport.preview.showAll')}
      </label>

      {shown.length === 0 ? (
        <p
          className="text-sm text-muted-foreground"
          data-testid="import-preview-all-new"
        >
          {t('bulkImport.preview.allNew')}
        </p>
      ) : (
        <PreviewTable rows={shown} />
      )}
      {listed.length > shown.length && (
        <p className="text-xs text-muted-foreground">
          {t('bulkImport.preview.truncated', {
            shown: shown.length,
            total: listed.length,
          })}
        </p>
      )}
    </section>
  );
};
