/**
 * Connector Initialization
 * Registers all available connectors at application startup
 */

import { connectorRegistry } from '../services/kg/integrations/connectors/ConnectorRegistry';
import { GmailConnector } from '../services/kg/integrations/connectors/GmailConnector';
import { LinkedInConnector } from '../services/kg/integrations/connectors/LinkedInConnector';
import { logger } from '../utils/logger';
import type { EntityService } from '../services/kg/EntityService';
import type { SettingsService } from '../services/kg/SettingsService';

/**
 * Initialize and register all connectors
 * @param entityService Entity service for data operations
 * @param settingsService Settings service for configuration
 */
export function initializeConnectors(
  entityService: EntityService,
  settingsService: SettingsService
): void {
  logger.info('🔌 Initializing data connectors...');

  try {
    // Register Gmail connector
    const gmailConnector = new GmailConnector(entityService, settingsService);
    connectorRegistry.register(gmailConnector);
    logger.info(`  ✓ Registered: ${gmailConnector.metadata.displayName}`);

    // Register LinkedIn connector
    const linkedInConnector = new LinkedInConnector(entityService, settingsService);
    connectorRegistry.register(linkedInConnector);
    logger.info(`  ✓ Registered: ${linkedInConnector.metadata.displayName}`);

    // Log registry statistics
    const stats = connectorRegistry.getStats();
    logger.info(`📊 Connector registry initialized: ${stats.totalConnectors} connectors registered`);
    logger.info(`   By type: ${Object.entries(stats.bySourceType).map(([type, count]) => `${type}=${count}`).join(', ')}`);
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
