/**
 * Public LinkedIn Handlers
 * 
 * IPC handlers for the simplified public LinkedIn scraper service
 * Uses only public data sources without authentication
 */

import { ipcMain } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { HandlerFactory } from './HandlerFactory';

/**
 * Public LinkedIn service wrapper for HandlerFactory
 */
class PublicLinkedInServiceWrapper {
  constructor() {
    // Don't throw in constructor - check service availability in each method
    logger.info('PublicLinkedInServiceWrapper constructed');
  }

  async searchLinkedInProfile(query: string) {
    const services = getServices();
    if (!services.publicLinkedInScraperService) {
      logger.error('Public LinkedIn scraper service is null in searchLinkedInProfile');
      return {
        success: false,
        message: 'Public LinkedIn scraper service not available'
      };
    }
    return await services.publicLinkedInScraperService.searchLinkedInProfile(query);
  }

  async searchWikipedia(query: string) {
    const services = getServices();
    if (!services.publicLinkedInScraperService) {
      logger.error('Public LinkedIn scraper service is null in searchWikipedia');
      return {
        success: false,
        message: 'Public LinkedIn scraper service not available'
      };
    }
    return await services.publicLinkedInScraperService.searchWikipedia(query);
  }

  async enhanceContact(contactData: any) {
    const services = getServices();
    logger.info('PublicLinkedInServiceWrapper.enhanceContact called', { contactData });
    
    if (!services.publicLinkedInScraperService) {
      logger.error('Public LinkedIn scraper service is null');
      return {
        success: false,
        message: 'Public LinkedIn scraper service not available'
      };
    }
    
    try {
      const result = await services.publicLinkedInScraperService.enhanceContact(contactData);
      logger.info('Service enhanceContact result:', { result });
      return result;
    } catch (error) {
      logger.error('Error in enhanceContact:', { error });
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Enhancement failed'
      };
    }
  }
}

/**
 * Register all public LinkedIn IPC handlers using HandlerFactory pattern
 */
export function registerPublicLinkedInHandlers(): string[] {
  logger.info('Starting registration of public LinkedIn IPC handlers');
  const registeredEvents: string[] = [];

  try {
    // Check if service is available first
    const services = getServices();
    if (!services.publicLinkedInScraperService) {
      logger.warn('Public LinkedIn scraper service not initialized, skipping handler registration');
      return [];
    }
    
    logger.info('Creating PublicLinkedInServiceWrapper...');
    const wrapper = new PublicLinkedInServiceWrapper();

    // Search for LinkedIn profile using public data
    const searchProfileEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'public-linkedin:search-profile',
      (query: string) => wrapper.searchLinkedInProfile(query),
      {
        context: 'Public LinkedIn Handler',
        operation: 'Search LinkedIn Profile',
        requiredParams: ['query'],
        validateParams: (args) => {
          const [query] = args;
          return typeof query === 'string' && query.trim().length > 0;
        }
      }
    );
    registeredEvents.push(searchProfileEvent);

    // Search Wikipedia for person information
    const searchWikipediaEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'public-linkedin:search-wikipedia',
      (query: string) => wrapper.searchWikipedia(query),
      {
        context: 'Public LinkedIn Handler',
        operation: 'Search Wikipedia',
        requiredParams: ['query'],
        validateParams: (args) => {
          const [query] = args;
          return typeof query === 'string' && query.trim().length > 0;
        }
      }
    );
    registeredEvents.push(searchWikipediaEvent);

    // Enhanced contact search using public data sources
    const enhanceContactEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'public-linkedin:enhance-contact',
      (contactData: any) => wrapper.enhanceContact(contactData),
      {
        context: 'Public LinkedIn Handler',
        operation: 'Enhance Contact',
        requiredParams: ['contactData'],
        validateParams: (args) => {
          const [contactData] = args;
          return typeof contactData === 'object' && 
                 contactData !== null && 
                 (contactData.first_name || contactData.last_name);
        }
      }
    );
    registeredEvents.push(enhanceContactEvent);

    logger.info('Public LinkedIn handlers registered successfully using HandlerFactory:', {
      events: registeredEvents
    });

    return registeredEvents;
  } catch (error) {
    logger.warn('Public LinkedIn scraper service not available, skipping handlers registration:', {
      error: error instanceof Error ? error.message : String(error)
    });
    return [];
  }
}