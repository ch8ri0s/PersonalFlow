/**
 * Connector Initialization
 * Registers all available connectors at application startup
 */

import { connectorRegistry } from '../services/kg/integrations/connectors/ConnectorRegistry';
import { GmailConnector } from '../services/kg/integrations/connectors/GmailConnector';
import { LinkedInConnector } from '../services/kg/integrations/connectors/LinkedInConnector';
import { AppleContactsConnector } from '../services/kg/integrations/connectors/AppleContactsConnector';
import { logger } from '../utils/logger';
import type { EntityService } from '../services/kg/EntityService.types';
import type { SettingsService } from '../services/kg/SettingsService';
import type { AppleContactsSyncService } from '../services/kg/integrations/AppleContactsSyncService';

/**
 * Initialize and register all connectors
 * @param entityService Entity service for data operations
 * @param settingsService Settings service for configuration
 * @param appleSyncService Apple Contacts sync service (optional, macOS only)
 */
export function initializeConnectors(
  entityService: EntityService,
  settingsService: SettingsService,
  appleSyncService?: AppleContactsSyncService
): void {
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
 * Get connector registry statistics
 */
export function getConnectorStats() {
  return connectorRegistry.getStats();
}
