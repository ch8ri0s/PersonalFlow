// SPDX-License-Identifier: EUPL-1.2
import type { i18n as I18nInstance } from 'i18next';

/** The base language code (`fr-CH` → `fr`), `en` when unknown. */
function baseLanguage(language: string | undefined): string {
  return language?.split('-')[0] || 'en';
}

/**
 * Keep `<html lang>` on the i18n language, app-wide and live (Story 93.1):
 * set it now, then on every `languageChanged`. `index.html` ships `en`.
 * Returns the unbind function.
 */
export function bindHtmlLang(instance: I18nInstance): () => void {
  // The resolved language is the one the UI renders (an unsupported `de`
  // falls back to `en`); the event's raw code is only a last resort.
  const apply = (language?: string) => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = baseLanguage(
      instance.resolvedLanguage ?? language ?? instance.language
    );
  };
  apply();
  instance.on('languageChanged', apply);
  return () => instance.off('languageChanged', apply);
}
