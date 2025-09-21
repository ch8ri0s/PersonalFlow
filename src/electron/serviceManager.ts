/**
 * Service Manager - DI Container Implementation
 * 
 * This is the new version using the DI container system.
 * It maintains the exact same API as the old serviceManager.ts
 * for complete backward compatibility.
 */

// import { app } from 'electron'; // Commented out - not used in DI version
import { logger, logError } from '../utils/logger';
import { showErrorDialog } from './windowManager';
import { Services } from '../types/services';

// Import the new DI system
import {
  initializeServices as diInitializeServices,
  getServices as diGetServices,
  shutdownServices as diShutdownServices,
  serviceManager as diServiceManager,
  ServiceManager as DIServiceManager,
  DI
} from '../services/di/DICompatibilityLayer';

// Initialization state management (for backward compatibility)
let isInitializing = false;
let initializationComplete = false;

// Progress helper for initialization (for backward compatibility)
// const progress = (percent: number, message: string) =>
//   sendProgressUpdate('init-progress', percent, message);

/**
 * Initialize all services using the DI container
 * Maintains the exact same signature as the old function
 */
export async function initializeServices(): Promise<boolean> {
  // Prevent concurrent initialization
  if (isInitializing) {
    logger.warn('Service initialization already in progress, waiting...');
    // Wait for current initialization to complete
    while (isInitializing) {
      await new Promise((resolve) => global.setTimeout(resolve, 100));
    }
    return initializationComplete;
  }

  // If already initialized, return success
  if (initializationComplete) {
    logger.info('Services already initialized');
    return true;
  }

  isInitializing = true;

  try {
    // Use the DI container for initialization
    const success = await diInitializeServices();
    
    if (success) {
      initializationComplete = true;
      logger.info('Services initialization completed via DI container');
      
      // Start background initialization after a short delay  
      global.setTimeout(() => {
        initializeBackgroundServices().catch(() => {
          logger.error('Background service initialization failed');
        });
      }, 3000); // Allow UI to fully load first
    } else {
      initializationComplete = false;
      showErrorDialog(
        'Fatal Application Error',
        'Critical services failed to initialize. The application cannot continue.'
      );
    }
    
    return success;
  } catch (error) {
    const err = error as Error;
    logError(
      'A critical service failed to initialize. The application cannot continue.',
      err,
      { fatal: true }
    );
    showErrorDialog(
      'Fatal Application Error',
      `A critical service failed to initialize: ${err.message}. The application cannot continue.`
    );
    initializationComplete = false;
    return false;
  } finally {
    isInitializing = false;
  }
}

/**
 * Initialize heavy/optional services in the background after UI is ready
 * This is handled by the DI container but we keep the function for compatibility
 */
async function initializeBackgroundServices(): Promise<void> {
  logger.info('🔄 Background services initialization handled by DI container');
  
  // The DI container already handles background initialization
  // This function is kept for backward compatibility
  await DI.waitForBackgroundServices();
  
  logger.info('🎉 Background service initialization completed!');
}

/**
 * Gracefully shut down all registered services
 * Maintains the exact same signature as the old function
 */
export async function shutdownServices(): Promise<boolean> {
  logger.info('Shutting down services...');

  const allShutdown = await diShutdownServices();

  if (allShutdown) {
    logger.info('All services shut down gracefully.');
  } else {
    logger.warn('Some services did not shut down gracefully.');
  }

  // Reset initialization flags
  initializationComplete = false;
  isInitializing = false;

  return allShutdown;
}

/**
 * Provides access to all initialized services
 * Maintains the exact same signature as the old function
 */
export function getServices(): Services {
  return diGetServices();
}

/**
 * Checks if all services are ready and initialized
 */
export function isServicesReady(): boolean {
  return initializationComplete && !isInitializing;
}

/**
 * Gets detailed service status for debugging
 */
export function getServiceStatus(): {
  ready: boolean;
  initializing: boolean;
  initializationComplete: boolean;
  availableServices: string[];
  unavailableServices: string[];
  totalServices: number;
  coreServicesReady: boolean;
} {
  const services = diGetServices();
  const allServiceKeys = Object.keys(services);
  const availableServices = allServiceKeys.filter(
    (key) => services[key as keyof Services] !== null
  );
  const unavailableServices = allServiceKeys.filter(
    (key) => services[key as keyof Services] === null
  );
  
  // Define core services that are essential for basic functionality
  const coreServices = ['db', 'settingsService', 'userService', 'secureStorageService'];
  const coreServicesReady = coreServices.every(service => 
    availableServices.includes(service)
  );
  
  return {
    ready: isServicesReady(),
    initializing: isInitializing,
    initializationComplete,
    availableServices,
    unavailableServices,
    totalServices: allServiceKeys.length,
    coreServicesReady
  };
}

/**
 * Service manager object for backward compatibility
 */
export const serviceManager = diServiceManager;

/**
 * Compatibility wrapper for legacy tests expecting a class-based ServiceManager
 * Maintains the exact same API as the old class
 */
export class ServiceManager extends DIServiceManager {
  // The DIServiceManager already implements all required methods
  // This class exists purely for type compatibility
}

export default ServiceManager;

// CommonJS compatibility for Vitest environments that use CJS interop
declare const module: any;
if (typeof module !== 'undefined' && module?.exports) {
  try {
    interface CommonJSExport {
      ServiceManager: typeof ServiceManager;
      default: typeof ServiceManager;
      __esModule: boolean;
    }
    
    const cjs: CommonJSExport = { 
      ServiceManager,
      default: ServiceManager,
      __esModule: true
    };
    
    // Check if module.exports is writable before assigning
    const descriptor = Object.getOwnPropertyDescriptor(module, 'exports');
    if (descriptor?.writable !== false) {
      module.exports = cjs;
    }
  } catch {
    // Ignore CommonJS compatibility errors in ESM environments
  }
}

/**
 * Advanced DI features (optional - for gradual migration)
 * 
 * These can be used by new code to take advantage of DI features
 * while old code continues to work unchanged
 */
export const DIHelpers = {
  /**
   * Get a service asynchronously from the DI container
   */
  async getService<T>(serviceId: string): Promise<T | null> {
    return DI.getService<T>(serviceId);
  },

  /**
   * Check if a service is available
   */
  hasService(serviceId: string): boolean {
    return DI.hasService(serviceId);
  },

  /**
   * Get container statistics for debugging
   */
  getStats() {
    return DI.getStats();
  },

  /**
   * Wait for all background services to be ready
   */
  async waitForAllServices(): Promise<void> {
    return DI.waitForBackgroundServices();
  }
};