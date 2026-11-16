// SPDX-License-Identifier: EUPL-1.2
/**
 * Reminder strings for the main process (M9). The main process has no
 * react-i18next, so the catalog mirrors the renderer's two locales (en, fr)
 * and falls back to English.
 */

export type ReminderLocale = 'en' | 'fr';

export interface ReminderMessage {
  title: string;
  body: string;
}

const PREVIEW_COUNT = 3;

const CATALOG: Record<
  ReminderLocale,
  {
    reminderTitle: string;
    overdueTitle: (n: number) => string;
    more: (n: number) => string;
  }
> = {
  en: {
    reminderTitle: 'Task reminder',
    overdueTitle: (n) => `${n} tasks overdue`,
    more: (n) => ` and ${n} more`,
  },
  fr: {
    reminderTitle: 'Rappel de tâche',
    overdueTitle: (n) => `${n} tâches en retard`,
    more: (n) => ` et ${n} de plus`,
  },
};

export function resolveReminderLocale(
  locale: string | undefined | null
): ReminderLocale {
  return locale?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export function reminderMessage(
  content: string,
  locale: ReminderLocale
): ReminderMessage {
  return { title: CATALOG[locale].reminderTitle, body: content };
}

export function overdueMessage(
  contents: string[],
  locale: ReminderLocale
): ReminderMessage {
  const catalog = CATALOG[locale];
  const preview = contents.slice(0, PREVIEW_COUNT).join(', ');
  const rest = contents.length - PREVIEW_COUNT;
  return {
    title: catalog.overdueTitle(contents.length),
    body: rest > 0 ? `${preview}${catalog.more(rest)}` : preview,
  };
}
