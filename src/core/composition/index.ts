// SPDX-License-Identifier: EUPL-1.2
export { CoreServiceRegistry } from './CoreServiceRegistry';
export { McpAdapter } from './adapters/McpAdapter';
export { ElectronAdapter } from './adapters/ElectronAdapter';
export type { ElectronBootstrapOptions } from './adapters/ElectronAdapter';
export { toLegacyServices } from './legacyBridge';
export type {
  CoreBootstrapOptions,
  InfrastructureServices,
  KGCoreServices,
  WorkflowServices,
  ElectronWorkflowServices,
  UserSettingsServices,
  IntelligenceServices,
  IntegrationServices,
  CSVImportServices,
  SharedServices,
  ElectronServices,
  McpServices,
} from './types';
