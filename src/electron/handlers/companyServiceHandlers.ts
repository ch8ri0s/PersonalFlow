import { ipcMain, BrowserWindow } from 'electron';
import { logger } from '../../utils/logger';
import DatabaseService from '../../services/database';
import { CompanyService, BulkEnrichmentProgress } from '../../services/company';
import {
  createSuccessResult,
  createErrorResult,
} from '../../utils/ipcErrorHandler';

let companyService: CompanyService | null = null;
let dbService: DatabaseService | null = null;

export function registerCompanyServiceHandlers(db: DatabaseService) {
  logger.info('🏭 Registering company service handlers');
  
  try {
    // Initialize company service and store database reference
    dbService = db;
    companyService = new CompanyService(db);
    companyService.initialize();
    logger.info('✅ Company service initialized successfully');
  } catch (error) {
    logger.error('❌ Failed to initialize company service', { error });
    throw error;
  }

  // ==================== Core CRUD Operations ====================

  ipcMain.handle('company:create', async (event, companyData) => {
    try {
      logger.info('IPC: company:create called', { companyName: companyData?.name });
      const result = await companyService!.create(companyData);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:create error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  ipcMain.handle('company:getById', async (event, id: string) => {
    try {
      logger.info('IPC: company:getById called', { id });
      const result = await companyService!.getById(id);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:getById error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  ipcMain.handle('company:getAll', async (event) => {
    try {
      logger.info('IPC: company:getAll called');
      const result = await companyService!.getAll();
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:getAll error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  // Alias for company:getAll (some parts of the app expect this name)
  ipcMain.handle('company:getAllCompanies', async (event) => {
    try {
      logger.info('IPC: company:getAllCompanies called (alias for getAll)');
      const result = await companyService!.getAll();
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:getAllCompanies error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  ipcMain.handle('company:update', async (event, id: string, updates) => {
    try {
      logger.info('IPC: company:update called', { id });
      const result = await companyService!.update(id, updates);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:update error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  ipcMain.handle('company:delete', async (event, id: string) => {
    try {
      logger.info('IPC: company:delete called', { id });
      const result = await companyService!.delete(id);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:delete error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  // ==================== Extraction Operations ====================

  ipcMain.handle('company:extractFromEmail', async (event, email: string) => {
    try {
      logger.info('IPC: company:extractFromEmail called', { email });
      const result = await companyService!.extractFromEmail(email);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:extractFromEmail error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  ipcMain.handle('company:extractFromEmailSignature', async (event, signature: string, email: string) => {
    try {
      logger.info('IPC: company:extractFromEmailSignature called');
      const result = await companyService!.extractFromEmailSignature(signature, email);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:extractFromEmailSignature error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  ipcMain.handle('company:processAllContacts', async (event) => {
    try {
      logger.info('IPC: company:processAllContacts called');
      const result = await companyService!.processAllContacts();
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:processAllContacts error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  // ==================== Intelligence Operations ====================

  ipcMain.handle('company:findDuplicates', async (event, companyData?) => {
    try {
      logger.info('🔍 IPC: company:findDuplicates called', { 
        hasCompanyService: !!companyService,
        companyData 
      });
      
      if (!companyService) {
        logger.error('❌ Company service not initialized');
        return createErrorResult('Company service not initialized');
      }

      const result = await companyService.findDuplicates(companyData);
      logger.info('✅ IPC: company:findDuplicates completed', { 
        success: result.success,
        dataLength: result.data?.length || 0 
      });
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('❌ IPC: company:findDuplicates error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });
  
  logger.info('📝 Registered company:findDuplicates handler');

  ipcMain.handle('company:getMergePreview', async (event, primaryId: string, duplicateId: string) => {
    try {
      logger.info('IPC: company:getMergePreview called', { primaryId, duplicateId });
      const result = await companyService!.getMergePreview(primaryId, duplicateId);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:getMergePreview error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  ipcMain.handle('company:mergeDuplicates', async (event, primaryId: string, duplicateId: string, mergeOptions?) => {
    try {
      logger.info('IPC: company:mergeDuplicates called', { primaryId, duplicateId });
      const result = await companyService!.mergeDuplicates(primaryId, duplicateId, mergeOptions);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:mergeDuplicates error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  // ==================== Enhancement Operations ====================


  ipcMain.handle('company:enhanceWithAI', async (event, companyId: string) => {
    try {
      logger.info('IPC: company:enhanceWithAI called', { companyId });
      const result = await companyService!.enhanceWithAI(companyId);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:enhanceWithAI error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  ipcMain.handle('company:classifyIndustry', async (event, companyId: string) => {
    try {
      logger.info('IPC: company:classifyIndustry called', { companyId });
      const result = await companyService!.classifyIndustry(companyId);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:classifyIndustry error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  ipcMain.handle('company:verifyManually', async (event, companyId: string, verificationData) => {
    try {
      logger.info('IPC: company:verifyManually called', { companyId });
      const result = await companyService!.verifyManually(companyId, verificationData);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:verifyManually error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  // Bulk enrichment with progress tracking
  ipcMain.handle('company:bulkEnrichment', async (event, companyIds?: string[]) => {
    try {
      logger.info('IPC: company:bulkEnrichment called', { companyCount: companyIds?.length || 'all' });
      
      // Set up progress callback to send updates to renderer
      const progressCallback = (progress: BulkEnrichmentProgress) => {
        const focusedWindow = BrowserWindow.getFocusedWindow();
        if (focusedWindow) {
          focusedWindow.webContents.send('company:bulkEnrichmentProgress', progress);
        }
      };

      const result = await companyService!.bulkEnrichment(companyIds, progressCallback);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:bulkEnrichment error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  // ==================== Analytics Operations ====================

  ipcMain.handle('company:getStats', async (event) => {
    try {
      logger.info('IPC: company:getStats called');
      
      // Get comprehensive company statistics
      const [companiesResult, industryDistResult, portfolioResult] = await Promise.allSettled([
        companyService!.getAll(),
        companyService!.getIndustryDistribution(),
        companyService!.getPortfolioAnalysis()
      ]);

      const stats = {
        totalCompanies: 0,
        totalEmployments: 0,
        sectorBreakdown: [],
        industryDistribution: null,
        portfolioAnalysis: null
      };

      // Extract total companies
      if (companiesResult.status === 'fulfilled' && companiesResult.value.success) {
        stats.totalCompanies = companiesResult.value.data?.length || 0;
      }

      // Extract industry distribution
      if (industryDistResult.status === 'fulfilled' && industryDistResult.value.success) {
        stats.industryDistribution = industryDistResult.value.data;
        // Convert to old format for backward compatibility
        stats.sectorBreakdown = industryDistResult.value.data?.distribution?.map((item: any) => ({
          industry: item.industry,
          sector: item.industry, // Use industry as sector for compatibility
          count: item.count
        })) || [];
      }

      // Extract portfolio analysis
      if (portfolioResult.status === 'fulfilled' && portfolioResult.value.success) {
        stats.portfolioAnalysis = portfolioResult.value.data;
      }

      // Get employment count from database directly
      try {
        if (dbService) {
          const employmentCount = await dbService.dbGet('SELECT COUNT(*) as count FROM people_companies');
          stats.totalEmployments = employmentCount?.count || 0;
        }
      } catch (dbError) {
        logger.warn('Could not get employment count', { error: dbError });
        stats.totalEmployments = 0;
      }

      logger.info('IPC: company:getStats completed', { 
        totalCompanies: stats.totalCompanies,
        totalEmployments: stats.totalEmployments,
        sectorCount: stats.sectorBreakdown.length
      });
      
      return createSuccessResult(stats);
    } catch (error) {
      logger.error('IPC: company:getStats error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  ipcMain.handle('company:getIndustryDistribution', async (event) => {
    try {
      logger.info('IPC: company:getIndustryDistribution called');
      const result = await companyService!.getIndustryDistribution();
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:getIndustryDistribution error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  ipcMain.handle('company:getPortfolioAnalysis', async (event) => {
    try {
      logger.info('IPC: company:getPortfolioAnalysis called');
      const result = await companyService!.getPortfolioAnalysis();
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:getPortfolioAnalysis error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  ipcMain.handle('company:getCompanyInsights', async (event, companyId: string) => {
    try {
      logger.info('IPC: company:getCompanyInsights called', { companyId });
      const result = await companyService!.getCompanyInsights(companyId);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:getCompanyInsights error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  // ==================== Employment Operations ====================

  ipcMain.handle('company:linkContactToCompany', async (event, contactId: string, companyId: string, employmentData?) => {
    try {
      logger.info('IPC: company:linkContactToCompany called', { contactId, companyId });
      const result = await companyService!.linkContactToCompany(contactId, companyId, employmentData);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:linkContactToCompany error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  ipcMain.handle('company:getContactCompanies', async (event, contactId: string) => {
    try {
      logger.info('IPC: company:getContactCompanies called', { contactId });
      const result = await companyService!.getContactCompanies(contactId);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:getContactCompanies error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  // ==================== Validation Operations ====================

  ipcMain.handle('company:validateCompany', async (event, companyData: any, isUpdate = false) => {
    try {
      logger.info('IPC: company:validateCompany called');
      const result = await companyService!.validateCompany(companyData);
      return result.success ? createSuccessResult(result.data) : createErrorResult(result.error);
    } catch (error) {
      logger.error('IPC: company:validateCompany error', { error });
      return createErrorResult(error instanceof Error ? error.message : String(error));
    }
  });

  logger.info('Company service handlers registered successfully');
}

export function unregisterCompanyServiceHandlers() {
  logger.info('Unregistering company service handlers');
  
  // Shutdown service
  if (companyService) {
    companyService.shutdown();
    companyService = null;
  }
  
  // Clear database reference
  dbService = null;

  // Remove all handlers
  const handlerNames = [
    'company:create', 'company:getById', 'company:getAll', 'company:getAllCompanies', 'company:update', 'company:delete',
    'company:extractFromEmail', 'company:extractFromEmailSignature', 'company:processAllContacts',
    'company:findDuplicates', 'company:getMergePreview', 'company:mergeDuplicates',
    'company:enhanceWithAI', 'company:classifyIndustry', 'company:verifyManually', 'company:bulkEnrichment',
    'company:getStats', 'company:getIndustryDistribution', 'company:getPortfolioAnalysis', 'company:getCompanyInsights',
    'company:linkContactToCompany', 'company:getContactCompanies', 'company:validateCompany'
  ];

  handlerNames.forEach(name => {
    ipcMain.removeAllListeners(name);
  });

  logger.info('Company service handlers unregistered');
}