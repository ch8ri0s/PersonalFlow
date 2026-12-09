// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — what the contact file chooser does with the chosen files.
 *
 * One CSV file goes to the CSV flow; one or more vCard files go to the vCard
 * flow. Anything else (another type, a mix, two CSVs, too many or too large
 * files) is refused with a reason the chooser announces inline, and nothing
 * is sent.
 */
import React, { useCallback, useState } from 'react';

export const CSV_MAX_BYTES = 50 * 1024 * 1024;
/**
 * Mirrors the `bulk-import:import-vcard` schema limits (main process): 7 MB of
 * vCards in total keeps the base64 request under the 10 MB IPC payload cap.
 */
export const VCARD_MAX_TOTAL_BYTES = 7 * 1024 * 1024;
export const VCARD_MAX_FILES = 50;

export type ChooserErrorReason =
  | 'wrongType'
  | 'mixed'
  | 'multipleCsv'
  | 'tooManyFiles'
  | 'csvTooLarge'
  | 'vcardTotalTooLarge'
  | 'emptyCsv';

export interface ChooserError {
  reason: ChooserErrorReason;
  /** The file the reason is about, when there is one. */
  fileName?: string;
}

export type ChooserSelection =
  | { kind: 'csv'; file: File }
  | { kind: 'vcard'; files: File[] }
  | { kind: 'error'; error: ChooserError };

type FileKind = 'csv' | 'vcard' | 'other';

function kindOf(file: File): FileKind {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv')) return 'csv';
  if (name.endsWith('.vcf') || name.endsWith('.vcard')) return 'vcard';
  return 'other';
}

function classifyVCards(files: File[]): ChooserSelection {
  if (files.length > VCARD_MAX_FILES) {
    return { kind: 'error', error: { reason: 'tooManyFiles' } };
  }
  const total = files.reduce((sum, f) => sum + f.size, 0);
  if (total > VCARD_MAX_TOTAL_BYTES) {
    return { kind: 'error', error: { reason: 'vcardTotalTooLarge' } };
  }
  return { kind: 'vcard', files };
}

function classifyCsv(file: File): ChooserSelection {
  if (file.size > CSV_MAX_BYTES) {
    return {
      kind: 'error',
      error: { reason: 'csvTooLarge', fileName: file.name },
    };
  }
  if (file.size === 0) {
    return {
      kind: 'error',
      error: { reason: 'emptyCsv', fileName: file.name },
    };
  }
  return { kind: 'csv', file };
}

/** Pure routing rule for a set of chosen files. */
export function classifyChosenFiles(files: File[]): ChooserSelection | null {
  if (files.length === 0) return null;
  const other = files.find((f) => kindOf(f) === 'other');
  if (other) {
    return {
      kind: 'error',
      error: { reason: 'wrongType', fileName: other.name },
    };
  }
  const csvs = files.filter((f) => kindOf(f) === 'csv');
  if (csvs.length === 0) return classifyVCards(files);
  if (csvs.length < files.length) {
    return { kind: 'error', error: { reason: 'mixed' } };
  }
  if (csvs.length > 1) {
    return { kind: 'error', error: { reason: 'multipleCsv' } };
  }
  return classifyCsv(csvs[0]!);
}

interface UseContactFileChooserProps {
  onCsvSelected: (file: File) => void;
  onVCardsSelected: (files: File[]) => void;
  /** While a CSV uploads, drops are ignored (the button is disabled too). */
  disabled?: boolean;
}

export function useContactFileChooser({
  onCsvSelected,
  onVCardsSelected,
  disabled = false,
}: UseContactFileChooserProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<ChooserError | null>(null);

  const handleFiles = useCallback(
    (files: File[]) => {
      const selection = classifyChosenFiles(files);
      if (!selection) return;
      if (selection.kind === 'error') {
        setError(selection.error);
        return;
      }
      setError(null);
      if (selection.kind === 'csv') onCsvSelected(selection.file);
      else onVCardsSelected(selection.files);
    },
    [onCsvSelected, onVCardsSelected]
  );

  const stop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragEnter = useCallback(
    (e: React.DragEvent) => {
      stop(e);
      if (!disabled) setIsDragging(true);
    },
    [disabled]
  );

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    stop(e);
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      stop(e);
      setIsDragging(false);
      if (disabled) return;
      handleFiles(Array.from(e.dataTransfer.files));
    },
    [handleFiles, disabled]
  );

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      handleFiles(Array.from(e.target.files ?? []));
      // Let the same file be chosen again after a refusal or a reset.
      e.target.value = '';
    },
    [handleFiles]
  );

  return {
    isDragging,
    error,
    handleDragEnter,
    handleDragOver: stop,
    handleDragLeave,
    handleDrop,
    handleInputChange,
  };
}
