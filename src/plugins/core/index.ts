// SPDX-License-Identifier: EUPL-1.2
export type {
  ConnectorResult,
  IConnectorPlugin,
  IPluginContext,
  PluginSettingsAccessor,
  PluginStatus,
} from './types';
export { PluginRegistry } from './PluginRegistry';
export {
  createPluginContext,
  type PluginContextDependencies,
} from './PluginContextFactory';
export type { ElectronConnectorContext } from './ElectronConnectorContext';
