import { IpcMain } from 'electron';
import { CompanyAutocompleteService } from '../../services/contact/CompanyAutocompleteService';
import { CompanyService } from '../../services/company/CompanyService';
import { logger } from '../../utils/logger';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import {
  createSuccessResult,
  createErrorResult,
  IpcErrorCode,
} from '../../utils/ipcErrorHandler';

export function registerCompanyAutocompleteHandlers(
  ipcMain: IpcMain,
  companyService: CompanyService
): string[] {
  const autocompleteService = new CompanyAutocompleteService(companyService);
  const registeredEvents: string[] = [];

  // Search companies with autocomplete
  const autocompleteEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:autocomplete',
    async (query: string, limit?: number) => {
      logger.info('Searching companies with autocomplete', { query, limit });

      const results = await autocompleteService.searchCompanies(query, limit);

      logger.info('Company autocomplete completed', {
        query,
        resultCount: results.length,
        hasCreateOption: results.some((r) => !r.isExisting),
      });

      return createSuccessResult(results);
    },
    {
      context: 'Company Autocomplete',
      operation: 'Search Companies',
      requiredParams: ['query'],
    }
  );
  registeredEvents.push(autocompleteEvent);

  // Create new company (autocomplete-specific)
  const createEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:autocomplete:create',
    async (companyData: any) => {
      logger.info('Creating new company', { name: companyData.name });

      const result = await autocompleteService.createCompany(companyData);

      logger.info('Company created successfully', {
        id: result.id,
        name: result.name,
      });

      return createSuccessResult(result);
    },
    {
      context: 'Company Autocomplete',
      operation: 'Create Company',
      requiredParams: ['companyData'],
    }
  );
  registeredEvents.push(createEvent);

  // Get company by ID (autocomplete-specific)
  const getByIdEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:autocomplete:getById',
    async (id: string) => {
      logger.info('Getting company by ID', { id });

      const result = await autocompleteService.getCompanyById(id);

      if (result) {
        logger.info('Company found', { id, name: result.name });
        return createSuccessResult(result);
      } else {
        logger.warn('Company not found', { id });
        return createErrorResult(
          'Company not found',
          IpcErrorCode.NOT_FOUND,
          'Company Autocomplete'
        );
      }
    },
    {
      context: 'Company Autocomplete',
      operation: 'Get Company By ID',
      requiredParams: ['id'],
    }
  );
  registeredEvents.push(getByIdEvent);

  // Get company from email domain
  const getFromEmailEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:getFromEmailDomain',
    async (email: string) => {
      logger.info('Getting company from email domain', { email });

      const result = await autocompleteService.getCompanyFromEmailDomain(email);

      if (result) {
        logger.info('Company inferred from email domain', {
          email,
          companyName: result.name,
          isExisting: result.isExisting,
        });
        return createSuccessResult(result);
      } else {
        logger.info('No company inferred from email domain', { email });
        return createSuccessResult(null);
      }
    },
    {
      context: 'Company Autocomplete',
      operation: 'Get Company From Email',
      requiredParams: ['email'],
    }
  );
  registeredEvents.push(getFromEmailEvent);

  // Clear autocomplete cache
  const clearCacheEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:clearAutocompleteCache',
    async () => {
      logger.info('Clearing company autocomplete cache');
      autocompleteService.clearCache();
      return createSuccessResult(true);
    },
    {
      context: 'Company Autocomplete',
      operation: 'Clear Cache',
    }
  );
  registeredEvents.push(clearCacheEvent);

  // Get cache statistics
  const getCacheStatsEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'company:getAutocompleteCacheStats',
    async () => {
      logger.info('Getting company autocomplete cache statistics');
      const stats = autocompleteService.getCacheStats();
      return createSuccessResult(stats);
    },
    {
      context: 'Company Autocomplete',
      operation: 'Get Cache Stats',
    }
  );
  registeredEvents.push(getCacheStatsEvent);

  logger.info('Company autocomplete handlers registered successfully', {
    eventCount: registeredEvents.length,
    events: registeredEvents,
  });

  return registeredEvents;
}
