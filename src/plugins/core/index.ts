// SPDX-License-Identifier: EUPL-1.2
export type {
  ElectronAccess,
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
} from './types';
export { isEmailHeaderEmitter } from './emailHeaderEmitter';
export { PluginRegistry } from './PluginRegistry';
export {
  createPluginContext,
  type CorePluginContext,
  type PluginContextDependencies,
} from './PluginContextFactory';
