// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings Service — facade re-export shim.
 *
 * The implementation lives in `./settings/SettingsServiceFacade`
 * (Phase 2.6a split). This file is kept so existing imports of
 * `SettingsService` from `services/kg/SettingsService` continue to
 * resolve to the same class. New code should prefer importing the
 * sub-services directly.
 */
export { SettingsServiceFacade as SettingsService } from './settings/SettingsServiceFacade';
export type {
  DatabaseInfo,
  EncryptionStatus,
} from './settings/SettingsServiceFacade';
export type {
  SettingOptions,
  SettingEntity,
} from './settings/appSettings/AppSettingsService.types';
export type {
  PreferenceOptions,
  PreferenceEntity,
} from './settings/preferences/UserPreferencesService.types';
export type {
  ConsentOptions,
  ConsentEntity,
} from './settings/gdpr/GdprConsentService.types';
