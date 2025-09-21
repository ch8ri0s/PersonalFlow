/**
 * DI-Powered Service Manager
 * 
 * Replaces the manual service management in serviceManager.ts with a proper
 * Dependency Injection container. Provides the same interface for backward
 * compatibility while offering much better architecture underneath.
 */

import { DIContainer } from './DIContainer';
import { ServiceRegistry } from './ServiceRegistry';
import { Services } from '../../types/services';
import { logger } from '../../utils/logger';
import { sendProgressUpdate } from '../../electron/appSetup';
import { showErrorDialog } from '../../electron/windowManager';
import { ensureDatabaseConsistency } from '../../utils/ensureDatabaseConsistency';
import { initPerformanceMonitor } from '../../utils/initializationPerformance';
import { getInitializationConfig, InitializationConfig } from '../../config/initializationConfig';
import { ServiceInitializationStrategies, InitializationContext } from './ServiceInitializationStrategies';
import { DependencyResolver } from './DependencyResolver';
import { ServiceCompatibilityLayer } from './ServiceCompatibilityLayer';
import { ServicePerformanceMonitor } from './ServicePerformanceMonitor';
import { ServiceHealthMonitor } from './ServiceHealthMonitor';

// Import setTimeout for proper global scope usage
const { setTimeout } = global;

export interface DIServiceManagerConfig {
  enableBackgroundInitialization: boolean;
  initializationTimeout: number;
  maxParallelInitialization: number;
  enableServiceMetrics: boolean;
  enableParallelInitialization: boolean;
  coreServicesParallelLimit: number;
  essentialServicesParallelLimit: number;
  backgroundServicesParallelLimit: number;
}

// Legacy config interface for backward compatibility
export interface LegacyDIServiceManagerConfig {
  enableBackgroundInitialization?: boolean;
  initializationTimeout?: number;
  maxParallelInitialization?: number;
  enableServiceMetrics?: boolean;
}

export class DIServiceManager {
  private container: DIContainer;
  private registry: ServiceRegistry;
  private services: Partial<Services> = {};
  private isInitializing = false;
  private initializationComplete = false;
  private backgroundInitPromise: Promise<void> | null = null;

  private config: InitializationConfig;
  private initStrategies: ServiceInitializationStrategies;
  private dependencyResolver: DependencyResolver;
  private compatibilityLayer: ServiceCompatibilityLayer;
  private performanceMonitor: ServicePerformanceMonitor;
  private healthMonitor: ServiceHealthMonitor;

    constructor(config?: Partial<LegacyDIServiceManagerConfig>) {
    // Get the base configuration
    this.config = getInitializationConfig();
    
    // Apply legacy config overrides if provided
    if (config) {
      this.config = {
        ...this.config,
        enableBackgroundInitialization: config.enableBackgroundInitialization ?? this.config.enableBackgroundInitialization,
        initializationTimeout: config.initializationTimeout ?? this.config.initializationTimeout,
        maxConcurrentServices: config.maxParallelInitialization ?? this.config.maxConcurrentServices,
        enablePerformanceMonitoring: config.enableServiceMetrics ?? this.config.enablePerformanceMonitoring,
      };
    }

    // Create DI container and registry
    this.container = new DIContainer({
      enableCircularDependencyDetection: true,
      enableServiceMetrics: this.config.enablePerformanceMonitoring,
      initializationTimeout: this.config.initializationTimeout,
      gracefulShutdown: true
    });
    
    this.registry = new ServiceRegistry(this.container);
    
    // Initialize helper components
    this.dependencyResolver = new DependencyResolver(this.registry);
    this.compatibilityLayer = new ServiceCompatibilityLayer(this.services);
    this.performanceMonitor = new ServicePerformanceMonitor();
    this.healthMonitor = new ServiceHealthMonitor(this.services);
    
    // Create initialization context
    const initContext: InitializationContext = {
      container: this.container,
      registry: this.registry,
      services: this.services,
      config: this.config,
      dependencyResolver: this.dependencyResolver
    };
    
    this.initStrategies = new ServiceInitializationStrategies(initContext);
    
    logger.info('DI Service Manager initialized with parallel optimization', { 
      config: this.config,
      parallelEnabled: this.config.enableParallelInitialization,
      coreLimit: this.config.coreServicesParallelLimit,
      essentialLimit: this.config.essentialServicesParallelLimit,
      backgroundLimit: this.config.backgroundServicesParallelLimit
    });
  }

  /**
   * Initialize all services using dependency injection
   */
  async initializeServices(): Promise<boolean> {
    // Prevent concurrent initialization
    if (this.isInitializing) {
      logger.warn('Service initialization already in progress, waiting...');
      while (this.isInitializing && !this.initializationComplete) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return this.initializationComplete;
    }

    // If already initialized, return success
    if (this.initializationComplete) {
      logger.info('Services already initialized');
      return true;
    }

    this.isInitializing = true;
    const startTime = Date.now();

    // Start performance monitoring
    initPerformanceMonitor.startMonitoring();
    this.performanceMonitor.startInitializationMonitoring();

    try {
      // Pre-initialization checks
      this.progress(5, 'Checking database consistency');
      if (!(await ensureDatabaseConsistency())) {
        throw new Error('Database consistency check failed');
      }

      // Register all services in the DI container
      this.progress(10, 'Registering services');
      await this.registry.registerAllServices();

      // Initialize core services with parallel optimization
      this.progress(20, 'Initializing core services');
      await this.initStrategies.initializeCoreServices();

      // Initialize essential business services with parallel optimization
      this.progress(50, 'Initializing business services');
      await this.initStrategies.initializeEssentialServices();

      // Create services object for backward compatibility
      this.progress(70, 'Finalizing service setup');
      await this.compatibilityLayer.createServicesObject();

      this.progress(90, 'Services ready');
      this.initializationComplete = true;

      // End performance monitoring and log summary
      const performanceSummary = initPerformanceMonitor.endMonitoring();
      const initTime = Date.now() - startTime;
      
      logger.info(`🚀 Core services initialized in ${initTime}ms - UI can start!`, {
        parallelEfficiency: `${performanceSummary.parallelEfficiency.toFixed(1)}%`,
        totalDuration: `${performanceSummary.totalDuration}ms`
      });

      // Start background initialization if enabled
      if (this.config.enableBackgroundInitialization) {
        this.progress(95, 'Starting background services');
        this.backgroundInitPromise = this.initStrategies.initializeBackgroundServices();
      }

      // Start health monitoring
      this.healthMonitor.startMonitoring(30000); // Check every 30 seconds

      // Enable circuit breakers for critical services
      this.healthMonitor.enableCircuitBreaker('db', { failureThreshold: 3 });
      this.healthMonitor.enableCircuitBreaker('settingsService', { failureThreshold: 5 });

      // Log performance summary
      this.performanceMonitor.logPerformanceSummary();

      return true;
    } catch (error) {
      const err = error as Error;
      logger.error('Critical service initialization failed', { error: err });
      
      showErrorDialog(
        'Fatal Application Error',
        `A critical service failed to initialize: ${err.message}. The application cannot continue.`
      );
      
      this.initializationComplete = false;
      return false;
    } finally {
      this.isInitializing = false;
    }
  }






  /**
   * Get all initialized services (backward compatibility)
   */
  getServices(): Services {
    return this.compatibilityLayer.getServices();
  }

  /**
   * Get a specific service by name
   */
  async getService<T>(serviceId: string): Promise<T | null> {
    try {
      return await this.container.resolve<T>(serviceId);
    } catch (error) {
      logger.warn(`Failed to resolve service ${serviceId}`, { error });
      return null;
    }
  }

  /**
   * Check if a service is available
   */
  hasService(serviceId: string): boolean {
    return this.container.isRegistered(serviceId);
  }

  /**
   * Wait for background initialization to complete
   */
  async waitForBackgroundInitialization(): Promise<void> {
    if (this.backgroundInitPromise) {
      await this.backgroundInitPromise;
    }
  }

  /**
   * Gracefully shutdown all services
   */
  async shutdown(): Promise<boolean> {
    logger.info('Shutting down DI Service Manager...');
    
    try {
      // Wait for background initialization to complete first
      if (this.backgroundInitPromise) {
        await this.backgroundInitPromise;
      }

      // Stop health monitoring
      this.healthMonitor.stopMonitoring();

      // Shutdown container (handles proper dependency order)
      await this.container.shutdown();

      // Reset state
      this.services = {};
      this.initializationComplete = false;
      this.isInitializing = false;
      this.backgroundInitPromise = null;

      logger.info('DI Service Manager shutdown completed');
      return true;
    } catch (error) {
      logger.error('Error during DI Service Manager shutdown', { error });
      return false;
    }
  }

  /**
   * Get service manager statistics
   */
  getStats() {
    return {
      container: this.container.getStats(),
      registry: this.registry.getStats(),
      initialized: this.initializationComplete,
      backgroundComplete: !this.backgroundInitPromise,
      services: this.compatibilityLayer.getServiceStats(),
      performance: this.performanceMonitor.generateInitializationSummary(),
      health: this.healthMonitor.getSystemHealth(),
      serviceHealth: this.healthMonitor.getAllServiceHealth()
    };
  }

  /**
   * Get specific service for compatibility (used by legacy ServiceManager)
   */
  getServiceByName(serviceName: string): any {
    return this.compatibilityLayer.getServiceByName(serviceName);
  }

  /**
   * Get contact workflow orchestrator (compatibility method)
   */
  getContactWorkflowOrchestrator() {
    return this.compatibilityLayer.getContactWorkflowOrchestrator();
  }

  /**
   * Progress helper for initialization
   */
  private progress(percent: number, message: string): void {
    sendProgressUpdate('init-progress', percent, message);
  }

  /**
   * Get the underlying DI container (for advanced usage)
   */
  getContainer(): DIContainer {
    return this.container;
  }

  /**
   * Get the service registry (for advanced usage)
   */
  getRegistry(): ServiceRegistry {
    return this.registry;
  }



}

// Create and export default instance
export const diServiceManager = new DIServiceManager();

export default DIServiceManager;