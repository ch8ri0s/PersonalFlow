// SPDX-License-Identifier: EUPL-1.2
export type {
  ElectronAccess,
  HttpServerAccess,
  Plugin,
  IScanCapablePlugin,
  OAuthAccess,
  PluginContext,
  PluginSettingsAccessor,
  PluginStatus,
  SecureConfigAccess,
  SecureStorage,
} from './types';
export { PluginRegistry } from './PluginRegistry';
export {
  createPluginContext,
  type CorePluginContext,
  type PluginContextDependencies,
} from './PluginContextFactory';
