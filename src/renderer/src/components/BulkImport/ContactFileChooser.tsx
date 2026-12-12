// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — contact file chooser for `/import-contacts`.
 *
 * A real "Choose files" button plus a drop zone (dragging is never the only
 * way). Accepts one CSV file or one or more vCard files; a refused choice is
 * announced inline (`role="alert"`) and nothing is sent. Keeps the
 * `csv-upload-zone` / `csv-upload-zone-input` test ids the CSV e2e drives.
 */
import React, { useRef } from 'react';
import { AlertCircle, Upload } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { Button } from '../../ui';
import { LoadingSpinner } from '../LoadingSpinner';
import {
  useContactFileChooser,
  VCARD_MAX_FILES,
  type ChooserError,
} from './hooks/useContactFileChooser';

interface ContactFileChooserProps {
  onCsvSelected: (file: File) => void;
  onVCardsSelected: (files: File[]) => void;
  /** The CSV upload is being parsed. */
  isUploading?: boolean;
  /** CSV upload failure from the page. */
  uploadError?: string | null;
}

function useErrorMessage() {
  const { t } = useTranslation();
  return (error: ChooserError) =>
    t(`bulkImport.chooser.errors.${error.reason}`, {
      name: error.fileName,
      max: VCARD_MAX_FILES,
    });
}

const CHOOSER_ERROR_ID = 'contact-file-chooser-error';
const UPLOAD_ERROR_ID = 'contact-file-chooser-upload-error';

const ChooserAlert: React.FC<{
  id: string;
  title?: string;
  message: string;
  testId: string;
}> = ({ id, title, message, testId }) => (
  <div
    id={id}
    role="alert"
    data-testid={testId}
    className="flex items-start gap-2 p-4 bg-error-50 dark:bg-error-950 border border-error-300 dark:border-error-700 rounded-lg"
  >
    <AlertCircle
      aria-hidden="true"
      className="w-5 h-5 text-error-500 flex-shrink-0 mt-0.5"
    />
    <div className="flex-1 text-sm">
      {title && (
        <p className="font-medium text-error-950 dark:text-error-100">
          {title}
        </p>
      )}
      <p className="text-error-700 dark:text-error-300">{message}</p>
    </div>
  </div>
);

export const ContactFileChooser: React.FC<ContactFileChooserProps> = ({
  onCsvSelected,
  onVCardsSelected,
  isUploading = false,
  uploadError = null,
}) => {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const inputRef = useRef<HTMLInputElement>(null);
  const chooser = useContactFileChooser({
    onCsvSelected,
    onVCardsSelected,
    disabled: isUploading,
  });

  // A refused choice or failed upload also describes "Choose files", so it is
  // read again when focus returns to the button (Story 93.5).
  const describedBy = [
    'contact-file-chooser-formats',
    'contact-file-chooser-limits',
    chooser.error && CHOOSER_ERROR_ID,
    uploadError && UPLOAD_ERROR_ID,
  ]
    .filter(Boolean)
    .join(' ');

  const zoneClass = chooser.isDragging
    ? 'border-info-600 bg-info-50 dark:bg-info-700/20'
    : 'border-border';

  return (
    <div data-testid="csv-upload-zone" className="space-y-4">
      <div
        data-testid="csv-upload-zone-dropzone"
        aria-busy={isUploading}
        className={`relative flex flex-col items-center gap-3 border-2 border-dashed rounded-lg p-8 text-center ${zoneClass}`}
        onDragEnter={chooser.handleDragEnter}
        onDragOver={chooser.handleDragOver}
        onDragLeave={chooser.handleDragLeave}
        onDrop={chooser.handleDrop}
      >
        <Upload
          aria-hidden="true"
          className="w-10 h-10 text-muted-foreground"
        />
        <p
          id="contact-file-chooser-formats"
          className="text-sm text-foreground"
        >
          {t('bulkImport.chooser.formats')}
        </p>
        <Button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={isUploading}
          aria-describedby={describedBy}
          data-testid="contact-file-chooser-button"
          className="focus-visible:ring-2 focus-visible:ring-offset-2"
        >
          {t('bulkImport.chooser.chooseFiles')}
        </Button>
        <p className="text-sm text-muted-foreground">
          {t('bulkImport.chooser.dropHint')}
        </p>
        <p
          id="contact-file-chooser-limits"
          className="text-xs text-muted-foreground"
        >
          {t('bulkImport.chooser.limits')}
        </p>
        <input
          ref={inputRef}
          data-testid="csv-upload-zone-input"
          type="file"
          multiple
          accept=".csv,.vcf,.vcard,text/csv,text/vcard"
          onChange={chooser.handleInputChange}
          disabled={isUploading}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />
        {isUploading && (
          <output className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/80 rounded-lg">
            <span aria-hidden="true">
              <LoadingSpinner size="md" centered={false} />
            </span>
            <p className="text-sm text-muted-foreground">
              {t('bulkImport.chooser.parsingCsv')}
            </p>
          </output>
        )}
      </div>

      {chooser.error && (
        <ChooserAlert
          id={CHOOSER_ERROR_ID}
          testId="contact-file-chooser-error"
          message={errorMessage(chooser.error)}
        />
      )}
      {uploadError && (
        <ChooserAlert
          id={UPLOAD_ERROR_ID}
          testId="csv-upload-zone-error"
          title={t('bulkImport.chooser.uploadErrorTitle')}
          message={uploadError}
        />
      )}
    </div>
  );
};
