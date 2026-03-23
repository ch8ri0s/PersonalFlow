// SPDX-License-Identifier: EUPL-1.2
/**
 * CSV Upload Zone Component
 *
 * Drag-and-drop file upload interface for CSV bulk import
 * Feature: 001-csv-bulk-import (T030-T032)
 */

import React from 'react';
import { useFileValidation } from './hooks/useFileValidation';
import { useFileDrop } from './hooks/useFileDrop';
import { UploadDropZone } from './components/UploadDropZone';
import { UploadError } from './components/UploadError';
import { FileRequirements } from './components/FileRequirements';

interface CSVUploadZoneProps {
  onFileSelected: (file: File) => void;
  isUploading?: boolean;
  error?: string | null;
  'data-testid'?: string;
}

export const CSVUploadZone: React.FC<CSVUploadZoneProps> = ({
  onFileSelected,
  isUploading = false,
  error = null,
  'data-testid': dataTestId,
}) => {
  const { validateFile, formatFileSize } = useFileValidation();

  const {
    isDragging,
    selectedFile,
    handleDragEnter,
    handleDragLeave,
    handleDragOver,
    handleDrop,
    handleFileInput,
  } = useFileDrop({ onFileSelected, validateFile });

  return (
    <div data-testid={dataTestId || 'csv-upload-zone'} className="space-y-4">
      <UploadDropZone
        isDragging={isDragging}
        isUploading={isUploading}
        selectedFile={selectedFile}
        formatFileSize={formatFileSize}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onFileInput={handleFileInput}
      />

      {error && <UploadError error={error} />}

      <FileRequirements />
    </div>
  );
};
