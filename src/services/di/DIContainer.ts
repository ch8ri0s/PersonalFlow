/**
 * Dependency Injection Container
 * 
 * A proper DI container to replace the manual service management in serviceManager.ts
 * Features:
 * - Automatic dependency resolution
 * - Lifecycle management (singleton, transient, scoped)
 * - Circular dependency detection
 * - Service registration with metadata
 * - Graceful error handling and fallback mechanisms
 */

import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';

// Service lifecycle types
export enum ServiceLifecycle {
  SINGLETON = 'singleton',
  TRANSIENT = 'transient',
  SCOPED = 'scoped'
}

// Service registration metadata
export interface ServiceRegistration<T = any> {
  id: string;
  factory: ServiceFactory<T>;
  dependencies: string[];
  lifecycle: ServiceLifecycle;
  metadata?: {
    description?: string;
    tags?: string[];
    optional?: boolean;
    fallback?: () => T;
  };
}

// Factory function type for creating services
export type ServiceFactory<T> = (...dependencies: any[]) => T | Promise<T>;

// Container configuration
export interface DIContainerConfig {
  enableCircularDependencyDetection: boolean;
  enableServiceMetrics: boolean;
  initializationTimeout: number;
  gracefulShutdown: boolean;
}

// Service instance metadata
interface ServiceInstance {
  instance: any;
  initialized: boolean;
  initializationPromise?: Promise<void>;
  shutdownPromise?: Promise<void>;
  dependents: Set<string>; // Services that depend on this one
  error?: Error;
}

export class DIContainer {
  private registrations = new Map<string, ServiceRegistration>();
  private instances = new Map<string, ServiceInstance>();
  private scopedInstances = new Map<string, Map<string, any>>();
  private initializationStack: string[] = [];
  private shutdownInProgress = false;

  private config: DIContainerConfig = {
    enableCircularDependencyDetection: true,
    enableServiceMetrics: true,
    initializationTimeout: 30000,
    gracefulShutdown: true
  };

  constructor(config?: Partial<DIContainerConfig>) {
    if (config) {
      this.config = { ...this.config, ...config };
    }
    logger.info('DI Container initialized', { config: this.config });
  }

  /**
   * Register a service in the container
   */
  register<T>(
    id: string,
    factory: ServiceFactory<T>,
    options: {
      dependencies?: string[];
      lifecycle?: ServiceLifecycle;
      metadata?: ServiceRegistration['metadata'];
    } = {}
  ): void {
    if (this.registrations.has(id)) {
      throw new Error(`Service ${id} is already registered`);
    }

    const registration: ServiceRegistration<T> = {
      id,
      factory,
      dependencies: options.dependencies || [],
      lifecycle: options.lifecycle || ServiceLifecycle.SINGLETON,
      metadata: options.metadata
    };

    this.registrations.set(id, registration);
    logger.debug(`Registered service: ${id}`, {
      dependencies: registration.dependencies,
      lifecycle: registration.lifecycle
    });
  }

  /**
   * Register a service as singleton (default)
   */
  singleton<T>(
    id: string,
    factory: ServiceFactory<T>,
    dependencies: string[] = [],
    metadata?: ServiceRegistration['metadata']
  ): void {
    this.register(id, factory, {
      dependencies,
      lifecycle: ServiceLifecycle.SINGLETON,
      metadata
    });
  }

  /**
   * Register a service as transient (new instance each time)
   */
  transient<T>(
    id: string,
    factory: ServiceFactory<T>,
    dependencies: string[] = [],
    metadata?: ServiceRegistration['metadata']
  ): void {
    this.register(id, factory, {
      dependencies,
      lifecycle: ServiceLifecycle.TRANSIENT,
      metadata
    });
  }

  /**
   * Register a service instance directly
   */
  instance<T>(id: string, instance: T, metadata?: ServiceRegistration['metadata']): void {
    this.register(id, () => instance, {
      dependencies: [],
      lifecycle: ServiceLifecycle.SINGLETON,
      metadata
    });

    // Store the instance directly
    this.instances.set(id, {
      instance,
      initialized: true,
      dependents: new Set()
    });
  }

  /**
   * Resolve a service and all its dependencies
   */
  async resolve<T>(id: string, scopeId?: string): Promise<T> {
    if (this.shutdownInProgress) {
      throw new Error('Container is shutting down');
    }

    const registration = this.registrations.get(id);
    if (!registration) {
      throw new Error(`Service ${id} is not registered`);
    }

    // Handle different lifecycles
    switch (registration.lifecycle) {
      case ServiceLifecycle.SINGLETON:
        return this.resolveSingleton<T>(id);

      case ServiceLifecycle.TRANSIENT:
        return this.resolveTransient<T>(id);

      case ServiceLifecycle.SCOPED:
        if (!scopeId) {
          throw new Error(`Scoped service ${id} requires a scope ID`);
        }
        return this.resolveScoped<T>(id, scopeId);

      default:
        throw new Error(`Unknown lifecycle: ${registration.lifecycle}`);
    }
  }

  /**
   * Resolve singleton service
   */
  private async resolveSingleton<T>(id: string): Promise<T> {
    let serviceInstance = this.instances.get(id);

    if (serviceInstance) {
      if (serviceInstance.error) {
        throw serviceInstance.error;
      }

      if (serviceInstance.initialized) {
        return serviceInstance.instance;
      }

      // Wait for initialization if in progress
      if (serviceInstance.initializationPromise) {
        await serviceInstance.initializationPromise;
        return serviceInstance.instance;
      }
    }

    // Create new instance
    if (!serviceInstance) {
      serviceInstance = {
        instance: null,
        initialized: false,
        dependents: new Set()
      };
      this.instances.set(id, serviceInstance);
    }

    // Start initialization
    serviceInstance.initializationPromise = this.createService<T>(id).then((instance) => {
      serviceInstance.instance = instance;
      return undefined; // Return void for the promise
    });
    
    try {
      await serviceInstance.initializationPromise;
      serviceInstance.initialized = true;
      logger.debug(`Service ${id} initialized successfully`);
      return serviceInstance.instance;
    } catch (error) {
      serviceInstance.error = error as Error;
      logger.error(`Failed to initialize service ${id}`, { error });
      
      // Try fallback if available
      const registration = this.registrations.get(id);
      if (registration?.metadata?.fallback) {
        logger.info(`Using fallback for service ${id}`);
        const fallbackInstance = registration.metadata.fallback();
        serviceInstance.instance = fallbackInstance;
        serviceInstance.initialized = true;
        serviceInstance.error = undefined;
        return fallbackInstance;
      }
      
      throw error;
    }
  }

  /**
   * Resolve transient service (always create new instance)
   */
  private async resolveTransient<T>(id: string): Promise<T> {
    return this.createService<T>(id);
  }

  /**
   * Resolve scoped service
   */
  private async resolveScoped<T>(id: string, scopeId: string): Promise<T> {
    if (!this.scopedInstances.has(scopeId)) {
      this.scopedInstances.set(scopeId, new Map());
    }

    const scopedMap = this.scopedInstances.get(scopeId)!;
    
    if (scopedMap.has(id)) {
      return scopedMap.get(id);
    }

    const instance = await this.createService<T>(id);
    scopedMap.set(id, instance);
    return instance;
  }

  /**
   * Create a service instance with dependency injection
   */
  private async createService<T>(id: string): Promise<T> {
    const registration = this.registrations.get(id);
    if (!registration) {
      throw new Error(`Service ${id} is not registered`);
    }

    // Circular dependency detection
    if (this.config.enableCircularDependencyDetection) {
      if (this.initializationStack.includes(id)) {
        const cycle = [...this.initializationStack, id].join(' -> ');
        throw new Error(`Circular dependency detected: ${cycle}`);
      }
    }

    this.initializationStack.push(id);
    logger.debug(`Creating service ${id}`, {
      dependencies: registration.dependencies,
      stackDepth: this.initializationStack.length
    });

    try {
      // Resolve dependencies
      const resolvedDependencies = await Promise.all(
        registration.dependencies.map(async (depId) => {
          try {
            return await this.resolve(depId);
          } catch (error) {
            const depRegistration = this.registrations.get(depId);
            if (depRegistration?.metadata?.optional) {
              logger.warn(`Optional dependency ${depId} failed to resolve for ${id}`, { error });
              return null;
            }
            throw error;
          }
        })
      );

      // Create the service instance
      const instance = await registration.factory(...resolvedDependencies);

      // Initialize service if it has an initialize method
      if (instance && typeof instance === 'object' && 'initialize' in instance) {
        const initMethod = (instance as any).initialize;
        if (typeof initMethod === 'function') {
          logger.debug(`Initializing service ${id}`);
          const initResult = await initMethod.call(instance);
          
          // Handle ServiceResult return type
          if (initResult && typeof initResult === 'object' && 'success' in initResult) {
            if (!initResult.success) {
              throw new Error(`Service ${id} initialization failed: ${initResult.error}`);
            }
          }
        }
      }

      // Track dependents for shutdown ordering
      for (const depId of registration.dependencies) {
        const depInstance = this.instances.get(depId);
        if (depInstance) {
          depInstance.dependents.add(id);
        }
      }

      return instance;
    } finally {
      this.initializationStack.pop();
    }
  }

  /**
   * Get all registered service IDs
   */
  getRegisteredServices(): string[] {
    return Array.from(this.registrations.keys());
  }

  /**
   * Check if a service is registered
   */
  isRegistered(id: string): boolean {
    return this.registrations.has(id);
  }

  /**
   * Get service registration info
   */
  getServiceInfo(id: string): ServiceRegistration | undefined {
    return this.registrations.get(id);
  }

  /**
   * Clear a scope and dispose scoped services
   */
  async clearScope(scopeId: string): Promise<void> {
    const scopedMap = this.scopedInstances.get(scopeId);
    if (!scopedMap) return;

    // Shutdown scoped services
    for (const [serviceId, instance] of scopedMap) {
      if (instance && typeof instance === 'object' && 'shutdown' in instance) {
        try {
          await (instance as any).shutdown();
          logger.debug(`Scoped service ${serviceId} shut down`);
        } catch (error) {
          logger.warn(`Failed to shutdown scoped service ${serviceId}`, { error });
        }
      }
    }

    this.scopedInstances.delete(scopeId);
  }

  /**
   * Gracefully shutdown all services in reverse dependency order
   */
  async shutdown(): Promise<void> {
    if (this.shutdownInProgress) {
      return;
    }

    this.shutdownInProgress = true;
    logger.info('Starting DI Container shutdown');

    try {
      // Clear all scopes first
      const scopeIds = Array.from(this.scopedInstances.keys());
      await Promise.all(scopeIds.map(scopeId => this.clearScope(scopeId)));

      // Shutdown singletons in reverse dependency order
      const shutdownOrder = this.getShutdownOrder();
      
      for (const serviceId of shutdownOrder) {
        const serviceInstance = this.instances.get(serviceId);
        if (!serviceInstance || !serviceInstance.initialized) continue;

        const service = serviceInstance.instance;
        if (service && typeof service === 'object' && 'shutdown' in service) {
          try {
            logger.debug(`Shutting down service ${serviceId}`);
            serviceInstance.shutdownPromise = (service as any).shutdown();
            await serviceInstance.shutdownPromise;
            logger.debug(`Service ${serviceId} shut down successfully`);
          } catch (error) {
            logger.warn(`Failed to shutdown service ${serviceId}`, { error });
          }
        }
      }

      this.instances.clear();
      logger.info('DI Container shutdown completed');
    } catch (error) {
      logger.error('Error during DI Container shutdown', { error });
      throw error;
    }
  }

  /**
   * Get shutdown order (reverse topological sort based on dependencies)
   */
  private getShutdownOrder(): string[] {
    const visited = new Set<string>();
    const order: string[] = [];

    const visit = (serviceId: string) => {
      if (visited.has(serviceId)) return;
      visited.add(serviceId);

      const instance = this.instances.get(serviceId);
      if (instance) {
        // Visit dependents first (they should shutdown before their dependencies)
        for (const dependent of instance.dependents) {
          visit(dependent);
        }
        order.push(serviceId);
      }
    };

    // Visit all initialized services
    for (const serviceId of this.instances.keys()) {
      visit(serviceId);
    }

    return order; // Order is correct: dependents before dependencies
  }

  /**
   * Get container statistics
   */
  getStats(): {
    registeredServices: number;
    initializedSingletons: number;
    scopedServices: number;
    failedServices: number;
  } {
    let failedServices = 0;
    for (const instance of this.instances.values()) {
      if (instance.error) failedServices++;
    }

    return {
      registeredServices: this.registrations.size,
      initializedSingletons: this.instances.size,
      scopedServices: this.scopedInstances.size,
      failedServices
    };
  }
}

// Export a default container instance
export const defaultContainer = new DIContainer();

// Decorator for automatic service registration
export function Injectable(id?: string, dependencies: string[] = []) {
  return function <T extends new (...args: any[]) => any>(constructor: T) {
    const serviceId = id || constructor.name;
    
    // Register the service in the default container
    defaultContainer.singleton(
      serviceId,
      (...deps) => new constructor(...deps),
      dependencies,
      {
        description: `Auto-registered service: ${constructor.name}`,
        tags: ['auto-registered']
      }
    );

    return constructor;
  };
}

// Dependency injection decorator
export function Inject(serviceId: string) {
  return function (target: any, propertyKey: string | symbol | undefined, parameterIndex: number) {
    // This would be implemented with reflect-metadata in a full implementation
    // For now, we'll rely on explicit dependency registration
    logger.debug(`Dependency injection marker for ${serviceId} at parameter ${parameterIndex}`);
  };
}