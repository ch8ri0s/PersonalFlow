// SPDX-License-Identifier: EUPL-1.2
/**
 * Connector Initialization
 * Registers all available connectors at application startup,
 * including external connectors from the user's connectors directory.
 */

import { app } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { connectorRegistry } from '../services/kg/integrations/connectors/ConnectorRegistry';
import { logger } from '../utils/logger';
import type { EntityService } from '../services/kg/EntityService.types';
import type { SettingsService } from '../services/kg/SettingsService';
import type {
  ConnectorMetadata,
  IDataConnector,
} from '../services/kg/integrations/connectors/types';
import { isHiddenSource } from '../shared/hiddenSources';

/**
 * AD-31 (Story 89.1): an external connector for a hidden source is not
 * registered — matched by name (`gmail`, `Outlook`, ...) and, because calendar
 * is hidden for every provider, by `sourceType: 'calendar'`.
 */
export function isHiddenConnector(
  metadata: Pick<ConnectorMetadata, 'name' | 'sourceType'>
): boolean {
  return (
    isHiddenSource(metadata.name) ||
    (String(metadata.sourceType).trim().toLowerCase() === 'calendar' &&
      isHiddenSource('calendar'))
  );
}

/**
 * Initialize and register all connectors
 * @param entityService Entity service for data operations
 * @param settingsService Settings service for configuration
 */
export async function initializeConnectors(
  _entityService: EntityService,
  _settingsService: SettingsService
): Promise<void> {
  logger.info('🔌 Initializing data connectors...');

  try {
    // Gmail connector is registered by GmailPlugin via PluginRegistry (Story 34.2).
    // LinkedIn connector is registered by LinkedInPlugin via PluginRegistry (Story 35.1).
    // Apple Contacts connector is registered by AppleContactsPlugin via PluginRegistry (Story 36.1).
    // connectorInit.ts handles external connectors only.

    // Load external connectors from user's connectors directory
    await loadExternalConnectors();

    // Log registry statistics
    const stats = connectorRegistry.getStats();
    logger.info(
      `📊 Connector registry initialized: ${stats.total} connectors registered`
    );
    logger.info(
      `   By type: ${Object.entries(stats.bySourceType)
        .map(([type, count]) => `${type}=${count}`)
        .join(', ')}`
    );
  } catch (error) {
    logger.error('Failed to initialize connectors:', error as Error);
    throw error;
  }
}

/**
 * Load external connectors from the user's connectors directory.
 *
 * External connectors are separately-distributed packages that implement
 * the IDataConnector interface. Each connector lives in its own subdirectory
 * under `<userData>/connectors/` and must export a default IDataConnector
 * instance or a factory function that returns one.
 *
 * Directory structure:
 *   ~/Library/Application Support/personalflow/connectors/
 *     my-connector/
 *       index.js          <- default export: IDataConnector or () => IDataConnector
 *       package.json      <- optional metadata
 */
async function loadExternalConnectors(): Promise<void> {
  const connectorsDir = path.join(app.getPath('userData'), 'connectors');

  // Create connectors directory if it doesn't exist (first run)
  if (!fs.existsSync(connectorsDir)) {
    fs.mkdirSync(connectorsDir, { recursive: true });
    logger.info(`  📁 Created external connectors directory: ${connectorsDir}`);
    return;
  }

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(connectorsDir, { withFileTypes: true });
  } catch (error) {
    logger.warn(
      'Failed to read external connectors directory:',
      error as Error
    );
    return;
  }

  const dirs = entries.filter((e) => e.isDirectory());
  if (dirs.length === 0) {
    logger.info('  📁 No external connectors found');
    return;
  }

  logger.info(`  📦 Loading ${dirs.length} external connector(s)...`);

  for (const dir of dirs) {
    const connectorPath = path.join(connectorsDir, dir.name);
    try {
      const entryPoint = path.join(connectorPath, 'index.js');
      if (!fs.existsSync(entryPoint)) {
        logger.warn(`  ⚠ Skipped ${dir.name}: no index.js found`);
        continue;
      }

      // Dynamic import of the external connector
      const mod = await import(entryPoint);
      const exported = mod.default || mod;

      // Support both direct IDataConnector instances and factory functions
      const connector: IDataConnector =
        typeof exported === 'function' ? exported() : exported;

      // Validate that the connector has the required metadata property
      if (!connector?.metadata?.name) {
        logger.warn(`  ⚠ Skipped ${dir.name}: missing metadata.name property`);
        continue;
      }

      if (isHiddenConnector(connector.metadata)) {
        logger.info(
          `  ⏭ Skipped ${dir.name}: hidden source (${connector.metadata.name})`
        );
        continue;
      }

      connectorRegistry.register(connector);
      logger.info(
        `  ✓ Loaded external connector: ${connector.metadata.displayName || connector.metadata.name}`
      );
    } catch (error) {
      logger.warn(
        `  ⚠ Failed to load external connector ${dir.name}:`,
        error as Error
      );
      // Continue loading other connectors
    }
  }
}

/**
 * Get the path to the external connectors directory.
 * Useful for UI to show users where to install connectors.
 */
export function getExternalConnectorsPath(): string {
  return path.join(app.getPath('userData'), 'connectors');
}

/**
 * Get connector registry statistics
 */
export function getConnectorStats() {
  return connectorRegistry.getStats();
}
