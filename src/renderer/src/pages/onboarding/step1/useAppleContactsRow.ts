// SPDX-License-Identifier: EUPL-1.2
/**
 * The Apple Contacts row (Story 93.4, EXPERIENCE › Apple Contacts, › Empty
 * screens): turns the sync runner's phase into `choice-row` props, for step 1
 * and the empty contacts list / graph (`NoContactsChoices`).
 *
 * Activation goes through the consent gate (`useConsentGatedConnect`, fresh
 * read; a decline leaves the row as it was), then starts the module-level
 * runner, which outlives this hook. Returning from the system prompt or from
 * System Settings focuses the row's primary control and starts nothing.
 * Each outcome is announced once, through the host's announcer (polite).
 */
import {
  useCallback,
  useEffect,
  useRef,
  type ReactElement,
  type RefObject,
} from 'react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { useConsentGatedConnect } from '../../../hooks/privacy/useConsentGatedConnect';
import { systemClient } from '../../../ipc/clients';
import type {
  ChoiceRowAction,
  ChoiceRowState,
  ChoiceRowStatus,
} from '../../../components/setup/ChoiceRow';
import {
  consentRefusalKey,
  consentRefusalMessage,
} from '../../../utils/consentRefusalMessage';
import { logger } from '../../../utils/logger';
import {
  isAppleSyncBusy,
  startAppleSync,
  useAppleSync,
  type AppleSyncSnapshot,
} from './appleSync';

/** The Contacts pane of System Settings › Privacy & Security. */
export const CONTACTS_PRIVACY_SETTINGS_URL =
  'x-apple.systempreferences:com.apple.preference.security?Privacy_Contacts';

const KEY = 'onboarding.contacts.appleContacts';

export type AppleOutcomeParams = Record<string, string | number>;

/** Takes a fully qualified translation key, as `statusSlice.announce` does. */
export type AnnounceAppleOutcome = (
  key: string,
  params?: AppleOutcomeParams
) => void;

export interface UseAppleContactsRowOptions {
  /** The live stored contact count (null while pending). */
  storedCount: number | null;
  announce: AnnounceAppleOutcome;
  /** Step 1: an added count also says "Continue is available.". */
  continueHint?: boolean;
}

export interface AppleContactsRow {
  state: ChoiceRowState;
  status?: ChoiceRowStatus;
  action?: ChoiceRowAction;
  onActivate: () => void;
  primaryRef: RefObject<HTMLButtonElement | null>;
  /** Render wherever the row lives (null when closed). */
  consentDialog: ReactElement | null;
}

type Translate = (key: string, params?: Record<string, unknown>) => string;

interface RowViewOptions {
  storedCount: number | null;
  t: Translate;
  onOpenSettings: () => void;
  onTryAgain: () => void;
}

type RowView = Pick<AppleContactsRow, 'state' | 'status' | 'action'>;

function inProgressView(
  snapshot: AppleSyncSnapshot,
  { storedCount, t }: RowViewOptions
): RowView {
  if (snapshot.phase === 'checking') {
    return { state: 'inProgress', status: { words: t(`${KEY}.checking`) } };
  }
  if (storedCount === null || snapshot.baseline === null) {
    return { state: 'inProgress', status: { words: t(`${KEY}.syncing`) } };
  }
  const count = Math.max(0, storedCount - snapshot.baseline);
  return {
    state: 'inProgress',
    status: { words: t(`${KEY}.soFar`, { count }) },
  };
}

function failedView(
  snapshot: AppleSyncSnapshot,
  { t, onOpenSettings, onTryAgain }: RowViewOptions
): RowView {
  const failure = snapshot.failure ?? { kind: 'failed' };
  const tryAgain = { label: t(`${KEY}.tryAgain`), onClick: onTryAgain };
  switch (failure.kind) {
    case 'refused':
      return {
        state: 'failed',
        status: { words: t(`${KEY}.refused`) },
        action: { label: t(`${KEY}.openSettings`), onClick: onOpenSettings },
      };
    case 'restricted':
      return { state: 'failed', status: { words: t(`${KEY}.restricted`) } };
    case 'consent': {
      const reason = consentRefusalMessage(failure.code, t);
      return {
        state: 'failed',
        status: {
          words: reason
            ? t(`${KEY}.failedWithReason`, { reason })
            : t(`${KEY}.syncFailed`),
        },
        action: tryAgain,
      };
    }
    default:
      return {
        state: 'failed',
        status: { words: t(`${KEY}.syncFailed`) },
        action: tryAgain,
      };
  }
}

/** The row's `{state, status, action}` for a runner snapshot. Pure. */
export function appleRowView(
  snapshot: AppleSyncSnapshot,
  options: RowViewOptions
): RowView {
  switch (snapshot.phase) {
    case 'checking':
    case 'syncing':
      return inProgressView(snapshot, options);
    case 'done': {
      const added = snapshot.added ?? 0;
      const words =
        added > 0
          ? options.t(`${KEY}.added`, { count: added })
          : options.t(`${KEY}.noneAdded`);
      return { state: 'done', status: { words } };
    }
    case 'failed':
      return failedView(snapshot, options);
    default:
      return { state: 'idle' };
  }
}

export interface AppleAnnouncement {
  key: string;
  params?: AppleOutcomeParams;
}

/** The one announcement for the snapshot's outcome; null when none. Pure. */
export function appleOutcomeAnnouncement(
  snapshot: AppleSyncSnapshot,
  { continueHint = false }: Pick<UseAppleContactsRowOptions, 'continueHint'>
): AppleAnnouncement | null {
  if (snapshot.phase === 'done') {
    const added = snapshot.added ?? 0;
    if (added === 0) return { key: `${KEY}.announce.noneAdded` };
    // added > 0 means a contact is stored, so Continue is on screen.
    return {
      key: `${KEY}.announce.${continueHint ? 'addedContinue' : 'added'}`,
      params: { count: added },
    };
  }
  if (snapshot.phase !== 'failed') return null;
  const failure = snapshot.failure ?? { kind: 'failed' };
  if (failure.kind === 'consent') {
    return {
      key: consentRefusalKey(failure.code) ?? `${KEY}.announce.syncFailed`,
    };
  }
  const name = failure.kind === 'failed' ? 'syncFailed' : failure.kind;
  return { key: `${KEY}.announce.${name}` };
}

/** Announces each new outcome once; a remount never replays an old one. */
function useOutcomeAnnouncement(
  snapshot: AppleSyncSnapshot,
  options: UseAppleContactsRowOptions
): void {
  const announced = useRef(snapshot.outcomeId);
  const latest = useRef(options);
  latest.current = options;
  useEffect(() => {
    if (snapshot.outcomeId === announced.current) return;
    announced.current = snapshot.outcomeId;
    const message = appleOutcomeAnnouncement(snapshot, latest.current);
    if (message) latest.current.announce(message.key, message.params);
  }, [snapshot]);
}

/**
 * Focuses the primary control when the system prompt returns, and on the
 * first window focus after System Settings was opened. Never starts a sync.
 */
function useFocusOnReturn(
  promptReturnId: number,
  primaryRef: RefObject<HTMLButtonElement | null>
): (awaiting: boolean) => void {
  const seenPromptReturn = useRef(promptReturnId);
  const awaitingSettings = useRef(false);

  useEffect(() => {
    if (promptReturnId === seenPromptReturn.current) return;
    seenPromptReturn.current = promptReturnId;
    primaryRef.current?.focus();
  }, [promptReturnId, primaryRef]);

  useEffect(() => {
    const onFocus = () => {
      if (!awaitingSettings.current) return;
      awaitingSettings.current = false;
      primaryRef.current?.focus();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [primaryRef]);

  return useCallback((awaiting: boolean) => {
    awaitingSettings.current = awaiting;
  }, []);
}

/** Opens the Contacts privacy pane; false when it could not be opened. */
async function openContactsPrivacySettings(): Promise<boolean> {
  try {
    const result = await systemClient.openExternal({
      url: CONTACTS_PRIVACY_SETTINGS_URL,
    });
    if (result?.success) return true;
    logger.warn('Apple sync: could not open System Settings', {
      error: result?.error,
    });
  } catch (error) {
    logger.warn('Apple sync: could not open System Settings', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return false;
}

export function useAppleContactsRow(
  options: UseAppleContactsRowOptions
): AppleContactsRow {
  const { t } = useTranslation();
  const snapshot = useAppleSync();
  const { requestConnect, consentDialog } = useConsentGatedConnect();
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  const setAwaitingSettings = useFocusOnReturn(
    snapshot.promptReturnId,
    primaryRef
  );
  useOutcomeAnnouncement(snapshot, options);

  const onActivate = useCallback(() => {
    if (isAppleSyncBusy()) return;
    // The action only starts the runner: awaiting the whole import here
    // would hold the gate (and its consent-recorded toast) for minutes.
    void requestConnect('macContacts', async () => {
      void startAppleSync();
    });
  }, [requestConnect]);

  // "Try again" unmounts once the row is In progress: move focus to the
  // primary control first, so it never drops to the body (and a consent
  // dialog returns focus there).
  const onTryAgain = useCallback(() => {
    primaryRef.current?.focus();
    onActivate();
  }, [onActivate]);

  const onOpenSettings = useCallback(() => {
    setAwaitingSettings(true);
    void openContactsPrivacySettings().then((opened) => {
      // Settings never opened: a later, unrelated window focus must not
      // move focus onto the row.
      if (!opened) setAwaitingSettings(false);
    });
  }, [setAwaitingSettings]);

  const view = appleRowView(snapshot, {
    storedCount: options.storedCount,
    t,
    onOpenSettings,
    onTryAgain,
  });

  return { ...view, onActivate, primaryRef, consentDialog };
}
