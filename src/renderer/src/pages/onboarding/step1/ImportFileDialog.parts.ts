// SPDX-License-Identifier: EUPL-1.2
/**
 * The import dialog's own polite region and its progress announcements
 * (Story 93.5). Kept apart from `ImportFileDialog.tsx` so each stays small.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ContactImportPhase } from '../../../components/BulkImport/ContactImportFlow';
import { csvImportPercent, quartileToAnnounce } from './importProgress';

export interface RegionMessage {
  text: string;
  /** Changes on every announcement, so the same text is spoken again. */
  nonce: number;
}

/** The dialog region's message and its announcer. */
export function useDialogRegion(): [
  RegionMessage | null,
  (text: string) => void,
] {
  const [message, setMessage] = useState<RegionMessage | null>(null);
  const announce = useCallback((text: string) => {
    setMessage((previous) => ({ text, nonce: (previous?.nonce ?? 0) + 1 }));
  }, []);
  return [message, announce];
}

interface ImportProgressOptions {
  phase: ContactImportPhase | null;
  storedCount: number | null;
  announce: (text: string) => void;
  t: (key: string, params?: Record<string, unknown>) => string;
}

const KEY = 'onboarding.contacts.importFile.dialog';

/**
 * CSV: the progress percent (stored count growth over the row total), with
 * one announcement per 25% threshold crossed. vCard: one "importing"
 * announcement (no total). Returns the CSV percent (null: unknown).
 */
export function useImportProgressAnnouncements({
  phase,
  storedCount,
  announce,
  t,
}: ImportProgressOptions): number | null {
  const importing = phase?.kind === 'importing' ? phase : null;
  // Baseline and announced quartile belong to one importing phase (a retry
  // is a new phase object). Taken during render, so the first percent of a
  // new import never uses the previous import's baseline.
  const run = useRef<{
    phase: ContactImportPhase | null;
    baseline: number | null;
    lastQuartile: number;
  }>({ phase: null, baseline: null, lastQuartile: 0 });
  if (importing && run.current.phase !== importing) {
    run.current = { phase: importing, baseline: storedCount, lastQuartile: 0 };
  }
  // The count was still pending when the import started: take the first one.
  if (importing && run.current.baseline === null && storedCount !== null) {
    run.current.baseline = storedCount;
  }

  useEffect(() => {
    if (importing?.format === 'vcard') {
      announce(t(`${KEY}.importingFiles`, { count: importing.fileCount }));
    }
    // Once per importing phase, in the language of that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importing]);

  const percent =
    importing?.format === 'csv'
      ? csvImportPercent({
          baseline: run.current.baseline,
          storedCount,
          totalRows: importing.totalRows,
        })
      : null;

  useEffect(() => {
    const quartile = quartileToAnnounce(run.current.lastQuartile, percent);
    if (quartile === null) return;
    run.current.lastQuartile = quartile;
    announce(t(`${KEY}.progress`, { percent: quartile }));
  }, [percent, announce, t]);

  return percent;
}
