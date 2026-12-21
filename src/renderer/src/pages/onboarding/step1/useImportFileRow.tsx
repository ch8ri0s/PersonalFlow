// SPDX-License-Identifier: EUPL-1.2
/**
 * The "Import a file" row (Story 93.5, EXPERIENCE › File import dialog): opens
 * the import dialog over step 1 and writes the row's state into the step-1
 * session store (`setWayInState`, never persisted).
 *
 * - Activation opens a fresh dialog, unless another modal is open
 *   (`modalCount > 0`: dialogs never stack).
 * - Importing → In progress; report → Done "n contacts added" (zero: "no new
 *   contacts"); a failure then close → Failed with "Try again" (reopens the
 *   dialog); closed before importing → the row as it was.
 * - On close focus returns to the row's primary control, and a finished
 *   import is announced once through the frame (polite).
 *
 * The row's words are derived at render from the stored state and `count`,
 * so they follow a language change.
 */
import {
  useCallback,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from 'react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { useUIStore } from '../../../stores/uiStore';
import type {
  ChoiceRowAction,
  ChoiceRowState,
  ChoiceRowStatus,
} from '../../../components/setup/ChoiceRow';
import type { ContactImportPhase } from '../../../components/BulkImport/ContactImportFlow';
import {
  getWayInState,
  setWayInState,
  useWayInStates,
  type WayInSessionState,
} from './waysInSession';
import { ImportFileDialog } from './ImportFileDialog';

const KEY = 'onboarding.contacts.importFile';

type Translate = (key: string, params?: Record<string, unknown>) => string;

export type AnnounceImportOutcome = (
  key: string,
  params?: Record<string, string | number>
) => void;

export interface UseImportFileRowOptions {
  /** The live stored contact count (the dialog's CSV progress). */
  storedCount: number | null;
  /** Takes a fully qualified translation key (as the Apple row's announcer). */
  announce: AnnounceImportOutcome;
}

export interface ImportFileRow {
  state: ChoiceRowState;
  status?: ChoiceRowStatus;
  action?: ChoiceRowAction;
  onActivate: () => void;
  primaryRef: RefObject<HTMLButtonElement | null>;
  /** Render wherever the row lives. */
  importDialog: ReactElement;
}

/** What the open dialog has finished, if anything. */
type DialogOutcome = { kind: 'done'; added: number } | { kind: 'failed' };

/** The row's status words for a session state. Pure. */
export function importRowWords(
  session: WayInSessionState,
  t: Translate
): string | undefined {
  switch (session.state) {
    case 'inProgress':
      return t(`${KEY}.inProgress`);
    case 'done':
      return (session.count ?? 0) > 0
        ? t(`${KEY}.added`, { count: session.count })
        : t(`${KEY}.noneAdded`);
    case 'failed':
      return t(`${KEY}.failed`);
    default:
      return undefined;
  }
}

/** The one frame announcement for a finished import. Pure. */
export function importOutcomeAnnouncement(outcome: DialogOutcome): {
  key: string;
  params?: Record<string, number>;
} {
  if (outcome.kind === 'failed') return { key: `${KEY}.announce.failed` };
  if (outcome.added === 0) return { key: `${KEY}.announce.noneAdded` };
  // added > 0 means a contact is stored, so step 1 shows Continue.
  return {
    key: `${KEY}.announce.addedContinue`,
    params: { count: outcome.added },
  };
}

export function useImportFileRow({
  storedCount,
  announce,
}: UseImportFileRowOptions): ImportFileRow {
  const { t } = useTranslation();
  const session = useWayInStates().importFile;
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [dialogKey, setDialogKey] = useState(0);
  const beforeOpen = useRef<WayInSessionState>(session);
  const outcome = useRef<DialogOutcome | null>(null);
  const pendingAnnouncement = useRef<DialogOutcome | null>(null);

  const write = useCallback(
    (state: ChoiceRowState, count?: number) => {
      const next: WayInSessionState = { state, count };
      setWayInState('importFile', { ...next, status: statusOf(next, t) });
    },
    [t]
  );

  const onActivate = useCallback(() => {
    if (open || useUIStore.getState().modalCount > 0) return;
    beforeOpen.current = getWayInState('importFile');
    outcome.current = null;
    setDialogKey((key) => key + 1);
    setOpen(true);
  }, [open]);

  const onPhaseChange = useCallback(
    (phase: ContactImportPhase) => {
      if (phase.kind === 'importing') {
        outcome.current = null;
        write('inProgress');
      } else if (phase.kind === 'done') {
        outcome.current = { kind: 'done', added: phase.added };
        write('done', phase.added);
      } else {
        outcome.current = { kind: 'failed' };
      }
    },
    [write]
  );

  const onClose = useCallback(() => {
    const finished = outcome.current;
    if (finished?.kind === 'failed') write('failed');
    else if (!finished) setWayInState('importFile', beforeOpen.current);
    pendingAnnouncement.current = finished;
    setOpen(false);
  }, [write]);

  // After the dialog is gone (the frame's region is no longer hidden by it).
  const onCloseAutoFocus = useCallback(
    (event: Event) => {
      event.preventDefault();
      primaryRef.current?.focus();
      const finished = pendingAnnouncement.current;
      pendingAnnouncement.current = null;
      if (!finished) return;
      const message = importOutcomeAnnouncement(finished);
      announce(message.key, message.params);
    },
    [announce]
  );

  // "Try again" reopens the dialog; focus the primary control first so a
  // refused open never drops focus.
  const onTryAgain = useCallback(() => {
    primaryRef.current?.focus();
    onActivate();
  }, [onActivate]);

  const importDialog = (
    <ImportFileDialog
      key={dialogKey}
      open={open}
      onClose={onClose}
      onPhaseChange={onPhaseChange}
      onCloseAutoFocus={onCloseAutoFocus}
      storedCount={storedCount}
    />
  );

  return {
    state: session.state,
    status: statusOf(session, t),
    action:
      session.state === 'failed'
        ? { label: t(`${KEY}.tryAgain`), onClick: onTryAgain }
        : undefined,
    onActivate,
    primaryRef,
    importDialog,
  };
}

function statusOf(
  session: WayInSessionState,
  t: Translate
): ChoiceRowStatus | undefined {
  const words = importRowWords(session, t);
  return words === undefined ? undefined : { words };
}
