// SPDX-License-Identifier: EUPL-1.2
export type {
  AuthState,
  ConnectorConfig,
  ConnectorMetadata,
  ContactData,
  ElectronAccess,
  HealthCheckResult,
  IDataConnector,
  InteractionData,
  HttpServerAccess,
  Plugin,
  IScanCapablePlugin,
  IEmailHeaderEmittingPlugin,
  EmailHeaderEnvelope,
  EmitHeadersOptions,
  OAuthAccess,
  PluginContext,
  PluginSettingsAccessor,
  PluginStatus,
  SecureConfigAccess,
  SecureStorage,
  SyncOptions,
  SyncResult,
  ValidationResult,
} from './types';
export {
  createActivationConsentGate,
  CONSENT_BACKFILL_SEAL_KEY,
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
  type ActivationConsentGate,
  type ActivationConsentGateDependencies,
  type ActivationConsentIntegrationType,
  type ActivationConsentRefusal,
  type ActivationConsentSealReader,
} from './activationConsent';
export { isEmailHeaderEmitter } from './emailHeaderEmitter';
export { PluginRegistry } from './PluginRegistry';
export {
  createPluginContext,
  type CorePluginContext,
  type PluginContextDependencies,
} from './PluginContextFactory';
