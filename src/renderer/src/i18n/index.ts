import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { logger } from '../utils/logger';

// Import translation files
import enTranslations from './locales/en.json';
import frTranslations from './locales/fr.json';

// Available languages
export const SUPPORTED_LANGUAGES = {
  en: 'English',
  fr: 'Français'
} as const;

export type SupportedLanguage = keyof typeof SUPPORTED_LANGUAGES;

// i18n configuration
i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: {
        translation: enTranslations
      },
      fr: {
        translation: frTranslations
      }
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
      convertDetectedLanguage: (lng: string) => lng.split('-')[0]
    },
    
    // Fallback language
    fallbackLng: 'en',
    
    // Default namespace
    defaultNS: 'translation',
    
    // Debug mode (disable in production)
    debug: process.env.NODE_ENV === 'development',
    
    // Interpolation options
    interpolation: {
      escapeValue: false // React already escapes values
    },
    
    // React options
    react: {
      useSuspense: false // Disable suspense for SSR compatibility
    }
  });

// Function to change language and persist to settings
export const changeLanguage = async (language: SupportedLanguage) => {
  try {
    // Change i18n language
    await i18n.changeLanguage(language);
    
    // Persist to settings if window.api is available (Electron context)
    if (typeof window !== 'undefined' && window.api && 'saveSettings' in window.api) {
      // Only save primitive values to prevent SQLite binding errors
      const sanitizedSettings = { language };
      await (window.api as any).saveSettings(sanitizedSettings);
    }
    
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

// Function to initialize language from settings
export const initializeLanguageFromSettings = async () => {
  try {
    if (typeof window !== 'undefined' && window.api && 'getSettings' in window.api) {
      const settings = await (window.api as any).getSettings();
      if (settings?.language && Object.keys(SUPPORTED_LANGUAGES).includes(settings.language)) {
        await i18n.changeLanguage(settings.language);
      }
    }
  } catch (error) {
    logger.error('Error initializing language from settings:', { error });
  }
};

export default i18n; 