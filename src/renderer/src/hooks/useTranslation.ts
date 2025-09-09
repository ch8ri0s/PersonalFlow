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
  const tCommon = (key: string) => t(`common.${key}`);
  const tNavigation = (key: string) => t(`navigation.${key}`);
  const tDashboard = (key: string) => t(`dashboard.${key}`);
  const tContacts = (key: string) => t(`contacts.${key}`);
  const tCompanies = (key: string) => t(`companies.${key}`);
  const tSettings = (key: string) => t(`settings.${key}`);
  const tForms = (key: string) => t(`forms.${key}`);
  const tMessages = (key: string) => t(`messages.${key}`);
  const tTooltips = (key: string) => t(`tooltips.${key}`);
  const tTheme = (key: string) => t(`theme.${key}`);
  const tNetwork = (key: string) => t(`network.${key}`);
  const tSidebar = (key: string) => t(`sidebar.${key}`);
  const tRelationships = (key: string) => t(`relationships.${key}`);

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
    setLanguage,
    currentLanguage,
    supportedLanguages,
    isReady: i18n.isInitialized,
  };
};

export default useTranslation;
