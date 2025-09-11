import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/services';
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
// import { CompanyIntelligenceService } from '../../services/company/CompanyIntelligenceService';

/**
 * Register company intelligence IPC handlers
 * 
 * Handles:
 * - Duplicate company detection
 * - Company merging with conflict resolution
 * - Portfolio analysis
 * - Contact-company context
 * - Auto-tagging by company
 */
export function registerCompanyIntelligenceHandlers(
  ipcMain: IpcMain,
  services: Services
): void {
  const companyIntelligenceService = services.companyIntelligenceService;

  if (!companyIntelligenceService) {
    logger.warn('CompanyIntelligenceService not available, skipping handler registration');
    return;
  }

  // =================== Duplicate Detection ===================

  /**
   * Find duplicate companies
   */
  ipcMain.handle('company:findDuplicates', async (_event, targetCompany?: any) => {
    try {
      logger.info('Finding duplicate companies', { hasTarget: !!targetCompany });
      const result = await companyIntelligenceService.findDuplicates(targetCompany);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to find duplicates'),
          IpcErrorCode.INTERNAL_ERROR,
          'company:findDuplicates'
        );
      }
    } catch (error) {
      logger.error('Failed to find duplicate companies', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'company:findDuplicates');
    }
  });

  /**
   * Get merge preview for two companies
   */
  ipcMain.handle('company:getMergePreview', async (_event, primaryId: string, duplicateId: string) => {
    try {
      logger.info('Getting company merge preview', { primaryId, duplicateId });
      const result = await companyIntelligenceService.getMergePreview(primaryId, duplicateId);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get merge preview'),
          IpcErrorCode.INTERNAL_ERROR,
          'company:getMergePreview'
        );
      }
    } catch (error) {
      logger.error('Failed to get merge preview', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'company:getMergePreview');
    }
  });

  /**
   * Merge duplicate companies
   */
  ipcMain.handle('company:mergeDuplicates', async (_event, primaryId: string, duplicateId: string, options?: any) => {
    try {
      logger.info('Merging duplicate companies', { primaryId, duplicateId, strategy: options?.strategy });
      const result = await companyIntelligenceService.mergeDuplicates(primaryId, duplicateId, options);
      
      if (result.success) {
        return createSuccessResult(result.data, 'Companies merged successfully');
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to merge companies'),
          IpcErrorCode.INTERNAL_ERROR,
          'company:mergeDuplicates'
        );
      }
    } catch (error) {
      logger.error('Failed to merge companies', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'company:mergeDuplicates');
    }
  });

  /**
   * Auto-merge high confidence duplicates
   */
  ipcMain.handle('company:autoMergeHighConfidence', async (_event, threshold?: number) => {
    try {
      logger.info('Auto-merging high confidence duplicates', { threshold });
      const result = await companyIntelligenceService.autoMergeHighConfidence(threshold);
      
      if (result.success) {
        return createSuccessResult(result.data, 'Auto-merge completed');
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to auto-merge'),
          IpcErrorCode.INTERNAL_ERROR,
          'company:autoMergeHighConfidence'
        );
      }
    } catch (error) {
      logger.error('Failed to auto-merge companies', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'company:autoMergeHighConfidence');
    }
  });

  // =================== Portfolio Analysis ===================

  /**
   * Get company portfolio analysis
   */
  ipcMain.handle('company:getPortfolioAnalysis', async (_event) => {
    try {
      logger.info('Getting company portfolio analysis');
      const result = await companyIntelligenceService.getCompanyPortfolioAnalysis();
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get portfolio analysis'),
          IpcErrorCode.INTERNAL_ERROR,
          'company:getPortfolioAnalysis'
        );
      }
    } catch (error) {
      logger.error('Failed to get portfolio analysis', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'company:getPortfolioAnalysis');
    }
  });

  // =================== Contact-Company Context ===================

  /**
   * Get professional context for a contact
   */
  ipcMain.handle('company:getContactContext', async (_event, contactId: string) => {
    try {
      logger.info('Getting contact company context', { contactId });
      const result = await companyIntelligenceService.getContactCompanyContext(contactId);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get contact context'),
          IpcErrorCode.INTERNAL_ERROR,
          'company:getContactContext'
        );
      }
    } catch (error) {
      logger.error('Failed to get contact context', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'company:getContactContext');
    }
  });

  /**
   * Auto-tag contacts by company affiliation
   */
  ipcMain.handle('company:autoTagContacts', async (_event, companyId: string) => {
    try {
      logger.info('Auto-tagging contacts by company', { companyId });
      const result = await companyIntelligenceService.autoTagContactsByCompany(companyId);
      
      if (result.success) {
        return createSuccessResult(result.data, 'Contacts auto-tagged successfully');
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to auto-tag contacts'),
          IpcErrorCode.INTERNAL_ERROR,
          'company:autoTagContacts'
        );
      }
    } catch (error) {
      logger.error('Failed to auto-tag contacts', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'company:autoTagContacts');
    }
  });

  // =================== Enhanced Intelligence Features ===================

  /**
   * Get comprehensive sector analysis
   */
  ipcMain.handle('company:getSectorAnalysis', async (_event, industry?: string) => {
    try {
      logger.info('Getting company sector analysis', { industry });
      const result = await companyIntelligenceService.getCompanySectorAnalysis(industry);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get sector analysis'),
          IpcErrorCode.INTERNAL_ERROR,
          'company:getSectorAnalysis'
        );
      }
    } catch (error) {
      logger.error('Failed to get sector analysis', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'company:getSectorAnalysis');
    }
  });

  /**
   * Get company network recommendations for a contact
   */
  ipcMain.handle('company:getNetworkRecommendations', async (_event, contactId: string) => {
    try {
      logger.info('Getting company network recommendations', { contactId });
      const result = await companyIntelligenceService.getCompanyNetworkRecommendations(contactId);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get network recommendations'),
          IpcErrorCode.INTERNAL_ERROR,
          'company:getNetworkRecommendations'
        );
      }
    } catch (error) {
      logger.error('Failed to get network recommendations', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'company:getNetworkRecommendations');
    }
  });

  logger.info('Company Intelligence handlers registered successfully');
}

export default registerCompanyIntelligenceHandlers;