// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.9 (FR-15) — a host's first call raises a native, non-blocking
 * notice, so an assistant never reads the user's network unseen (the ledger
 * serves from the tray with the window closed).
 *
 * - **When.** The dispatcher tells the notifier about every call that
 *   reached the consent gate, with the grant state the gate decided on
 *   (`none` turned pending on first contact reads `pending`; `null` when the
 *   gate read no grant: agent access off or a gate failure). A call from an
 *   `enabled` or `pending` host fires the notice when that host has no
 *   gate-reaching call recorded in this app run, or its last one was
 *   {@link FIRST_CALL_QUIET_GAP_MS} or more ago. Only `enabled` / `pending`
 *   calls record the host's last-call time (refused calls never restart the
 *   gap), stamped after a due notice was shown without
 *   error; reconnects and parallel sessions share it. A host whose last
 *   notice was `pending` and that now calls `enabled` gets "started using"
 *   at once, even inside the gap. Calls stopped before the gate are never
 *   noted.
 * - **Text.** Enabled: "<host> started using PersonalFLOW"; pending: "<host>
 *   wants to use PersonalFLOW. Review it in AI Agent Access."
 *   (`firstCallNoticeMessages.ts`, en/fr on `app.getLocale()`).
 * - **Click.** Enabled → `BackgroundMode.openAgentActivity()` (the 70.6 tray
 *   path); pending → `BackgroundMode.openAgentAccess()`. Both show or create
 *   the window first, so they work with the window closed.
 * - **Never blocks, never throws.** `noteCall` is synchronous and catches
 *   and logs every failure; `Notification.isSupported()` false skips the
 *   notice silently. The OS applies Do Not Disturb itself.
 */
import { app, Notification } from 'electron';
import type { AgentHostState } from '../../../shared/agentSurface/agentHostGrant';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import { logger } from '../../../utils/logger';
import {
  firstCallNoticeText,
  type FirstCallNoticeKind,
} from './firstCallNoticeMessages';

/** A host quiet this long gets a new notice on its next call. */
export const FIRST_CALL_QUIET_GAP_MS = 30 * 60 * 1000;

/** The slice of an Electron `Notification` instance the notifier drives. */
export interface NoticeNotification {
  on(event: 'click' | 'close' | 'failed', listener: () => void): unknown;
  show(): void;
}

/** The slice of Electron's `Notification` class the notifier uses. */
export interface NoticeNotificationClass {
  new (options: { title: string; body: string }): NoticeNotification;
  isSupported(): boolean;
}

/** The deep links a notice opens (`BackgroundMode`). */
export interface FirstCallNoticeLinks {
  openAgentActivity(): void;
  openAgentAccess(): void;
}

export interface FirstCallNotifierOptions {
  links: FirstCallNoticeLinks;
  /** Defaults to Electron's `Notification`. */
  notification?: NoticeNotificationClass;
  /** Defaults to Electron's `app.getLocale`. */
  getLocale?: () => string;
  /** Milliseconds; defaults to a monotonic clock (`performance`). */
  now?: () => number;
}

export interface FirstCallNotifier {
  /**
   * Note a call that reached the gate, with the grant state the gate
   * decided on (`null`: no grant was read). Never throws.
   */
  noteCall(hostId: AssistantHostId, state: AgentHostState | null): void;
}

function noticeKind(state: AgentHostState | null): FirstCallNoticeKind | null {
  if (state === 'enabled') return 'enabled';
  if (state === 'pending') return 'pending';
  return null;
}

/** A monotonic millisecond clock: a wall-clock step back cannot mute notices. */
function monotonicNow(): number {
  return performance.timeOrigin + performance.now();
}

export function createFirstCallNotifier(
  options: FirstCallNotifierOptions
): FirstCallNotifier {
  const now = options.now ?? monotonicNow;
  /** Last notice-able (enabled / pending) call per host. */
  const lastCallAt = new Map<AssistantHostId, number>();
  /** Kind of the last notice shown per host (pending → enabled fires at once). */
  const lastNotified = new Map<AssistantHostId, FirstCallNoticeKind>();
  /**
   * Shown notices, held until clicked, closed or failed so a click is not
   * lost to GC.
   */
  // eslint-disable-next-line sonarjs/no-unused-collection -- a GC anchor: holding the reference is its only job
  const live = new Set<NoticeNotification>();

  function open(kind: FirstCallNoticeKind): void {
    try {
      if (kind === 'enabled') options.links.openAgentActivity();
      else options.links.openAgentAccess();
    } catch (error) {
      logger.error('First-call notice: link failed', {
        kind,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** Shows the notice; false when the platform does not support it. */
  function show(kind: FirstCallNoticeKind, hostId: AssistantHostId): boolean {
    const NotificationClass = options.notification ?? Notification;
    if (
      typeof NotificationClass?.isSupported !== 'function' ||
      !NotificationClass.isSupported()
    ) {
      return false;
    }
    const locale = (options.getLocale ?? (() => app.getLocale()))();
    const notice = new NotificationClass(
      firstCallNoticeText(locale, kind, hostId)
    );
    const release = (): void => {
      live.delete(notice);
    };
    live.add(notice);
    notice.on('click', () => {
      release();
      open(kind);
    });
    notice.on('close', release);
    notice.on('failed', release);
    try {
      notice.show();
    } catch (error) {
      release();
      throw error;
    }
    return true;
  }

  /** Due: first call, quiet gap elapsed, or a pending host now enabled. */
  function isDue(
    hostId: AssistantHostId,
    kind: FirstCallNoticeKind,
    at: number
  ) {
    const last = lastCallAt.get(hostId);
    if (last === undefined || at - last >= FIRST_CALL_QUIET_GAP_MS) return true;
    return kind === 'enabled' && lastNotified.get(hostId) === 'pending';
  }

  return {
    noteCall(hostId, state) {
      // Refused calls (access off, revoked, gate error) record nothing.
      const kind = noticeKind(state);
      if (!kind) return;
      try {
        const at = now();
        if (isDue(hostId, kind, at) && show(kind, hostId)) {
          lastNotified.set(hostId, kind);
        }
        // Stamped only once the notice (if due) was shown without error.
        lastCallAt.set(hostId, at);
      } catch (error) {
        logger.error('First-call notice failed', {
          host_id: hostId,
          kind,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    },
  };
}
