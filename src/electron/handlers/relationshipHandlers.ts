import { IpcMain } from 'electron';
import { Services } from '../../types/services';
import { logger } from '../../utils/logger';

export function registerRelationshipHandlers(ipcMain: IpcMain, services: Services): string[] {
  const handlers: string[] = [];

  // Check if relationship intelligence service is available
  if (!services.relationshipIntelligenceService) {
    logger.warn('RelationshipIntelligenceService not available - skipping handler registration');
    return [];
  }

  const relationshipService = services.relationshipIntelligenceService;

  // Helper function to handle common error responses
  const handleError = (error: any, operation: string) => {
    logger.error(`Error in ${operation}:`, { error: String(error) });
    
    if (error.message?.includes('timeout') || error.message?.includes('network')) {
      return { success: false, error: error.message, code: 503 }; // SERVICE_UNAVAILABLE
    }
    
    return { success: false, error: error.message || 'Unknown error', code: 503 }; // SERVICE_UNAVAILABLE
  };

  // relationship:analyzeContact - Analyze a single contact
  ipcMain.handle('relationship:analyzeContact', async (event, contactId: string) => {
    try {
      if (!contactId || typeof contactId !== 'string' || contactId.trim() === '') {
        return { success: false, error: 'Contact ID is required', code: 400 }; // VALIDATION_ERROR
      }

      const result = await relationshipService.analyzeContact(contactId);
      
      if (!result.success) {
        return { success: false, error: result.error, code: 500 }; // INTERNAL_ERROR
      }

      return {
        success: true,
        data: result.data,
        message: 'Contact relationship analyzed successfully'
      };
    } catch (error) {
      return handleError(error, 'relationship:analyzeContact');
    }
  });
  handlers.push('relationship:analyzeContact');

  // relationship:analyzeBulk - Analyze multiple contacts
  ipcMain.handle('relationship:analyzeBulk', async (event, contactIds?: string[], batchSize?: number) => {
    try {
      const result = await relationshipService.analyzeBulk(contactIds, batchSize);
      
      if (!result.success) {
        return { success: false, error: result.error, code: 500 }; // INTERNAL_ERROR
      }

      return {
        success: true,
        data: result.data,
        message: result.message || 'Bulk analysis completed'
      };
    } catch (error) {
      return handleError(error, 'relationship:analyzeBulk');
    }
  });
  handlers.push('relationship:analyzeBulk');

  // relationship:getAnalysis - Get existing analysis for a contact
  ipcMain.handle('relationship:getAnalysis', async (event, contactId: string) => {
    try {
      if (!contactId || typeof contactId !== 'string' || contactId.trim() === '') {
        return { success: false, error: 'Contact ID is required', code: 400 }; // VALIDATION_ERROR
      }

      const result = await relationshipService.getAnalysis(contactId);
      
      if (!result.success) {
        return { success: false, error: result.error, code: 500 }; // INTERNAL_ERROR
      }

      return {
        success: true,
        data: result.data,
        message: 'Analysis retrieved successfully'
      };
    } catch (error) {
      return handleError(error, 'relationship:getAnalysis');
    }
  });
  handlers.push('relationship:getAnalysis');

  // relationship:getDashboard - Get dashboard overview data
  ipcMain.handle('relationship:getDashboard', async (event) => {
    try {
      const result = await relationshipService.getDashboard();
      
      if (!result.success) {
        return { success: false, error: result.error, code: 500 }; // INTERNAL_ERROR
      }

      return {
        success: true,
        data: result.data,
        message: 'Dashboard data retrieved successfully'
      };
    } catch (error) {
      return handleError(error, 'relationship:getDashboard');
    }
  });
  handlers.push('relationship:getDashboard');

  // relationship:getRecommendations - Get action recommendations
  ipcMain.handle('relationship:getRecommendations', async (event, limit: number = 10) => {
    try {
      const dashboardResult = await relationshipService.getDashboard();
      
      if (!dashboardResult.success) {
        return { success: false, error: 'Failed to get recommendations', code: 500 }; // INTERNAL_ERROR
      }

      // Validate and sanitize limit
      const sanitizedLimit = (typeof limit === 'number' && limit > 0) ? limit : 10;
      
      const recommendations = dashboardResult.data?.topActionItems?.slice(0, sanitizedLimit) || [];

      return {
        success: true,
        data: recommendations,
        message: 'Recommendations retrieved successfully'
      };
    } catch (error) {
      return handleError(error, 'relationship:getRecommendations');
    }
  });
  handlers.push('relationship:getRecommendations');

  // relationship:getTrends - Get relationship trends data
  ipcMain.handle('relationship:getTrends', async (event, contactId: string = 'all', periodDays: number = 90) => {
    try {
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

      return {
        success: true,
        data: trendData,
        message: 'Trend data retrieved successfully'
      };
    } catch (error) {
      return handleError(error, 'relationship:getTrends');
    }
  });
  handlers.push('relationship:getTrends');

  // relationship:getStats - Get relationship statistics
  ipcMain.handle('relationship:getStats', async (event) => {
    try {
      const dashboardResult = await relationshipService.getDashboard();
      
      if (!dashboardResult.success) {
        return { success: false, error: 'Failed to get statistics', code: 500 }; // INTERNAL_ERROR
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

      return {
        success: true,
        data: stats,
        message: 'Statistics retrieved successfully'
      };
    } catch (error) {
      return handleError(error, 'relationship:getStats');
    }
  });
  handlers.push('relationship:getStats');

  logger.info('Registered relationship intelligence handlers', { 
    handlerCount: handlers.length,
    handlers 
  });

  return handlers;
} 