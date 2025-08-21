/**
 * Dependency Injection Types for PersonalFlow
 * 
 * Defines the core interfaces and types for the DI container system.
 * Designed to work alongside existing service architecture without breaking changes.
 */

export type ServiceLifecycle = 'essential' | 'core' | 'deferred' | 'optional';

export type ServiceScope = 'singleton' | 'transient';

/**
 * Service registration configuration
 */
export interface ServiceRegistration<T = any> {
  /** Unique identifier for the service */
  name: string;
  
  /** Factory function to create the service instance */
  factory: ServiceFactory<T>;
  
  /** Service lifecycle phase for initialization timing */
  lifecycle: ServiceLifecycle;
  
  /** Service scope (singleton by default) */
  scope?: ServiceScope;
  
  /** Dependencies that must be resolved before this service */
  dependencies?: string[];
  
  /** Whether service initialization failure should halt the app */
  essential?: boolean;
  
  /** Metadata for debugging and monitoring */
  metadata?: {
    description?: string;
    version?: string;
    author?: string;
  };
}

/**
 * Factory function interface for creating service instances
 */
export interface ServiceFactory<T> {
  (container: DIContainer): Promise<T> | T;
}

/**
 * Dependency injection container interface
 */
export interface DIContainer {
  /**
   * Register a service with the container
   */
  register<T>(registration: ServiceRegistration<T>): void;
  
  /**
   * Register multiple services at once
   */
  registerBatch(registrations: ServiceRegistration[]): void;
  
  /**
   * Resolve a service by name
   */
  get<T>(serviceName: string): Promise<T>;
  
  /**
   * Resolve a service synchronously (only for already initialized services)
   */
  getSync<T>(serviceName: string): T | null;
  
  /**
   * Check if a service is registered
   */
  isRegistered(serviceName: string): boolean;
  
  /**
   * Check if a service has been initialized
   */
  isInitialized(serviceName: string): boolean;
  
  /**
   * Initialize services by lifecycle phase
   */
  initializePhase(lifecycle: ServiceLifecycle): Promise<InitializationResult>;
  
  /**
   * Initialize all services in dependency order
   */
  initializeAll(): Promise<InitializationResult>;
  
  /**
   * Get initialization status for all services
   */
  getInitializationStatus(): ServiceInitializationStatus[];
  
  /**
   * Dispose of all services and clean up resources
   */
  dispose(): Promise<void>;
  
  /**
   * Get dependency graph for debugging
   */
  getDependencyGraph(): DependencyGraph;
  
  /**
   * Validate service registrations (detect circular dependencies, etc.)
   */
  validate(): ValidationResult;
}

/**
 * Result of service initialization
 */
export interface InitializationResult {
  success: boolean;
  initializedServices: string[];
  failedServices: ServiceInitializationError[];
  totalTime: number;
  phaseTime: number;
}

/**
 * Service initialization error details
 */
export interface ServiceInitializationError {
  serviceName: string;
  error: Error;
  dependencies: string[];
  lifecycle: ServiceLifecycle;
  essential: boolean;
}

/**
 * Service initialization status
 */
export interface ServiceInitializationStatus {
  name: string;
  lifecycle: ServiceLifecycle;
  status: 'registered' | 'initializing' | 'initialized' | 'failed';
  dependencies: string[];
  initializationTime?: number;
  error?: Error;
}

/**
 * Dependency graph representation
 */
export interface DependencyGraph {
  nodes: Array<{
    name: string;
    lifecycle: ServiceLifecycle;
    essential: boolean;
  }>;
  edges: Array<{
    from: string;
    to: string;
  }>;
}

/**
 * Validation result for service registrations
 */
export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export interface ValidationError {
  type: 'circular_dependency' | 'missing_dependency' | 'invalid_factory';
  message: string;
  services: string[];
}

export interface ValidationWarning {
  type: 'lifecycle_mismatch' | 'performance_concern';
  message: string;
  services: string[];
}

/**
 * Service decorator for marking injectable services
 */
export interface Injectable {
  name: string;
  lifecycle?: ServiceLifecycle;
  dependencies?: string[];
}

/**
 * Progress callback for initialization monitoring
 */
export interface InitializationProgressCallback {
  (phase: ServiceLifecycle, serviceName: string, progress: number, message: string): void;
}

/**
 * DI Container configuration options
 */
export interface DIContainerOptions {
  /** Enable strict validation of service registrations */
  strictValidation?: boolean;
  
  /** Maximum time to wait for service initialization (ms) */
  initializationTimeout?: number;
  
  /** Enable detailed logging of DI operations */
  enableLogging?: boolean;
  
  /** Progress callback for initialization monitoring */
  onProgress?: InitializationProgressCallback;
  
  /** Error handler for non-essential service failures */
  onNonEssentialError?: (error: ServiceInitializationError) => void;
}