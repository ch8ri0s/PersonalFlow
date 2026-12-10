// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.9: the native notice raised when launch repair rewrote an
 * assistant's entry. One per repaired host; a click opens AI Agent Access.
 *
 * Main has no react-i18next, so the text comes from this en/fr catalog keyed
 * on `app.getLocale()`, falling back to English (as `firstCallNoticeMessages`
 * does). `codex-cli` reads "ChatGPT desktop and Codex": the two share the
 * entry. `Notification.isSupported()` false raises nothing. Never throws.
 */
import { app, Notification } from 'electron';
import type { HostTableHostId } from '../../mcp/assistantHostTable';
import { logger } from '../../../utils/logger';
import {
  FIRST_CALL_NOTICE_CATALOG,
  resolveNoticeLocale,
  type NoticeLocale,
} from '../agentNotice/firstCallNoticeMessages';
import type {
  NoticeNotification,
  NoticeNotificationClass,
} from '../agentNotice/firstCallNotice';

export interface AssistantRepairNoticeCatalog {
  title: string;
  /** The row hosts; any other id falls back to its first-call name. */
  hostNames: Partial<Record<HostTableHostId, string>>;
  body: (host: string) => string;
}

export const ASSISTANT_REPAIR_NOTICE_CATALOG: Record<
  NoticeLocale,
  AssistantRepairNoticeCatalog
> = {
  en: {
    title: 'PersonalFLOW',
    hostNames: {
      'claude-desktop': 'Claude Desktop',
      'codex-cli': 'ChatGPT desktop and Codex',
    },
    body: (host) =>
      `PersonalFLOW repaired its entry in ${host}. Restart ${host} to use it.`,
  },
  fr: {
    title: 'PersonalFLOW',
    hostNames: {
      'claude-desktop': 'Claude Desktop',
      'codex-cli': 'ChatGPT desktop et Codex',
    },
    body: (host) =>
      `PersonalFLOW a réparé son entrée dans ${host}. Redémarrez ${host} pour l'utiliser.`,
  },
};

/** The notice's title and body for one host, in the app's locale. */
export function assistantRepairNoticeText(
  locale: string | undefined | null,
  hostId: HostTableHostId
): { title: string; body: string } {
  const lang = resolveNoticeLocale(locale);
  const catalog = ASSISTANT_REPAIR_NOTICE_CATALOG[lang];
  const host =
    catalog.hostNames[hostId] ??
    FIRST_CALL_NOTICE_CATALOG[lang].hostNames[hostId];
  return { title: catalog.title, body: catalog.body(host) };
}

export interface AssistantRepairNoticeLinks {
  openAgentAccess(): void;
}

export interface AssistantRepairNotifierOptions {
  links: AssistantRepairNoticeLinks;
  /** Defaults to Electron's `Notification`. */
  notification?: NoticeNotificationClass;
  /** Defaults to Electron's `app.getLocale`. */
  getLocale?: () => string;
}

/** Raise the "restart the assistant" notice for one host. Never throws. */
export type AssistantRepairNotifier = (hostId: HostTableHostId) => void;

export function createAssistantRepairNotifier(
  options: AssistantRepairNotifierOptions
): AssistantRepairNotifier {
  // eslint-disable-next-line sonarjs/no-unused-collection -- a GC anchor: holding the reference keeps a click alive
  const live = new Set<NoticeNotification>();
  return (hostId) => {
    try {
      const NotificationClass = options.notification ?? Notification;
      if (
        typeof NotificationClass?.isSupported !== 'function' ||
        !NotificationClass.isSupported()
      ) {
        return;
      }
      const locale = (options.getLocale ?? (() => app.getLocale()))();
      const notice = new NotificationClass(
        assistantRepairNoticeText(locale, hostId)
      );
      const release = (): void => {
        live.delete(notice);
      };
      live.add(notice);
      notice.on('click', () => {
        release();
        try {
          options.links.openAgentAccess();
        } catch (error) {
          logger.error('Assistant repair notice: link failed', {
            error: error instanceof Error ? error.name : typeof error,
          });
        }
      });
      notice.on('close', release);
      notice.on('failed', release);
      try {
        notice.show();
      } catch (error) {
        release();
        throw error;
      }
    } catch (error) {
      logger.error('Assistant repair notice failed', {
        host_id: hostId,
        error: error instanceof Error ? error.name : typeof error,
      });
    }
  };
}
