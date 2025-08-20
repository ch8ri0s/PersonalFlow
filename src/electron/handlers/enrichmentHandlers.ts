/**
 * Enrichment History Handlers
 * 
 * IPC handlers for managing contact enrichment history
 */

import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';

/**
 * Enrichment service wrapper for HandlerFactory
 */
class EnrichmentServiceWrapper {
  constructor() {
    logger.info('EnrichmentServiceWrapper constructed');
  }

  async getEnrichmentHistory(contactId: string, minConfidence?: number) {
    const services = getServices();
    if (!services.contactEnhancementService) {
      logger.error('Contact enhancement service is null');
      return {
        success: false,
        message: 'Contact enhancement service not available'
      };
    }
    
    // Call the method with appropriate parameters based on whether minConfidence is provided
    if (minConfidence !== undefined) {
      return await (services.contactEnhancementService as any).getEnhancementHistory(contactId, minConfidence);
    } else {
      return await (services.contactEnhancementService as any).getEnhancementHistory(contactId);
    }
  }

  async getEnrichmentStats(contactId?: string) {
    const services = getServices();
    if (!services.db) {
      logger.error('Database service is null');
      return {
        success: false,
        message: 'Database service not available'
      };
    }

    try {
      let query = `
        SELECT 
          enrichment_type,
          source,
          enrichment_agent,
          COUNT(*) as count,
          AVG(confidence_score) as avg_confidence,
          MAX(confidence_score) as max_confidence,
          MIN(confidence_score) as min_confidence
        FROM contact_enrichment_log
      `;
      const params: any[] = [];

      if (contactId) {
        query += ' WHERE contact_id = ?';
        params.push(contactId);
      }

      query += ' GROUP BY enrichment_type, source, enrichment_agent';

      const stats = await services.db.dbAll(query, params);
      
      return {
        success: true,
        data: stats
      };
    } catch (error) {
      logger.error('Failed to get enrichment stats:', { error });
      return {
        success: false,
        message: 'Failed to retrieve enrichment statistics'
      };
    }
  }

  async getRecentEnrichments(limit: number = 50) {
    const services = getServices();
    if (!services.db) {
      logger.error('Database service is null');
      return {
        success: false,
        message: 'Database service not available'
      };
    }

    try {
      const query = `
        SELECT 
          e.*,
          c.first_name,
          c.last_name
        FROM contact_enrichment_log e
        INNER JOIN contacts c ON e.contact_id = c.id
        ORDER BY e.created_at DESC
        LIMIT ?
      `;

      const enrichments = await services.db.dbAll(query, [limit]);
      
      return {
        success: true,
        data: enrichments
      };
    } catch (error) {
      logger.error('Failed to get recent enrichments:', { error });
      return {
        success: false,
        message: 'Failed to retrieve recent enrichments'
      };
    }
  }
}

/**
 * Register all enrichment IPC handlers
 */
export function registerEnrichmentHandlers(ipcMain: IpcMain): string[] {
  logger.info('Starting registration of enrichment IPC handlers');
  const registeredEvents: string[] = [];

  try {
    const services = getServices();
    if (!services.contactEnhancementService || !services.db) {
      logger.warn('Required services not initialized, skipping enrichment handler registration');
      return [];
    }
    
    const wrapper = new EnrichmentServiceWrapper();

    // Get enrichment history for a contact
    const getHistoryEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'enrichment:get-history',
      (contactId: string, minConfidence?: number) => wrapper.getEnrichmentHistory(contactId, minConfidence),
      {
        context: 'Enrichment Handler',
        operation: 'Get Enrichment History',
        requiredParams: ['contactId'],
        validateParams: (args) => {
          const [contactId, minConfidence] = args;
          if (typeof contactId !== 'string' || contactId.trim().length === 0) {
            return false;
          }
          if (minConfidence !== undefined && (typeof minConfidence !== 'number' || minConfidence < 0 || minConfidence > 1)) {
            return false;
          }
          return true;
        }
      }
    );
    registeredEvents.push(getHistoryEvent);

    // Get enrichment statistics
    const getStatsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'enrichment:get-stats',
      (contactId?: string) => wrapper.getEnrichmentStats(contactId),
      {
        context: 'Enrichment Handler',
        operation: 'Get Enrichment Statistics'
      }
    );
    registeredEvents.push(getStatsEvent);

    // Get recent enrichments
    const getRecentEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'enrichment:get-recent',
      (limit?: number) => wrapper.getRecentEnrichments(limit),
      {
        context: 'Enrichment Handler',
        operation: 'Get Recent Enrichments'
      }
    );
    registeredEvents.push(getRecentEvent);

    logger.info('Enrichment handlers registered successfully:', {
      events: registeredEvents
    });

    return registeredEvents;
  } catch (error) {
    logger.warn('Enrichment handlers registration failed:', {
      error: error instanceof Error ? error.message : String(error)
    });
    return [];
  }
}