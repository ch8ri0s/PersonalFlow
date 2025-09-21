/**
 * Service Initialization Strategies
 *
 * Contains all service initialization logic including parallel and sequential
 * strategies for different service categories (core, essential, background).
 */

import { DIContainer } from './DIContainer';
import { ServiceRegistry, ServiceCategory } from './ServiceRegistry';
import { Services } from '../../types/services';
import { logger } from '../../utils/logger';
import { sendProgressUpdate } from '../../electron/appSetup';
import { initPerformanceMonitor } from '../../utils/initializationPerformance';
import { InitializationConfig } from '../../config/initializationConfig';
import { DependencyResolver } from './DependencyResolver';

// Import setTimeout for proper global scope usage
const { setTimeout } = global;

export interface InitializationContext {
  container: DIContainer;
  registry: ServiceRegistry;
  services: Partial<Services>;
  config: InitializationConfig;
  dependencyResolver: DependencyResolver;
}

export class ServiceInitializationStrategies {
  private context: InitializationContext;

  constructor(context: InitializationContext) {
    this.context = context;
  }

  /**
   * Initialize core services with parallel optimization
   */
  async initializeCoreServices(): Promise<void> {
    const coreServices = this.context.registry.getCoreServices();
    logger.info('🚀 Initializing core services with parallel optimization', {
      services: coreServices,
      parallelLimit: this.context.config.coreServicesParallelLimit,
    });

    if (!this.context.config.enableParallelInitialization) {
      // Fallback to sequential initialization
      await this.initializeServicesSequentially(coreServices, 20, 20, 'core');
      return;
    }

    // Group services by dependency level for parallel initialization
    const dependencyGroups =
      await this.context.dependencyResolver.groupServicesByDependencyLevel(
        coreServices
      );

    for (
      let groupIndex = 0;
      groupIndex < dependencyGroups.length;
      groupIndex++
    ) {
      const group = dependencyGroups[groupIndex];
      const progressStart = 20 + (groupIndex / dependencyGroups.length) * 20;
      const progressRange = 20 / dependencyGroups.length;

      logger.info(
        `🔄 Initializing core services group ${groupIndex + 1}/${dependencyGroups.length}`,
        {
          services: group,
          groupSize: group.length,
        }
      );

      // Initialize services in this group in parallel (with limits)
      await this.initializeServicesInParallel(
        group,
        progressStart,
        progressRange,
        this.context.config.coreServicesParallelLimit,
        'core'
      );
    }
  }

  /**
   * Initialize essential business services with parallel optimization
   */
  async initializeEssentialServices(): Promise<void> {
    const essentialServices = [
      ...this.context.registry.getServicesByCategory(ServiceCategory.BUSINESS),
      ...this.context.registry
        .getServicesByCategory(ServiceCategory.UTILITY)
        .filter(
          (id) => !this.context.registry.getBackgroundServices().includes(id)
        ),
      // Include Integration services that are needed for IPC handlers (backgroundInit: false)
      ...this.context.registry
        .getServicesByCategory(ServiceCategory.INTEGRATION)
        .filter(
          (id) => !this.context.registry.getBackgroundServices().includes(id)
        ),
    ];

    logger.info(
      '🚀 Initializing essential services with parallel optimization',
      {
        services: essentialServices,
        parallelLimit: this.context.config.essentialServicesParallelLimit,
      }
    );

    if (!this.context.config.enableParallelInitialization) {
      // Fallback to sequential initialization
      await this.initializeServicesSequentially(
        essentialServices,
        50,
        15,
        'essential'
      );
      return;
    }

    // Group services by dependency level for parallel initialization
    const dependencyGroups =
      await this.context.dependencyResolver.groupServicesByDependencyLevel(
        essentialServices
      );

    for (
      let groupIndex = 0;
      groupIndex < dependencyGroups.length;
      groupIndex++
    ) {
      const group = dependencyGroups[groupIndex];
      const progressStart = 50 + (groupIndex / dependencyGroups.length) * 15;
      const progressRange = 15 / dependencyGroups.length;

      logger.info(
        `🔄 Initializing essential services group ${groupIndex + 1}/${dependencyGroups.length}`,
        {
          services: group,
          groupSize: group.length,
        }
      );

      // Initialize services in this group in parallel (with higher limits for essential services)
      await this.initializeServicesInParallel(
        group,
        progressStart,
        progressRange,
        this.context.config.essentialServicesParallelLimit,
        'essential'
      );
    }
  }

  /**
   * Initialize background services (non-blocking)
   */
  async initializeBackgroundServices(): Promise<void> {
    const backgroundServices = this.context.registry.getBackgroundServices();
    logger.info('🔄 Starting background initialization of services', {
      services: backgroundServices,
    });

    // Add delay to let UI fully load first
    await new Promise((resolve) => setTimeout(resolve, 2000));

    // Initialize services in batches to avoid overwhelming the system
    const batchSize = this.context.config.backgroundServicesParallelLimit;

    for (let i = 0; i < backgroundServices.length; i += batchSize) {
      const batch = backgroundServices.slice(i, i + batchSize);

      await Promise.allSettled(
        batch.map(async (serviceId) => {
          try {
            logger.info(`🔄 Initializing ${serviceId} in background...`);
            const service = await this.context.container.resolve(serviceId);
            this.context.services[serviceId as keyof Services] = service;
            logger.info(`✅ ${serviceId} initialized in background`);
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            logger.warn(
              `⚠️ Background service ${serviceId} failed to initialize`,
              { error: errorMessage, serviceId }
            );
            this.context.services[serviceId as keyof Services] = null;

            // If it has a fallback, use it
            const config = this.context.registry.getServiceInfo(serviceId);
            if (config?.fallback) {
              try {
                const fallbackService = config.fallback();
                this.context.services[serviceId as keyof Services] = fallbackService;
                logger.info(`✅ ${serviceId} initialized with fallback implementation`);
              } catch (fallbackError) {
                logger.warn(`Failed to initialize fallback for ${serviceId}`, { error: fallbackError });
              }
            }
          }
        })
      );

      // Small delay between batches to keep UI responsive
      if (i + batchSize < backgroundServices.length) {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }

    // Update dependent services that might need these background services
    await this.updateDependentServices();

    logger.info('🎉 Background service initialization completed!');
  }

  /**
   * Update services that might benefit from newly initialized background services
   */
  // eslint-disable-next-line complexity
  private async updateDependentServices(): Promise<void> {
    // Update deduplication service with vector capabilities if available
    if (
      this.context.services.contactDeduplicationService &&
      this.context.services.vectorStoreService &&
      this.context.services.embeddingsService &&
      this.context.services.contactVectorDeduplicationService
    ) {
      try {
        const dedupService = this.context.services
          .contactDeduplicationService as any;
        if (typeof dedupService.updateVectorServices === 'function') {
          dedupService.updateVectorServices(
            this.context.services.vectorStoreService,
            this.context.services.embeddingsService,
            this.context.services.contactVectorDeduplicationService
          );
          logger.info(
            '✅ Enhanced deduplication service with vector capabilities'
          );
        }
      } catch (error) {
        logger.warn('Failed to enhance deduplication service', { error });
      }
    }

    // Update AI service with transformers if available
    if (
      this.context.services.aiService &&
      this.context.services.transformersService
    ) {
      try {
        const aiService = this.context.services.aiService as any;
        if (typeof aiService.updateTransformersService === 'function') {
          aiService.updateTransformersService(
            this.context.services.transformersService
          );
          logger.info(
            '✅ AI Service enhanced with local transformers capability'
          );
        }
      } catch (error) {
        logger.warn('Failed to enhance AI service', { error });
      }
    }
  }

  /**
   * Initialize services in parallel with concurrency limits
   */
  private async initializeServicesInParallel(
    serviceIds: string[],
    progressStart: number,
    progressRange: number,
    maxConcurrency: number,
    serviceType: string
  ): Promise<void> {
    // Record start for performance monitoring
    serviceIds.forEach((serviceId, index) => {
      const config = this.context.registry.getServiceInfo(serviceId);
      initPerformanceMonitor.recordServiceStart(
        serviceId,
        serviceType as 'core' | 'essential' | 'background',
        config?.dependencies || [],
        Math.floor(index / maxConcurrency)
      );
    });

    const results = await Promise.allSettled(
      serviceIds.map(async (serviceId, index) => {
        try {
          const progress =
            progressStart + (index / serviceIds.length) * progressRange;
          this.progress(progress, `Initializing ${serviceId}...`);

          const service = await this.context.container.resolve(serviceId);
          this.context.services[serviceId as keyof Services] = service;

          // Record successful completion
          initPerformanceMonitor.recordServiceComplete(serviceId, true);

          logger.debug(`✅ ${serviceType} service ${serviceId} initialized`);
          return { serviceId, success: true };
        } catch (error) {
          const config = this.context.registry.getServiceInfo(serviceId);
          const errorMessage =
            error instanceof Error ? error.message : String(error);

          // Record failed completion
          initPerformanceMonitor.recordServiceComplete(
            serviceId,
            false,
            errorMessage
          );

          if (config?.optional) {
            logger.warn(
              `⚠️ Optional ${serviceType} service ${serviceId} failed to initialize`,
              { error }
            );
            this.context.services[serviceId as keyof Services] = null;
            return { serviceId, success: false, optional: true };
          } else {
            logger.error(
              `❌ Critical ${serviceType} service ${serviceId} failed to initialize`,
              { error }
            );
            throw error;
          }
        }
      })
    );

    // Check for critical failures
    const criticalFailures = results.filter(
      (result) =>
        result.status === 'rejected' &&
        !this.context.registry.getServiceInfo(
          serviceIds[results.indexOf(result)]
        )?.optional
    );

    if (criticalFailures.length > 0) {
      const failedServices = criticalFailures.map(
        (result) => serviceIds[results.indexOf(result)]
      );
      throw new Error(
        `Critical ${serviceType} services failed to initialize: ${failedServices.join(', ')}`
      );
    }

    logger.info(`✅ All ${serviceType} services initialized successfully`, {
      total: serviceIds.length,
      successful: results.filter((r) => r.status === 'fulfilled').length,
      failed: results.filter((r) => r.status === 'rejected').length,
    });
  }

  /**
   * Initialize services sequentially (fallback method)
   */
  private async initializeServicesSequentially(
    serviceIds: string[],
    progressStart: number,
    progressRange: number,
    serviceType: string
  ): Promise<void> {
    logger.info(`🔄 Initializing ${serviceType} services sequentially`, {
      services: serviceIds,
    });

    for (let i = 0; i < serviceIds.length; i++) {
      const serviceId = serviceIds[i];
      const progress = progressStart + (i / serviceIds.length) * progressRange;

      try {
        this.progress(progress, `Initializing ${serviceId}...`);

        const service = await this.context.container.resolve(serviceId);
        this.context.services[serviceId as keyof Services] = service;

        logger.debug(`✅ ${serviceType} service ${serviceId} initialized`);
      } catch (error) {
        const config = this.context.registry.getServiceInfo(serviceId);
        if (config?.optional) {
          logger.warn(
            `⚠️ Optional ${serviceType} service ${serviceId} failed to initialize`,
            { error }
          );
          this.context.services[serviceId as keyof Services] = null;
        } else {
          logger.error(
            `❌ Critical ${serviceType} service ${serviceId} failed to initialize`,
            { error }
          );
          throw error;
        }
      }
    }
  }

  /**
   * Progress helper for initialization
   */
  private progress(percent: number, message: string): void {
    sendProgressUpdate('init-progress', percent, message);
  }
}
