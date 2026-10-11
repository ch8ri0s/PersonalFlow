// SPDX-License-Identifier: EUPL-1.2
/**
 * Default settings for the privacy category.
 *
 * Extracted from `AppSettingsService.defaultPrivacySettings` so the service
 * stays under the 500-line `max-lines` limit. Consumed only by
 * `AppSettingsService.defaultSettingsConfig`.
 */

export const PRIVACY_DEFAULT_SETTINGS = [
  {
    key: 'privacy.analytics_enabled',
    value: false,
    category: 'privacy',
    description: 'Enable analytics tracking',
    is_user_configurable: true,
    is_sensitive: true,
  },
  {
    key: 'privacy.crash_reporting_enabled',
    // Off by default like every other outbound path (Story 6-10). No crash
    // reporter is wired up today; if one is added it must stay opt-in.
    value: false,
    category: 'privacy',
    description: 'Enable crash reporting',
    is_user_configurable: true,
    is_sensitive: true,
  },
  {
    key: 'privacy.debugTraces',
    value: false,
    category: 'privacy',
    description: 'Enable debug traces',
    is_user_configurable: true,
    is_sensitive: true,
  },
  {
    key: 'privacy.opikEnabled',
    value: false,
    category: 'privacy',
    description: 'Enable Opik tracing',
    is_user_configurable: true,
    is_sensitive: true,
  },
];
