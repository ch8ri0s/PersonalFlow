// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — send chosen vCard files to `bulk-import:import-vcard`.
 *
 * Files are read as bytes and base64-encoded in chunks (a single spread of a
 * large file overflows the stack); the main process decodes each value's
 * CHARSET from those bytes.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { bulkImportClient } from '../../../ipc/clients';
import type { VCardImportReport } from '../../../ipc/operations/miscOperations';

export type VCardDuplicateHandling = 'skip' | 'update' | 'create_anyway';

export type VCardImportState =
  | { status: 'idle' }
  | { status: 'importing' }
  | { status: 'done'; report: VCardImportReport }
  | { status: 'failed'; reason: string };

export async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCodePoint(...bytes.subarray(i, i + CHUNK));
  }
  return globalThis.btoa(binary);
}

/** A state the import moved to (never `idle`). */
export type VCardImportStatus = Exclude<VCardImportState, { status: 'idle' }>;

/**
 * @param onStatusChange - each state the import moves to (Story 93.5: the
 * onboarding dialog locks its close while importing and reports the count).
 */
export function useVCardImport(
  onStatusChange?: (status: VCardImportStatus) => void
) {
  const [state, setRawState] = useState<VCardImportState>({ status: 'idle' });
  const latestOnStatusChange = useRef(onStatusChange);
  useEffect(() => {
    latestOnStatusChange.current = onStatusChange;
  }, [onStatusChange]);

  const setState = useCallback((next: VCardImportStatus) => {
    setRawState(next);
    latestOnStatusChange.current?.(next);
  }, []);

  const startImport = useCallback(
    async (files: File[], duplicateHandling: VCardDuplicateHandling) => {
      setState({ status: 'importing' });
      try {
        const encoded = await Promise.all(
          files.map(async (file) => ({
            name: file.name,
            contentBase64: await fileToBase64(file),
          }))
        );
        const result = await bulkImportClient['import-vcard']({
          files: encoded,
          duplicateHandling,
        });
        if (!result.success || !result.data) {
          setState({ status: 'failed', reason: result.error ?? '' });
          return;
        }
        setState({ status: 'done', report: result.data });
      } catch (error) {
        setState({ status: 'failed', reason: (error as Error).message });
      }
    },
    [setState]
  );

  return { state, startImport };
}
