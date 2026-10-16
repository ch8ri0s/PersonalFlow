// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Lifecycle of the live Apple change-history watch (the helper's native
 * CNContactStoreDidChange observer), gated on `mac_contacts` consent.
 *
 * - Story 53.7 (AC4) / DW-208: start the watch only when consent allows it
 *   AND Contacts (TCC) permission is granted. Consent is read first, before
 *   any call that reaches the bridge. A refused or failed start stays
 *   retryable.
 * - DW-260: once consent no longer allows it, stop the watch. The stop keeps
 *   every `changed` listener (`stopWatching`, not `disable`), so a later
 *   start resumes the same wake-up ping.
 * - DW-262: a mid-session grant starts it without waiting for an engine run.
 *
 * Starts and stops run one at a time, in call order, so a stop and a start
 * never interleave across their awaits. Each operation reads consent when it
 * runs, not when it was requested, and a read that fails counts as refused.
 *
 * @module plugins/apple-contacts/sync/AppleChangeWatch
 */
import { logger } from '../../../utils/logger';
import { CONSENT_UNAVAILABLE_CODE } from '../../../services/kg/privacy/consentInterlock';
import type { ConsentDecision } from '../services/appleConsentGate';
import type {
  PluginEntityChange,
  PluginEntityChangeUnsubscribe,
} from '../../core/types';

/** The watch seams of the change-history bridge. Both are optional
 * structurally: a bridge without `enable` has no live watch at all. */
export interface AppleChangeWatchBridge {
  enable?: () => Promise<void>;
  stopWatching?: () => Promise<void>;
}

export interface AppleChangeWatchDeps {
  readonly bridge: AppleChangeWatchBridge;
  /** The `mac_contacts` consent gate, read at call time. */
  readonly checkMacContactsConsent: () => Promise<ConsentDecision>;
  /** Contacts (TCC) permission, read only after consent allows. */
  readonly getPermissionStatus: () => Promise<
    { success?: boolean; data?: { status?: string } } | null | undefined
  >;
}

export class AppleChangeWatch {
  /** True from a successful `enable()` until a successful stop: the native
   * observer may be alive. `enable()` is not idempotent, so a running watch
   * is never started twice. */
  private running = false;
  /** Tail of the one-at-a-time operation chain. */
  private tail: Promise<unknown> = Promise.resolve();
  /** Set on plugin unload: the bridge is being torn down. */
  private disposed = false;

  constructor(private readonly deps: AppleChangeWatchDeps) {}

  isRunning(): boolean {
    return this.running;
  }

  /** Plugin unload/rollback: no later or in-flight operation may touch the
   * bridge again (an `enable()` would respawn the helper `disable()` just
   * killed). */
  dispose(): void {
    this.disposed = true;
  }

  /** Start the watch if consent and permission allow it. Resolves `true` once
   * it is running; never rejects. A no-op while it already runs. */
  ensureStarted(): Promise<boolean> {
    return this.serialize(() => this.start());
  }

  /** DW-260: stop a running watch after a consent refusal (`code`). A no-op
   * when it is not running; never rejects. */
  stop(code: ConsentDecision): Promise<void> {
    return this.serialize(() => this.stopNow(code));
  }

  /** Read consent once, then start the watch (allow) or stop it (refused).
   * Resolves the decision; never rejects. */
  reconcile(): Promise<ConsentDecision> {
    return this.serialize(async () => {
      const decision = await this.readConsent();
      if (decision === 'allow') {
        await this.start(decision);
      } else {
        await this.stopNow(decision);
      }
      return decision;
    });
  }

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.tail.then(operation);
    this.tail = run.catch(() => undefined);
    return run;
  }

  /** Fail closed: a consent read that throws is an unreadable store. */
  private async readConsent(): Promise<ConsentDecision> {
    try {
      return await this.deps.checkMacContactsConsent();
    } catch {
      return CONSENT_UNAVAILABLE_CODE;
    }
  }

  /** One start attempt. `known` is a decision the caller just read. */
  private async start(known?: ConsentDecision): Promise<boolean> {
    if (this.running) return true;
    if (process.platform !== 'darwin') return false;
    const { bridge } = this.deps;
    if (!bridge.enable) return false; // mock/off-darwin bridge without the watch seam
    try {
      const decision = known ?? (await this.readConsent());
      if (decision !== 'allow') {
        logger.info(
          'Apple change-history watch not started: mac_contacts consent refused (poll-only)',
          { code: decision }
        );
        return false;
      }
      const permission = await this.deps.getPermissionStatus();
      if (!permission?.success || permission.data?.status !== 'authorized') {
        logger.info(
          'Apple change-history watch not started: Contacts permission not granted (poll-only)'
        );
        return false;
      }
      if (this.disposed) return false;
      await bridge.enable();
      this.running = true;
      logger.info('Apple change-history watch enabled');
      return true;
    } catch (error) {
      logger.info(
        'Apple change-history watch unavailable; continuing poll-only',
        { error: error instanceof Error ? error.message : String(error) }
      );
      return false;
    }
  }

  /** One stop attempt. A failed stop leaves the watch marked running, so the
   * next refusal tries again and no start doubles the observer. */
  private async stopNow(code: ConsentDecision): Promise<void> {
    if (!this.running || this.disposed) return;
    const { bridge } = this.deps;
    if (!bridge.stopWatching) {
      logger.warn(
        'Apple change-history watch cannot be stopped: bridge has no stopWatching seam'
      );
      return;
    }
    try {
      await bridge.stopWatching();
      this.running = false;
      logger.info(
        'Apple change-history watch stopped: mac_contacts consent no longer allows it',
        { code }
      );
    } catch (error) {
      logger.warn('Apple change-history watch stop failed; will retry', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

/** Wait after a Consent write before re-reading consent. The entity event
 * fires inside the consent transaction, before its audit row and commit; the
 * delay lets the read see the committed decision and coalesces a burst. */
export const CONSENT_CHANGE_SETTLE_MS = 250;

/** True for a change to the `mac_contacts` Consent entity. */
export function isMacContactsConsentChange(
  change: PluginEntityChange
): boolean {
  if (change.entityType !== 'Consent') return false;
  const integration =
    change.entity?.properties?.integration_type ??
    change.oldEntity?.properties?.integration_type;
  return integration === 'mac_contacts';
}

/**
 * DW-260/DW-262: call `onChange` shortly after every write to the
 * `mac_contacts` Consent entity. Plugins get no consent event of their own,
 * but `ConsentService` writes the decision through the host EntityService,
 * whose entity events reach plugins through `ctx.onEntityChange`.
 *
 * `onChange` is only a prompt to re-read consent: an event can also come
 * from a write that later rolls back. The returned function unsubscribes and
 * cancels a pending call.
 */
export function subscribeMacContactsConsentChanges(
  onEntityChange: (
    listener: (change: PluginEntityChange) => void
  ) => PluginEntityChangeUnsubscribe,
  onChange: () => void,
  settleMs: number = CONSENT_CHANGE_SETTLE_MS
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const unsubscribe = onEntityChange((change) => {
    if (!isMacContactsConsentChange(change)) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onChange();
    }, settleMs);
  });
  return () => {
    if (timer) clearTimeout(timer);
    timer = null;
    unsubscribe();
  };
}
