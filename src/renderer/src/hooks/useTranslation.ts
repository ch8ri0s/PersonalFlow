import { useTranslation as useI18nTranslation } from 'react-i18next';
import {
  changeLanguage,
  getCurrentLanguage,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from '../i18n';

/**
 * Custom hook for translations in PersonalFlow CRM
 * Wraps react-i18next's useTranslation with additional functionality
 */
export const useTranslation = () => {
  const { t, i18n } = useI18nTranslation();

  /**
   * Change the application language
   * @param language - The language code to switch to
   */
  const setLanguage = async (language: SupportedLanguage) => {
    await changeLanguage(language);
  };

  /**
   * Get the current language
   */
  const currentLanguage = getCurrentLanguage();

  /**
   * Get all supported languages
   */
  const supportedLanguages = SUPPORTED_LANGUAGES;

  /**
   * Check if the current language is RTL (Right-to-Left)
   * Currently, both English and French are LTR, but this can be extended
   */
  const isRTL = false; // Neither English nor French are RTL

  /**
   * Get translations for specific namespaces
   */
  const tCommon = (key: string, params?: Record<string, any>) => t(`common.${key}`, params);
  const tNavigation = (key: string, params?: Record<string, any>) => t(`navigation.${key}`, params);
  const tDashboard = (key: string, params?: Record<string, any>) => t(`dashboard.${key}`, params);
  const tContacts = (key: string, params?: Record<string, any>) => t(`contacts.${key}`, params);
  const tCompanies = (key: string, params?: Record<string, any>) => t(`companies.${key}`, params);
  const tSettings = (key: string, params?: Record<string, any>) => t(`settings.${key}`, params);
  const tForms = (key: string, params?: Record<string, any>) => t(`forms.${key}`, params);
  const tMessages = (key: string, params?: Record<string, any>) => t(`messages.${key}`, params);
  const tTooltips = (key: string, params?: Record<string, any>) => t(`tooltips.${key}`, params);
  const tTheme = (key: string, params?: Record<string, any>) => t(`theme.${key}`, params);
  const tNetwork = (key: string, params?: Record<string, any>) => t(`network.${key}`, params);
  const tSidebar = (key: string, params?: Record<string, any>) => t(`sidebar.${key}`, params);
  const tRelationships = (key: string, params?: Record<string, any>) => t(`relationships.${key}`, params);
  const tIntelligence = (key: string, params?: Record<string, any>) => t(`intelligence.${key}`, params);
  const tErrors = (key: string, params?: Record<string, any>) => t(`errors.${key}`, params);

  return {
    t,
    tCommon,
    tNavigation,
    tDashboard,
    tContacts,
    tCompanies,
    tSettings,
    tForms,
    tMessages,
    tTooltips,
    tTheme,
    tNetwork,
    tSidebar,
    tRelationships,
    tIntelligence,
    tErrors,
    setLanguage,
    currentLanguage,
    supportedLanguages,
    isReady: i18n.isInitialized,
  };
};

export default useTranslation;
