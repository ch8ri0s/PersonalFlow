// SPDX-License-Identifier: EUPL-1.2
import { useTranslation as useI18nTranslation } from 'react-i18next';
import {
  changeLanguage,
  getCurrentLanguage,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from '../../i18n';

/**
 * Type for namespace-scoped translation function
 * Returns string since all translations resolve to strings
 */
type NamespacedTranslationFn = (
  key: string,
  params?: Record<string, unknown>
) => string;

/**
 * Flexible translation function type for dynamic keys
 * Used when constructing keys dynamically (e.g., `namespace.${key}`)
 */
type FlexibleTFunction = (
  key: string,
  options?: Record<string, unknown>
) => string;

/**
 * Custom hook for translations in PersonalFlow CRM
 * Wraps react-i18next's useTranslation with additional functionality
 */
export const useTranslation = () => {
  const { t: rawT, i18n } = useI18nTranslation();

  // Cast to flexible function to allow dynamic key construction
  // This is safe because i18next returns strings for all valid keys
  const t = rawT as unknown as FlexibleTFunction;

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
   * Get translations for specific namespaces
   * Returns string since all translation values are strings
   */
  const tCommon: NamespacedTranslationFn = (key, params) =>
    t(`common.${key}`, params);
  const tNavigation: NamespacedTranslationFn = (key, params) =>
    t(`navigation.${key}`, params);
  const tDashboard: NamespacedTranslationFn = (key, params) =>
    t(`dashboard.${key}`, params);
  const tContacts: NamespacedTranslationFn = (key, params) =>
    t(`contacts.${key}`, params);
  const tCompanies: NamespacedTranslationFn = (key, params) =>
    t(`companies.${key}`, params);
  const tSettings: NamespacedTranslationFn = (key, params) =>
    t(`settings.${key}`, params);
  const tForms: NamespacedTranslationFn = (key, params) =>
    t(`forms.${key}`, params);
  const tMessages: NamespacedTranslationFn = (key, params) =>
    t(`messages.${key}`, params);
  const tTooltips: NamespacedTranslationFn = (key, params) =>
    t(`tooltips.${key}`, params);
  const tTheme: NamespacedTranslationFn = (key, params) =>
    t(`theme.${key}`, params);
  const tNetwork: NamespacedTranslationFn = (key, params) =>
    t(`network.${key}`, params);
  const tSidebar: NamespacedTranslationFn = (key, params) =>
    t(`sidebar.${key}`, params);
  const tRelationships: NamespacedTranslationFn = (key, params) =>
    t(`relationships.${key}`, params);
  const tIntelligence: NamespacedTranslationFn = (key, params) =>
    t(`intelligence.${key}`, params);
  const tErrors: NamespacedTranslationFn = (key, params) =>
    t(`errors.${key}`, params);
  const tAccessibility: NamespacedTranslationFn = (key, params) =>
    t(`accessibility.${key}`, params);
  const tPlaceholders: NamespacedTranslationFn = (key, params) =>
    t(`placeholders.${key}`, params);
  const tDuplicates: NamespacedTranslationFn = (key, params) =>
    t(`duplicates.${key}`, params);
  const tBulkImport: NamespacedTranslationFn = (key, params) =>
    t(`bulkImport.${key}`, params);
  const tAnalytics: NamespacedTranslationFn = (key, params) =>
    t(`analytics.${key}`, params);
  const tToasts: NamespacedTranslationFn = (key, params) =>
    t(`toasts.${key}`, params);
  const tNotFound: NamespacedTranslationFn = (key, params) =>
    t(`notFound.${key}`, params);
  const tSuggestions: NamespacedTranslationFn = (key, params) =>
    t(`suggestions.${key}`, params);
  const tOffline: NamespacedTranslationFn = (key, params) =>
    t(`offline.${key}`, params);
  const tCompanyDuplicates: NamespacedTranslationFn = (key, params) =>
    t(`companyDuplicates.${key}`, params);
  const tViewMode: NamespacedTranslationFn = (key, params) =>
    t(`viewMode.${key}`, params);
  const tGraphMode: NamespacedTranslationFn = (key, params) =>
    t(`graphMode.${key}`, params);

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
    tAccessibility,
    tPlaceholders,
    tDuplicates,
    tBulkImport,
    tAnalytics,
    tToasts,
    tNotFound,
    tSuggestions,
    tOffline,
    tCompanyDuplicates,
    tViewMode,
    tGraphMode,
    setLanguage,
    currentLanguage,
    supportedLanguages,
    isReady: i18n.isInitialized,
  };
};

export default useTranslation;
