/**
 * IPC Handlers for Company Analysis
 *
 * Provides IPC handlers for AI-powered company analysis and intelligence operations
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { HandlerFactory } from './HandlerFactory';
import CompanyAnalysisService from '../../services/CompanyAnalysisService';

/**
 * Company Analysis service wrapper for HandlerFactory
 */
class CompanyAnalysisServiceWrapper {
  constructor(private companyAnalysisService?: CompanyAnalysisService) {}

  async analyzeCompany(companyData: any) {
    if (!this.companyAnalysisService) {
      throw new Error('Company Analysis service not available');
    }
    
    const result = await this.companyAnalysisService.analyzeCompany(companyData);
    return result;
  }

  async analyzeCompanyDetailed(companyData: any) {
    if (!this.companyAnalysisService) {
      throw new Error('Company Analysis service not available');
    }
    
    const result = await this.companyAnalysisService.analyzeCompanyDetailed(companyData);
    return result;
  }

  async categorizeCompanies(companies: any[]) {
    if (!this.companyAnalysisService) {
      throw new Error('Company Analysis service not available');
    }
    
    const result = await this.companyAnalysisService.categorizeCompanies(companies);
    return result;
  }

  async findDuplicateCompanies() {
    if (!this.companyAnalysisService) {
      throw new Error('Company Analysis service not available');
    }
    
    const result = await this.companyAnalysisService.findDuplicateCompanies();
    return result;
  }

  async mergeDuplicateCompanies(duplicateId: string, customMergeData?: any) {
    if (!this.companyAnalysisService) {
      throw new Error('Company Analysis service not available');
    }
    
    const result = await this.companyAnalysisService.mergeDuplicateCompanies(duplicateId, customMergeData);
    return result;
  }

  async getMergePreview(duplicateId: string) {
    if (!this.companyAnalysisService) {
      throw new Error('Company Analysis service not available');
    }
    
    const result = await this.companyAnalysisService.getMergePreview(duplicateId);
    return result;
  }
}

/**
 * Register company analysis IPC handlers using HandlerFactory pattern
 *
 * @param ipcMain Electron's IPC main instance
 * @param services Service container
 */
export function registerCompanyAnalysisHandlers(
  ipcMain: IpcMain,
  services: Services
): string[] {
  const registeredEvents: string[] = [];

  // Use the company analysis service from the services container
  const companyAnalysisService = services.companyAnalysisService;

  if (!companyAnalysisService) {
    logger.error('Cannot register company analysis handlers: Service not available');
    return registeredEvents;
  }

  const wrapper = new CompanyAnalysisServiceWrapper(companyAnalysisService);

  // Analyze company with basic AI enhancement
  const analyzeEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'ai:analyzeCompany',
    (companyData: any) => wrapper.analyzeCompany(companyData),
    {
      context: 'Company Analysis Handler',
      operation: 'Analyze Company',
      requiredParams: ['companyData'],
      validateParams: (args) => {
        const [companyData] = args;
        return companyData && typeof companyData === 'object' && companyData.name;
      }
    }
  );
  registeredEvents.push(analyzeEvent);

  // Detailed company analysis with comprehensive intelligence
  const analyzeDetailedEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'ai:analyzeCompanyDetailed',
    (companyData: any) => wrapper.analyzeCompanyDetailed(companyData),
    {
      context: 'Company Analysis Handler',
      operation: 'Detailed Company Analysis',
      requiredParams: ['companyData'],
      validateParams: (args) => {
        const [companyData] = args;
        return companyData && typeof companyData === 'object' && companyData.name;
      }
    }
  );
  registeredEvents.push(analyzeDetailedEvent);

  // Categorize multiple companies
  const categorizeEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'ai:categorizeCompanies',
    (companies: any[]) => wrapper.categorizeCompanies(companies),
    {
      context: 'Company Analysis Handler',
      operation: 'Categorize Companies',
      requiredParams: ['companies'],
      validateParams: (args) => {
        const [companies] = args;
        return Array.isArray(companies) && companies.length > 0;
      }
    }
  );
  registeredEvents.push(categorizeEvent);

  // Find duplicate companies
  const findDuplicatesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:findDuplicates',
    () => wrapper.findDuplicateCompanies(),
    {
      context: 'Company Analysis Handler',
      operation: 'Find Duplicate Companies'
    }
  );
  registeredEvents.push(findDuplicatesEvent);

  // Merge duplicate companies
  const mergeDuplicatesEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:mergeDuplicates',
    (duplicateId: string, customMergeData?: any) => wrapper.mergeDuplicateCompanies(duplicateId, customMergeData),
    {
      context: 'Company Analysis Handler',
      operation: 'Merge Duplicate Companies',
      requiredParams: ['duplicateId'],
      validateParams: (args) => {
        const [duplicateId] = args;
        return typeof duplicateId === 'string' && duplicateId.startsWith('dup-company-');
      }
    }
  );
  registeredEvents.push(mergeDuplicatesEvent);

  // Get merge preview for duplicate companies
  const mergePreviewEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:getMergePreview',
    (duplicateId: string) => wrapper.getMergePreview(duplicateId),
    {
      context: 'Company Analysis Handler',
      operation: 'Get Merge Preview',
      requiredParams: ['duplicateId'],
      validateParams: (args) => {
        const [duplicateId] = args;
        return typeof duplicateId === 'string' && duplicateId.startsWith('dup-company-');
      }
    }
  );
  registeredEvents.push(mergePreviewEvent);

  logger.info('Company Analysis handlers registered successfully using HandlerFactory:', {
    events: registeredEvents,
    serviceAvailable: !!companyAnalysisService
  });

  return registeredEvents;
}