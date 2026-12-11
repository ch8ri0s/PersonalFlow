// SPDX-License-Identifier: EUPL-1.2
/**
 * The Apple Contacts sync runner (Story 93.4): one module-level store that
 * owns the in-flight import, so the sync outlives step 1 (Continue during a
 * sync navigates; the result still lands here) and a row shows the same
 * state after Back and return in this renderer session. A relaunch starts a
 * fresh renderer, so every row is idle again (UX-DR35).
 *
 * `startAppleSync()` runs after the consent gate allowed it
 * (`useAppleContactsRow`). The TCC permission decides every failure state,
 * never the contact list: `notDetermined` asks (the system prompt) and
 * re-reads; `denied` (or a dismissed prompt) is refused; `restricted` is
 * restricted; the import runs only when `authorized`. The Done count is the
 * import's `created`, so a re-run reports only new contacts.
 *
 * No backend English is stored: a failure keeps its kind and, for a consent
 * refusal, its code; the row translates both.
 */
import { useSyncExternalStore } from 'react';
import { appleSyncClient } from '../../../ipc/clients';
import { isConsentRefusalCode } from '../../../utils/consentRefusalMessage';
import { logger } from '../../../utils/logger';
import { readStoredContactCount } from './useStoredContactCount';

/** `checking` covers the permission read and the system prompt. */
export type AppleSyncPhase =
  'idle' | 'checking' | 'syncing' | 'done' | 'failed';

export type AppleSyncFailureKind =
  'refused' | 'restricted' | 'consent' | 'failed';

export interface AppleSyncFailure {
  kind: AppleSyncFailureKind;
  /** The consent refusal code (`kind: 'consent'` only). */
  code?: string;
}

export interface AppleSyncSnapshot {
  phase: AppleSyncPhase;
  /** Stored contact count read when the import started; null when the read failed. */
  baseline: number | null;
  /** Contacts the last successful import created (`done` only). */
  added: number | null;
  failure: AppleSyncFailure | null;
  /** Bumped once per outcome (done or failed), so each is announced once. */
  outcomeId: number;
  /** Bumped when the system permission prompt returns, so the row takes focus back. */
  promptReturnId: number;
}

const INITIAL: AppleSyncSnapshot = {
  phase: 'idle',
  baseline: null,
  added: null,
  failure: null,
  outcomeId: 0,
  promptReturnId: 0,
};

// Replaced (never mutated) on every write, so `useSyncExternalStore` sees a
// stable reference between writes.
let snapshot: AppleSyncSnapshot = INITIAL;
let inFlight: Promise<void> | null = null;
/** Bumped by `resetAppleSync`: a run from an older generation writes nothing. */
let generation = 0;
const listeners = new Set<() => void>();

/** `gen` is the writing run's generation; a stale run writes nothing. */
function update(gen: number, patch: Partial<AppleSyncSnapshot>): void {
  if (gen !== generation) return;
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((listener) => listener());
}

function finish(
  gen: number,
  outcome: Pick<AppleSyncSnapshot, 'phase' | 'added' | 'failure'>
): void {
  update(gen, { ...outcome, outcomeId: snapshot.outcomeId + 1 });
}

function fail(gen: number, kind: AppleSyncFailureKind, code?: string): void {
  finish(gen, {
    phase: 'failed',
    added: null,
    failure: code ? { kind, code } : { kind },
  });
}

export function getAppleSyncSnapshot(): AppleSyncSnapshot {
  return snapshot;
}

/** True while a permission check or an import is running. */
export function isAppleSyncBusy(): boolean {
  return snapshot.phase === 'checking' || snapshot.phase === 'syncing';
}

interface MacResult {
  success: boolean;
  code?: string;
  error?: string;
}

/** A consent refusal on any `macContacts:*` result fails with its code. */
function failOnConsentRefusal(gen: number, result: MacResult): boolean {
  if (result.success || !isConsentRefusalCode(result.code)) return false;
  fail(gen, 'consent', result.code);
  return true;
}

type PermissionOutcome = 'authorized' | 'refused' | 'restricted' | 'stopped';

async function readPermission(
  gen: number
): Promise<'notDetermined' | 'restricted' | 'denied' | 'authorized' | null> {
  const result = await appleSyncClient.getPermissionStatus();
  if (failOnConsentRefusal(gen, result)) return null;
  if (!result.success || !result.data) {
    logger.warn('Apple sync: permission read failed', { code: result.code });
    fail(gen, 'failed');
    return null;
  }
  return result.data.status;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The system prompt (`notDetermined`). False when a failure outcome was
 * recorded: a consent refusal keeps its code; any other failure or throw is
 * the generic failure (re-reading would misreport it as refused).
 */
async function askPermission(gen: number): Promise<boolean> {
  try {
    const asked = await appleSyncClient.requestPermission();
    if (failOnConsentRefusal(gen, asked)) return false;
    if (!asked.success) {
      logger.warn('Apple sync: permission request failed', {
        code: asked.code,
      });
      fail(gen, 'failed');
      return false;
    }
    return true;
  } catch (error) {
    logger.warn('Apple sync: permission request failed', {
      error: describeError(error),
    });
    fail(gen, 'failed');
    return false;
  } finally {
    update(gen, { promptReturnId: snapshot.promptReturnId + 1 });
  }
}

/**
 * Already `authorized`: asks anyway (no prompt appears) so the backend saves
 * its connection flag. Best-effort: only a consent refusal stops the sync.
 */
async function confirmPermission(gen: number): Promise<boolean> {
  try {
    const asked = await appleSyncClient.requestPermission();
    if (failOnConsentRefusal(gen, asked)) return false;
    if (!asked.success) {
      logger.warn('Apple sync: connection flag not saved', {
        code: asked.code,
      });
    }
  } catch (error) {
    logger.warn('Apple sync: connection flag not saved', {
      error: describeError(error),
    });
  }
  return true;
}

/**
 * Decides the permission. `notDetermined` shows the system prompt; an
 * already `authorized` status asks too (no prompt appears) so the backend
 * saves its connection flag and starts the live sync, as Settings' Grant
 * Access does. Either way the status is re-read. `stopped` means a failure
 * outcome was already recorded.
 */
async function resolvePermission(gen: number): Promise<PermissionOutcome> {
  let permission = await readPermission(gen);
  if (permission === null) return 'stopped';
  if (permission === 'notDetermined') {
    if (!(await askPermission(gen))) return 'stopped';
    permission = await readPermission(gen);
    if (permission === null) return 'stopped';
  } else if (permission === 'authorized') {
    if (!(await confirmPermission(gen))) return 'stopped';
    permission = await readPermission(gen);
    if (permission === null) return 'stopped';
  }
  if (permission === 'authorized') return 'authorized';
  if (permission === 'restricted') return 'restricted';
  // `denied`, or a prompt dismissed without an answer.
  return 'refused';
}

async function runImport(gen: number): Promise<void> {
  const baseline = await readStoredContactCount();
  update(gen, { phase: 'syncing', baseline });
  const result = await appleSyncClient.import({
    direction: 'from_apple',
    auto_deduplicate: true,
  });
  if (failOnConsentRefusal(gen, result)) return;
  if (result.success && typeof result.data?.created === 'number') {
    finish(gen, { phase: 'done', added: result.data.created, failure: null });
    return;
  }
  if (!result.success && /not authorized/i.test(result.error ?? '')) {
    fail(gen, 'refused');
    return;
  }
  logger.warn('Apple sync: import failed', { code: result.code });
  fail(gen, 'failed');
}

async function run(gen: number): Promise<void> {
  update(gen, {
    phase: 'checking',
    baseline: null,
    added: null,
    failure: null,
  });
  try {
    const permission = await resolvePermission(gen);
    if (permission === 'stopped') return;
    if (permission === 'authorized') {
      await runImport(gen);
      return;
    }
    fail(gen, permission);
  } catch (error) {
    logger.warn('Apple sync: failed', { error: describeError(error) });
    fail(gen, 'failed');
  }
}

/**
 * Starts a sync (permission, then import). A start while one is running is
 * ignored and returns the running one.
 */
export function startAppleSync(): Promise<void> {
  if (inFlight) return inFlight;
  const running: Promise<void> = run(generation).finally(() => {
    // A reset (and a newer run) may own the slot by now.
    if (inFlight === running) inFlight = null;
  });
  inFlight = running;
  return running;
}

/** Back to idle (tests; a relaunch gets this for free). A running sync writes nothing more. */
export function resetAppleSync(): void {
  generation += 1;
  inFlight = null;
  snapshot = INITIAL;
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The runner's snapshot; re-renders on each write. */
export function useAppleSync(): AppleSyncSnapshot {
  return useSyncExternalStore(
    subscribe,
    getAppleSyncSnapshot,
    getAppleSyncSnapshot
  );
}
