// SPDX-License-Identifier: EUPL-1.2
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { logger } from '../utils/logger';

// Import translation files
import enTranslations from './locales/en.json';
import frTranslations from './locales/fr.json';
import { settingsClient } from '../ipc/clients';
import { bindHtmlLang } from './htmlLang';

// Available languages
export const SUPPORTED_LANGUAGES = {
  en: 'English',
  fr: 'Français',
} as const;

export type SupportedLanguage = keyof typeof SUPPORTED_LANGUAGES;

// i18n configuration
i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: {
        translation: enTranslations,
      },
      fr: {
        translation: frTranslations,
      },
    },

    // Language detection configuration
    detection: {
      // Order of language detection methods
      order: ['localStorage', 'navigator', 'htmlTag'],

      // Keys to look for in localStorage
      lookupLocalStorage: 'personalflow-language',

      // Cache user language
      caches: ['localStorage'],

      // Don't convert language codes (keep 'en' instead of 'en-US')
      convertDetectedLanguage: (lng: string) => lng.split('-')[0],
    },

    // Fallback language
    fallbackLng: 'en',

    // Default namespace
    defaultNS: 'translation',

    // Debug mode - disabled to prevent console.log spam
    // We use saveMissing + missingKeyHandler instead for controlled logging
    debug: false,

    // Track missing keys and log them via our logger factory
    saveMissing: process.env.NODE_ENV === 'development',
    missingKeyHandler: (lngs, ns, key, fallbackValue) => {
      logger.warn('[i18n] Missing translation key', {
        languages: lngs,
        namespace: ns,
        key,
        fallbackValue,
      });
    },

    // Interpolation options
    interpolation: {
      escapeValue: false, // React already escapes values
    },

    // React options
    react: {
      useSuspense: false, // Disable suspense for SSR compatibility
    },
  });

// `<html lang>` follows the i18n language, live (Story 93.1)
bindHtmlLang(i18n);

// Function to change language and persist to settings
export const changeLanguage = async (language: SupportedLanguage) => {
  try {
    logger.info('[i18n] Changing language to:', { language });

    // Change i18n language
    await i18n.changeLanguage(language);

    // Also update localStorage for persistence
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem('personalflow-language', language);
    }

    logger.info('[i18n] Language changed successfully to:', { language });
    return true;
  } catch (error) {
    logger.error('Error changing language:', { error });
    return false;
  }
};

// Function to get current language
export const getCurrentLanguage = (): SupportedLanguage => {
  const currentLang = i18n.language?.split('-')[0] as SupportedLanguage;
  return Object.keys(SUPPORTED_LANGUAGES).includes(currentLang)
    ? currentLang
    : 'en';
};

/**
 * Switch only when the language actually differs. `changeLanguage` emits
 * `languageChanged` even for the current language, and react-i18next hands
 * every subscriber a new `t` on that event — re-rendering every subscriber and
 * re-running any effect keyed on `t`. (useSettings' load used to be one, and
 * swapped the settings page for its spinner; it now reads `t` through a ref.)
 */
async function applyLanguage(language: string): Promise<void> {
  if (i18n.language === language) return;
  await i18n.changeLanguage(language);
}

// Function to initialize language from settings

export const initializeLanguageFromSettings = async () => {
  try {
    if (typeof window === 'undefined' || !window.kg) {
      return;
    }

    // Apply localStorage value immediately (no IPC needed)
    if (window.localStorage) {
      const localStorageLang = window.localStorage.getItem(
        'personalflow-language'
      );
      if (
        localStorageLang &&
        Object.keys(SUPPORTED_LANGUAGES).includes(localStorageLang)
      ) {
        logger.info('[i18n] Initializing language from localStorage:', {
          language: localStorageLang,
        });
        await applyLanguage(localStorageLang);
      }
    }

    // Then try to load from database settings (may not be ready yet)
    try {
      const result = await settingsClient.getAll();
      if (result?.success && result.data?.['app.language']) {
        const language = result.data['app.language'] as string;
        if (Object.keys(SUPPORTED_LANGUAGES).includes(language)) {
          logger.info('[i18n] Initializing language from database settings:', {
            language,
          });
          await applyLanguage(language);
          // Sync to localStorage
          if (window.localStorage) {
            window.localStorage.setItem('personalflow-language', language);
          }
        }
      }
    } catch {
      // Services not ready yet — localStorage value (if any) is already applied
      logger.debug(
        '[i18n] Database settings not available yet, using localStorage fallback'
      );
    }
  } catch (error) {
    logger.error('Error initializing language from settings:', { error });
  }
};

export default i18n;
