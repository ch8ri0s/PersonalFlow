// SPDX-License-Identifier: EUPL-1.2
import { useCallback, useMemo } from 'react';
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
  const setLanguage = useCallback(async (language: SupportedLanguage) => {
    await changeLanguage(language);
  }, []);

  /**
   * Get the current language
   */
  const currentLanguage = getCurrentLanguage();

  /**
   * Get all supported languages
   */
  const supportedLanguages = SUPPORTED_LANGUAGES;

  /**
   * Namespace-scoped translation functions.
   *
   * Memoized on `t`, which react-i18next only replaces when the language
   * changes. Callers put these in effect and callback deps (e.g.
   * ManualMergeDialog's group-creation effect): rebuilding them on every
   * render re-ran such effects on every state update, an endless loop of
   * `duplicate:create-manual-group` calls that kept the merge dialog
   * stuck on its spinner.
   */
  const scoped = useMemo(() => {
    const ns =
      (prefix: string): NamespacedTranslationFn =>
      (key, params) =>
        t(`${prefix}.${key}`, params);
    return {
      tCommon: ns('common'),
      tNavigation: ns('navigation'),
      tDashboard: ns('dashboard'),
      tContacts: ns('contacts'),
      tCompanies: ns('companies'),
      tSettings: ns('settings'),
      tForms: ns('forms'),
      tMessages: ns('messages'),
      tTooltips: ns('tooltips'),
      tTheme: ns('theme'),
      tNetwork: ns('network'),
      tSidebar: ns('sidebar'),
      tRelationships: ns('relationships'),
      tIntelligence: ns('intelligence'),
      tErrors: ns('errors'),
      tAccessibility: ns('accessibility'),
      tPlaceholders: ns('placeholders'),
      tDuplicates: ns('duplicates'),
      tBulkImport: ns('bulkImport'),
      tAnalytics: ns('analytics'),
      tToasts: ns('toasts'),
      tNotFound: ns('notFound'),
      tSuggestions: ns('suggestions'),
      tOffline: ns('offline'),
      tCompanyDuplicates: ns('companyDuplicates'),
      tViewMode: ns('viewMode'),
      tGraphMode: ns('graphMode'),
    };
  }, [t]);

  return {
    t,
    ...scoped,
    setLanguage,
    currentLanguage,
    supportedLanguages,
    isReady: i18n.isInitialized,
  };
};

export default useTranslation;
