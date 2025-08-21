import { IpcMain } from 'electron';
import { Services } from '../../types/services';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import {
  createSuccessResult,
  createErrorResult,
  withServiceCall,
  IpcErrorCode,
} from '../../utils/ipcErrorHandler';

/**
 * Relationship Intelligence service wrapper for HandlerFactory
 */
class RelationshipServiceWrapper {
  constructor(private relationshipService: any) {}

  async analyzeContact(contactId: string): Promise<ServiceResult<any>> {
    return withServiceCall(
      'RelationshipIntelligenceService',
      this.relationshipService,
      async () => {
        if (!contactId || typeof contactId !== 'string' || contactId.trim() === '') {
          return createErrorResult(
            'Contact ID is required',
            IpcErrorCode.VALIDATION_ERROR,
            'Relationship Analysis'
          );
        }

        const result = await this.relationshipService.analyzeContact(contactId);
        
        // If service returns ServiceResult, use it directly
        if (result && typeof result === 'object' && 'success' in result) {
          return result;
        }
        
        // Otherwise wrap in success result
        return createSuccessResult(result, 'Contact relationship analyzed successfully');
      }
    );
  }

  async analyzeBulk(contactIds?: string[], batchSize?: number): Promise<ServiceResult<any>> {
    return withServiceCall(
      'RelationshipIntelligenceService',
      this.relationshipService,
      async () => {
        const result = await this.relationshipService.analyzeBulk(contactIds, batchSize);
        
        // If service returns ServiceResult, use it directly
        if (result && typeof result === 'object' && 'success' in result) {
          return result;
        }
        
        // Otherwise wrap in success result
        return createSuccessResult(result, 'Bulk analysis completed successfully');
      }
    );
  }

  async getAnalysis(contactId: string): Promise<ServiceResult<any>> {
    return withServiceCall(
      'RelationshipIntelligenceService',
      this.relationshipService,
      async () => {
        if (!contactId || typeof contactId !== 'string' || contactId.trim() === '') {
          return createErrorResult(
            'Contact ID is required',
            IpcErrorCode.VALIDATION_ERROR,
            'Get Analysis'
          );
        }

        const result = await this.relationshipService.getAnalysis(contactId);
        
        // If service returns ServiceResult, use it directly
        if (result && typeof result === 'object' && 'success' in result) {
          return result;
        }
        
        // Otherwise wrap in success result
        return createSuccessResult(result, 'Analysis retrieved successfully');
      }
    );
  }

  async getDashboard(): Promise<ServiceResult<any>> {
    return withServiceCall(
      'RelationshipIntelligenceService',
      this.relationshipService,
      async () => {
        const result = await this.relationshipService.getDashboard();
        
        // If service returns ServiceResult, use it directly
        if (result && typeof result === 'object' && 'success' in result) {
          return result;
        }
        
        // Otherwise wrap in success result
        return createSuccessResult(result, 'Dashboard data retrieved successfully');
      }
    );
  }

  async getRecommendations(limit: number = 10): Promise<ServiceResult<any>> {
    return withServiceCall(
      'RelationshipIntelligenceService',
      this.relationshipService,
      async () => {
        const dashboardResult = await this.relationshipService.getDashboard();
        
        if (!dashboardResult.success) {
          return createErrorResult(
            'Failed to get recommendations',
            IpcErrorCode.INTERNAL_ERROR,
            'Get Recommendations'
          );
        }

        // Validate and sanitize limit
        const sanitizedLimit = (typeof limit === 'number' && limit > 0) ? limit : 10;
        
        const recommendations = dashboardResult.data?.topActionItems?.slice(0, sanitizedLimit) || [];

        return createSuccessResult(recommendations, 'Recommendations retrieved successfully');
      }
    );
  }

  async getTrends(contactId: string = 'all', periodDays: number = 90): Promise<ServiceResult<any>> {
    // Mock trend data for now - this would be implemented with actual historical analysis
    const trendData = {
      contactId,
      periodDays,
      dataPoints: [
        { date: '2024-12-01', score: 0.75 },
        { date: '2024-12-08', score: 0.78 },
        { date: '2024-12-15', score: 0.82 },
        { date: '2024-12-22', score: 0.85 }
      ],
      insights: [
        'Overall relationship scores trending upward',
        'Increased contact engagement in recent months',
        'Strong response rates indicate healthy relationships'
      ]
    };

    return createSuccessResult(trendData, 'Trend data retrieved successfully');
  }

  async getStats(): Promise<ServiceResult<any>> {
    return withServiceCall(
      'RelationshipIntelligenceService',
      this.relationshipService,
      async () => {
        const dashboardResult = await this.relationshipService.getDashboard();
        
        if (!dashboardResult.success) {
          return createErrorResult(
            'Failed to get statistics',
            IpcErrorCode.INTERNAL_ERROR,
            'Get Statistics'
          );
        }

        const dashboardData = dashboardResult.data!;
        const lastAnalysisDate = dashboardData.recentAnalyses.length > 0 
          ? dashboardData.recentAnalyses[0].analysis_date 
          : null;

        const stats = {
          totalAnalyzed: dashboardData.totalAnalyzed,
          distributionByLabel: {
            strong: dashboardData.strongRelationships,
            moderate: dashboardData.moderateRelationships,
            weak: dashboardData.weakRelationships,
            inactive: dashboardData.inactiveRelationships
          },
          pendingActions: dashboardData.topActionItems.length,
          lastAnalysisDate
        };

        return createSuccessResult(stats, 'Statistics retrieved successfully');
      }
    );
  }
}

export function registerRelationshipHandlers(ipcMain: IpcMain, services: Services): string[] {
  const handlers: string[] = [];

  // Check if relationship intelligence service is available
  if (!services.relationshipIntelligenceService) {
    logger.warn('RelationshipIntelligenceService not available - skipping handler registration');
    return [];
  }

  const wrapper = new RelationshipServiceWrapper(services.relationshipIntelligenceService);

  // Analyze contact handler
  const analyzeContactEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'relationship:analyzeContact',
    (contactId: string) => wrapper.analyzeContact(contactId),
    {
      context: 'Relationship Intelligence Handler',
      operation: 'Analyze Contact',
      requiredParams: ['contactId'],
      validateParams: (args) => {
        const [contactId] = args;
        return typeof contactId === 'string' && contactId.trim().length > 0;
      },
    }
  );
  handlers.push(analyzeContactEvent);

  // Analyze bulk handler
  const analyzeBulkEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'relationship:analyzeBulk',
    (contactIds?: string[], batchSize?: number) => wrapper.analyzeBulk(contactIds, batchSize),
    {
      context: 'Relationship Intelligence Handler',
      operation: 'Analyze Bulk',
      validateParams: (args) => {
        const [contactIds, batchSize] = args;
        return (!contactIds || Array.isArray(contactIds)) && 
               (!batchSize || (typeof batchSize === 'number' && batchSize > 0));
      },
    }
  );
  handlers.push(analyzeBulkEvent);

  // Get analysis handler
  const getAnalysisEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'relationship:getAnalysis',
    (contactId: string) => wrapper.getAnalysis(contactId),
    {
      context: 'Relationship Intelligence Handler',
      operation: 'Get Analysis',
      requiredParams: ['contactId'],
      validateParams: (args) => {
        const [contactId] = args;
        return typeof contactId === 'string' && contactId.trim().length > 0;
      },
    }
  );
  handlers.push(getAnalysisEvent);

  // Get dashboard handler
  const getDashboardEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'relationship:getDashboard',
    () => wrapper.getDashboard(),
    {
      context: 'Relationship Intelligence Handler',
      operation: 'Get Dashboard',
    }
  );
  handlers.push(getDashboardEvent);

  // Get recommendations handler
  const getRecommendationsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'relationship:getRecommendations',
    (limit: number = 10) => wrapper.getRecommendations(limit),
    {
      context: 'Relationship Intelligence Handler',
      operation: 'Get Recommendations',
      validateParams: (args) => {
        const [limit] = args;
        return !limit || (typeof limit === 'number' && limit > 0);
      },
    }
  );
  handlers.push(getRecommendationsEvent);

  // Get trends handler
  const getTrendsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'relationship:getTrends',
    (contactId: string = 'all', periodDays: number = 90) => wrapper.getTrends(contactId, periodDays),
    {
      context: 'Relationship Intelligence Handler',
      operation: 'Get Trends',
      validateParams: (args) => {
        const [contactId, periodDays] = args;
        return (!contactId || typeof contactId === 'string') && 
               (!periodDays || (typeof periodDays === 'number' && periodDays > 0));
      },
    }
  );
  handlers.push(getTrendsEvent);

  // Get statistics handler
  const getStatsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'relationship:getStats',
    () => wrapper.getStats(),
    {
      context: 'Relationship Intelligence Handler',
      operation: 'Get Statistics',
    }
  );
  handlers.push(getStatsEvent);

  logger.info('Registered relationship intelligence handlers using HandlerFactory:', { 
    handlerCount: handlers.length,
    handlers 
  });

  return handlers;
} 