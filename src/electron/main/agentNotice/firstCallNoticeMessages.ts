// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.9 — the texts of the first-call notice. The main process has no
 * react-i18next, so they come from this en/fr catalog keyed on
 * `app.getLocale()`, falling back to English (precedent `trayMenu.ts`).
 *
 * Neither text names a contact or a tool: only the host.
 */
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';

export type NoticeLocale = 'en' | 'fr';

/** Which notice: an enabled host started calling, or a pending host asks. */
export type FirstCallNoticeKind = 'enabled' | 'pending';

export interface FirstCallNoticeCatalog {
  /** The notification title. */
  title: string;
  /** Display name of every host; `legacy-unnamed` has a descriptive phrase. */
  hostNames: Record<AssistantHostId, string>;
  /** The notification body, given the host's display name. */
  body: Record<FirstCallNoticeKind, (host: string) => string>;
}

export const FIRST_CALL_NOTICE_CATALOG: Record<
  NoticeLocale,
  FirstCallNoticeCatalog
> = {
  en: {
    title: 'PersonalFLOW',
    hostNames: {
      'claude-desktop': 'Claude Desktop',
      'claude-code': 'Claude Code',
      'codex-cli': 'Codex',
      'chatgpt-desktop': 'ChatGPT Desktop',
      cursor: 'Cursor',
      goose: 'Goose',
      hermes: 'Hermes',
      'lm-studio': 'LM Studio',
      anythingllm: 'AnythingLLM',
      'other-assistant': 'Other assistant',
      'legacy-unnamed': 'an assistant (before upgrade)',
    },
    body: {
      enabled: (host) => `${host} started using PersonalFLOW`,
      pending: (host) =>
        `${host} wants to use PersonalFLOW. Review it in AI Agent Access.`,
    },
  },
  fr: {
    title: 'PersonalFLOW',
    hostNames: {
      'claude-desktop': 'Claude Desktop',
      'claude-code': 'Claude Code',
      'codex-cli': 'Codex',
      'chatgpt-desktop': 'ChatGPT Desktop',
      cursor: 'Cursor',
      goose: 'Goose',
      hermes: 'Hermes',
      'lm-studio': 'LM Studio',
      anythingllm: 'AnythingLLM',
      'other-assistant': 'Autre assistant',
      'legacy-unnamed': 'un assistant (avant la mise à jour)',
    },
    body: {
      enabled: (host) => `${host} a commencé à utiliser PersonalFLOW`,
      pending: (host) =>
        `${host} souhaite utiliser PersonalFLOW. Vérifiez-le dans Paramètres › Accès agent IA.`,
    },
  },
};

export function resolveNoticeLocale(
  locale: string | undefined | null
): NoticeLocale {
  return locale?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

/** The sentence starts with the host name: capitalise a descriptive phrase. */
function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The notification's title and body for one host, in the app's locale. */
export function firstCallNoticeText(
  locale: string | undefined | null,
  kind: FirstCallNoticeKind,
  hostId: AssistantHostId
): { title: string; body: string } {
  const catalog = FIRST_CALL_NOTICE_CATALOG[resolveNoticeLocale(locale)];
  return {
    title: catalog.title,
    body: capitalise(catalog.body[kind](catalog.hostNames[hostId])),
  };
}
