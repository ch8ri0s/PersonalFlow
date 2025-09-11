import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/services';
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
// import RelationshipIntelligenceService from '../../services/RelationshipIntelligenceService';

/**
 * Register relationship intelligence IPC handlers
 * 
 * Handles:
 * - Network analysis and visualization
 * - Relationship strength calculation
 * - Influential contact identification
 * - Interaction analytics
 * - Dashboard metrics
 */
export function registerRelationshipIntelligenceHandlers(
  ipcMain: IpcMain,
  services: Services
): void {
  const relationshipService = services.relationshipIntelligenceService;

  if (!relationshipService) {
    logger.warn('RelationshipIntelligenceService not available, skipping handler registration');
    return;
  }

  // =================== Network Analysis ===================

  /**
   * Get network graph data for visualization
   */
  ipcMain.handle('relationship:getNetworkGraph', async (_event, options?: {
    contactId?: string;
    depth?: number;
    includeCompanies?: boolean;
    minStrength?: number;
  }) => {
    try {
      logger.info('Getting network graph', options);
      const result = await relationshipService.getNetworkGraph(options);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get network graph'),
          IpcErrorCode.OPERATION_FAILED,
          'relationship:getNetworkGraph'
        );
      }
    } catch (error) {
      logger.error('Failed to get network graph', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'relationship:getNetworkGraph');
    }
  });

  /**
   * Calculate relationship strength between two contacts
   */
  ipcMain.handle('relationship:calculateStrength', async (_event, contactId1: string, contactId2: string) => {
    try {
      const result = await relationshipService.calculateRelationshipStrength(contactId1, contactId2);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to calculate relationship strength'),
          IpcErrorCode.OPERATION_FAILED,
          'relationship:calculateStrength'
        );
      }
    } catch (error) {
      logger.error('Failed to calculate relationship strength', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'relationship:calculateStrength');
    }
  });

  // =================== Influential Contacts ===================

  /**
   * Get most influential contacts in the network
   */
  ipcMain.handle('relationship:getInfluentialContacts', async (_event, options?: {
    limit?: number;
    metric?: 'betweenness' | 'closeness' | 'degree' | 'pagerank';
    includeMetrics?: boolean;
  }) => {
    try {
      logger.info('Getting influential contacts', options);
      const result = await relationshipService.getInfluentialContacts(options);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get influential contacts'),
          IpcErrorCode.OPERATION_FAILED,
          'relationship:getInfluentialContacts'
        );
      }
    } catch (error) {
      logger.error('Failed to get influential contacts', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'relationship:getInfluentialContacts');
    }
  });

  /**
   * Get bridge contacts (connecting different groups)
   */
  ipcMain.handle('relationship:getBridgeContacts', async (_event, options?: {
    limit?: number;
    minBridgeScore?: number;
  }) => {
    try {
      const result = await relationshipService.getBridgeContacts(options);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get bridge contacts'),
          IpcErrorCode.OPERATION_FAILED,
          'relationship:getBridgeContacts'
        );
      }
    } catch (error) {
      logger.error('Failed to get bridge contacts', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'relationship:getBridgeContacts');
    }
  });

  // =================== Interaction Analytics ===================

  /**
   * Get interaction timeline for a contact
   */
  ipcMain.handle('relationship:getInteractionTimeline', async (_event, contactId: string, options?: {
    startDate?: string;
    endDate?: string;
    interactionTypes?: string[];
  }) => {
    try {
      const result = await relationshipService.getInteractionTimeline(contactId, options);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get interaction timeline'),
          IpcErrorCode.OPERATION_FAILED,
          'relationship:getInteractionTimeline'
        );
      }
    } catch (error) {
      logger.error('Failed to get interaction timeline', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'relationship:getInteractionTimeline');
    }
  });

  /**
   * Get interaction frequency analysis
   */
  ipcMain.handle('relationship:getInteractionFrequency', async (_event, options?: {
    timeframe?: 'week' | 'month' | 'quarter' | 'year';
    groupBy?: 'contact' | 'company' | 'type';
  }) => {
    try {
      const result = await relationshipService.getInteractionFrequency(options);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get interaction frequency'),
          IpcErrorCode.OPERATION_FAILED,
          'relationship:getInteractionFrequency'
        );
      }
    } catch (error) {
      logger.error('Failed to get interaction frequency', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'relationship:getInteractionFrequency');
    }
  });

  // =================== Dashboard Metrics ===================

  /**
   * Get relationship dashboard metrics
   */
  ipcMain.handle('relationship:getDashboardMetrics', async (_event) => {
    try {
      logger.info('Getting relationship dashboard metrics');
      const result = await relationshipService.getDashboardMetrics();
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get dashboard metrics'),
          IpcErrorCode.OPERATION_FAILED,
          'relationship:getDashboardMetrics'
        );
      }
    } catch (error) {
      logger.error('Failed to get dashboard metrics', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'relationship:getDashboardMetrics');
    }
  });

  /**
   * Get network health metrics
   */
  ipcMain.handle('relationship:getNetworkHealth', async (_event) => {
    try {
      const result = await relationshipService.getNetworkHealthMetrics();
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get network health'),
          IpcErrorCode.OPERATION_FAILED,
          'relationship:getNetworkHealth'
        );
      }
    } catch (error) {
      logger.error('Failed to get network health', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'relationship:getNetworkHealth');
    }
  });

  // =================== Recommendations ===================

  /**
   * Get connection recommendations
   */
  ipcMain.handle('relationship:getConnectionRecommendations', async (_event, contactId: string, options?: {
    limit?: number;
    criteria?: 'mutual_connections' | 'similar_industry' | 'complementary_skills';
  }) => {
    try {
      const result = await relationshipService.getConnectionRecommendations(contactId, options);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get connection recommendations'),
          IpcErrorCode.OPERATION_FAILED,
          'relationship:getConnectionRecommendations'
        );
      }
    } catch (error) {
      logger.error('Failed to get connection recommendations', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'relationship:getConnectionRecommendations');
    }
  });

  /**
   * Get engagement suggestions
   */
  ipcMain.handle('relationship:getEngagementSuggestions', async (_event, options?: {
    limit?: number;
    urgency?: 'high' | 'medium' | 'low';
  }) => {
    try {
      const result = await relationshipService.getEngagementSuggestions(options);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get engagement suggestions'),
          IpcErrorCode.OPERATION_FAILED,
          'relationship:getEngagementSuggestions'
        );
      }
    } catch (error) {
      logger.error('Failed to get engagement suggestions', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'relationship:getEngagementSuggestions');
    }
  });

  // =================== Relationship Updates ===================

  /**
   * Update relationship metadata
   */
  ipcMain.handle('relationship:updateMetadata', async (_event, relationshipId: string, metadata: any) => {
    try {
      logger.info('Updating relationship metadata', { relationshipId });
      const result = await relationshipService.updateRelationshipMetadata(relationshipId, metadata);
      
      if (result.success) {
        return createSuccessResult(result.data, 'Relationship updated successfully');
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to update relationship'),
          IpcErrorCode.OPERATION_FAILED,
          'relationship:updateMetadata'
        );
      }
    } catch (error) {
      logger.error('Failed to update relationship', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'relationship:updateMetadata');
    }
  });

  /**
   * Record interaction
   */
  ipcMain.handle('relationship:recordInteraction', async (_event, data: {
    fromContactId: string;
    toContactId: string;
    interactionType: string;
    metadata?: any;
  }) => {
    try {
      logger.info('Recording interaction', data);
      const result = await relationshipService.recordInteraction(data);
      
      if (result.success) {
        return createSuccessResult(result.data, 'Interaction recorded successfully');
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to record interaction'),
          IpcErrorCode.OPERATION_FAILED,
          'relationship:recordInteraction'
        );
      }
    } catch (error) {
      logger.error('Failed to record interaction', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'relationship:recordInteraction');
    }
  });

  logger.info('Relationship Intelligence handlers registered successfully');
}

export default registerRelationshipIntelligenceHandlers;