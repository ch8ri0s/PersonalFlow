// SPDX-License-Identifier: EUPL-1.2
/**
 * DataSourceConfig types and registry
 * Story 5.9 Task 6: Static configuration for pluggable data sources
 *
 * All backend types use snake_case per PersonalFlow conventions.
 */

/** Union of all registered data source identifiers */
export type DataSourceId = 'gmail' | 'csv' | 'mac_contacts';

/** Authentication method for a data source */
export type DataSourceAuthMethod =
  | 'oauth2'
  | 'api_key'
  | 'manual_import'
  | 'none';

/** Capabilities a data source may support */
export interface DataSourceCapabilities {
  supports_incremental_scan: boolean;
  supports_cancel: boolean;
  has_rate_limits: boolean;
  auth_method: DataSourceAuthMethod;
}

/** Static configuration describing a data source */
export interface DataSourceConfig {
  id: DataSourceId;
  display_name: string;
  icon: string;
  source_type: string;
  auth_method: DataSourceAuthMethod;
  capabilities: DataSourceCapabilities;
  source_context: string;
}

// ── Registry ────────────────────────────────────────────────────────────

const DATA_SOURCE_CONFIGS: Record<DataSourceId, DataSourceConfig> = {
  gmail: {
    id: 'gmail',
    display_name: 'Gmail',
    icon: 'gmail',
    source_type: 'email',
    auth_method: 'oauth2',
    capabilities: {
      supports_incremental_scan: true,
      supports_cancel: true,
      has_rate_limits: true,
      auth_method: 'oauth2',
    },
    source_context: 'gmail_scan',
  },
  csv: {
    id: 'csv',
    display_name: 'CSV Import',
    icon: 'file-spreadsheet',
    source_type: 'file',
    auth_method: 'none',
    capabilities: {
      supports_incremental_scan: false,
      supports_cancel: false,
      has_rate_limits: false,
      auth_method: 'none',
    },
    source_context: 'csv_import',
  },
  mac_contacts: {
    id: 'mac_contacts',
    display_name: 'Mac Contacts',
    icon: 'contact',
    source_type: 'native',
    auth_method: 'none',
    capabilities: {
      supports_incremental_scan: true,
      supports_cancel: true,
      has_rate_limits: false,
      auth_method: 'none',
    },
    source_context: 'mac_contacts_import',
  },
};

/** Get the static config for a registered data source */
export function getDataSourceConfig(sourceId: DataSourceId): DataSourceConfig {
  const configs: Record<string, DataSourceConfig> = DATA_SOURCE_CONFIGS;
  // eslint-disable-next-line security/detect-object-injection -- sourceId is a typed union literal
  return configs[sourceId];
}

/** Get all registered data source configs */
export function getAllDataSourceConfigs(): DataSourceConfig[] {
  return Object.values(DATA_SOURCE_CONFIGS);
}
