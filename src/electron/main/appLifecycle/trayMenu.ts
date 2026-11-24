// SPDX-License-Identifier: EUPL-1.2
/**
 * The tray's menu (Story 70.6): Open PersonalFLOW, Agent Activity, Quit. The
 * main process has no react-i18next, so the labels come from this en/fr
 * catalog keyed on `app.getLocale()`, falling back to English (D7, precedent
 * `taskReminderMessages.ts`).
 */

export type TrayLocale = 'en' | 'fr';

export interface TrayLabels {
  /** Hover text of the tray icon. */
  tooltip: string;
  open: string;
  agentActivity: string;
  quit: string;
}

const CATALOG: Record<TrayLocale, TrayLabels> = {
  en: {
    tooltip: 'PersonalFLOW (AI agent access is on)',
    open: 'Open PersonalFLOW',
    agentActivity: 'Agent Activity',
    quit: 'Quit PersonalFLOW',
  },
  fr: {
    tooltip: 'PersonalFLOW (accès des agents IA activé)',
    open: 'Ouvrir PersonalFLOW',
    agentActivity: 'Activité des agents',
    quit: 'Quitter PersonalFLOW',
  },
};

export function resolveTrayLocale(
  locale: string | undefined | null
): TrayLocale {
  return locale?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export function trayLabels(locale: string | undefined | null): TrayLabels {
  return CATALOG[resolveTrayLocale(locale)];
}

/** What the three menu entries do. */
export interface TrayMenuActions {
  open: () => void;
  agentActivity: () => void;
  quit: () => void;
}

/** One menu entry, shaped like Electron's `MenuItemConstructorOptions`. */
export interface TrayMenuItem {
  label?: string;
  type?: 'separator';
  click?: () => void;
}

/** The menu template, in order: Open, Agent Activity, separator, Quit. */
export function buildTrayMenuTemplate(
  labels: TrayLabels,
  actions: TrayMenuActions
): TrayMenuItem[] {
  return [
    { label: labels.open, click: actions.open },
    { label: labels.agentActivity, click: actions.agentActivity },
    { type: 'separator' },
    { label: labels.quit, click: actions.quit },
  ];
}
