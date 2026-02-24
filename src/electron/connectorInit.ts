// SPDX-License-Identifier: EUPL-1.2
/**
 * Connector Initialization
 * Registers all available connectors at application startup,
 * including external connectors from the user's connectors directory.
 */

import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { connectorRegistry } from '../services/kg/integrations/connectors/ConnectorRegistry';
import { GmailConnector } from '../services/kg/integrations/connectors/GmailConnector';
import { LinkedInConnector } from '../services/kg/integrations/connectors/LinkedInConnector';
import { AppleContactsConnector } from '../services/kg/integrations/connectors/AppleContactsConnector';
import { logger } from '../utils/logger';
import type { EntityService } from '../services/kg/EntityService.types';
import type { SettingsService } from '../services/kg/SettingsService';
import type { AppleContactsSyncService } from '../services/kg/integrations/AppleContactsSyncService';
import type { IDataConnector } from '../services/kg/integrations/connectors/types';

/**
 * Initialize and register all connectors
 * @param entityService Entity service for data operations
 * @param settingsService Settings service for configuration
 * @param appleSyncService Apple Contacts sync service (optional, macOS only)
 */
export async function initializeConnectors(
  entityService: EntityService,
  settingsService: SettingsService,
  appleSyncService?: AppleContactsSyncService
): Promise<void> {
  logger.info('🔌 Initializing data connectors...');

  try {
    // Register Gmail connector
    const gmailConnector = new GmailConnector(entityService, settingsService);
    connectorRegistry.register(gmailConnector);
    logger.info(`  ✓ Registered: ${gmailConnector.metadata.displayName}`);

    // Register LinkedIn connector
    const linkedInConnector = new LinkedInConnector(
      entityService,
      settingsService
    );
    connectorRegistry.register(linkedInConnector);
    logger.info(`  ✓ Registered: ${linkedInConnector.metadata.displayName}`);

    // Register Apple Contacts connector (macOS only)
    if (process.platform === 'darwin' && appleSyncService) {
      const appleConnector = new AppleContactsConnector(appleSyncService);
      connectorRegistry.register(appleConnector);
      logger.info(
        `  ✓ Registered: ${appleConnector.metadata.displayName} (macOS)`
      );
    } else if (process.platform !== 'darwin') {
      logger.info(
        `  ⊘ Skipped: Apple Contacts (not available on ${process.platform})`
      );
    } else {
      logger.warn('  ⚠ Skipped: Apple Contacts (service not provided)');
    }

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
    logger.warn('Failed to read external connectors directory:', error as Error);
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
        logger.warn(
          `  ⚠ Skipped ${dir.name}: missing metadata.name property`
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
