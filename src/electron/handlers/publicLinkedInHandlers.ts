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
    const services = getServices();
    if (!services.publicLinkedInScraperService) {
      throw new Error('Public LinkedIn scraper service not available');
    }
  }

  async searchLinkedInProfile(query: string) {
    const services = getServices();
    return await services.publicLinkedInScraperService!.searchLinkedInProfile(query);
  }

  async searchWikipedia(query: string) {
    const services = getServices();
    return await services.publicLinkedInScraperService!.searchWikipedia(query);
  }

  async enhanceContact(contactData: any) {
    const services = getServices();
    return await services.publicLinkedInScraperService!.enhanceContact(contactData);
  }
}

/**
 * Register all public LinkedIn IPC handlers using HandlerFactory pattern
 */
export function registerPublicLinkedInHandlers(): string[] {
  logger.info('Registering public LinkedIn IPC handlers using HandlerFactory');
  const registeredEvents: string[] = [];

  try {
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