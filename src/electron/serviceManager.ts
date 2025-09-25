/**
 * Service Manager - Simplified Direct Implementation
 *
 * Direct service instantiation for single-user desktop app.
 * No unnecessary DI complexity.
 */

import { app } from 'electron';
import { logger, logError } from '../utils/logger';
import { showErrorDialog } from './windowManager';
import { Services } from '../types/services';
import { MainDatabaseService } from '../main/db/MainDatabaseService';
import { ContactService } from '../services/ContactService';
import { CompanyService } from '../services/company/CompanyService';
import { AIService } from '../services/ai/AIService';
import SyncService from '../services/sync/SyncService';
import path from 'path';

// Service instances
let services: Services | null = null;
let isInitializing = false;
let initializationComplete = false;

/**
 * Initialize all services
 */
export async function initializeServices(): Promise<Services> {
  if (isInitializing) {
    logger.info('Services are already initializing, waiting...');
    while (isInitializing) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return services!;
  }

  if (initializationComplete && services) {
    logger.info('Services already initialized');
    return services;
  }

  isInitializing = true;

  try {
    logger.info('Starting service initialization...');

    // Initialize database
    const dbPath = path.join(app.getPath('userData'), 'database.sqlite');
    const db = new MainDatabaseService();
    await db.initialize();
    logger.info('Database initialized');

    // Initialize services
    const contactService = new ContactService(db as any);
    const companyService = new CompanyService(db as any);
    const aiService = new AIService(null, null); // Settings and transformers services
    const syncService = new SyncService(null, null); // Contact and settings services

    services = {
      db: db as any,
      contactService,
      companyService,
      tagService: {} as any, // Tag service not implemented yet
      aiService,
      syncService
    } as Services;

    initializationComplete = true;
    logger.info('All services initialized successfully');

    return services;
  } catch (error) {
    logError('Failed to initialize services:', error);
    showErrorDialog('Service Initialization Failed',
      'Failed to initialize application services. The application will now exit.');
    app.quit();
    throw error;
  } finally {
    isInitializing = false;
  }
}

/**
 * Get initialized services
 */
export function getServices(): Services | null {
  if (!initializationComplete || !services) {
    logger.warn('Attempted to get services before initialization');
    return null;
  }
  return services;
}

/**
 * Shutdown all services
 */
export async function shutdownServices(): Promise<void> {
  if (!services) {
    logger.info('No services to shutdown');
    return;
  }

  logger.info('Shutting down services...');

  try {
    // Shutdown database
    if (services.db && typeof (services.db as any).close === 'function') {
      await (services.db as any).close();
    }

    // Clear services
    services = null;
    initializationComplete = false;

    logger.info('Services shutdown complete');
  } catch (error) {
    logError('Error during service shutdown:', error);
  }
}

/**
 * Get service manager status
 */
export function getServiceManagerStatus(): { initialized: boolean; services: string[] } {
  return {
    initialized: initializationComplete,
    services: services ? Object.keys(services) : []
  };
}

// Re-export for backward compatibility
export const serviceManager = {
  initializeServices,
  getServices,
  shutdownServices,
  getServiceManagerStatus
};