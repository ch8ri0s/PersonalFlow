// SPDX-License-Identifier: EUPL-1.2
/**
 * Default settings for the UI category.
 *
 * Extracted from `AppSettingsService.defaultUiSettings` so the service stays
 * under the 500-line `max-lines` limit. Consumed only by
 * `AppSettingsService.defaultSettingsConfig`.
 */

export const UI_DEFAULT_SETTINGS = [
  {
    key: 'app.theme',
    value: 'light',
    category: 'ui',
    description: 'Application theme (light/dark)',
    is_user_configurable: true,
  },
  {
    key: 'app.language',
    value: 'en',
    category: 'ui',
    description: 'Application language',
    is_user_configurable: true,
  },
  {
    key: 'app.contactsPerPage',
    value: 20,
    category: 'ui',
    description: 'Number of contacts per page',
    is_user_configurable: true,
  },
  {
    key: 'app.companiesPerPage',
    value: 20,
    category: 'ui',
    description: 'Number of companies per page',
    is_user_configurable: true,
  },
  {
    key: 'app.displayDensity',
    value: 'comfortable',
    category: 'ui',
    description: 'Display density (comfortable/compact)',
    is_user_configurable: true,
  },
  {
    key: 'app.showColumnStats',
    value: true,
    category: 'ui',
    description: 'Show column statistics in tables',
    is_user_configurable: true,
  },
];
