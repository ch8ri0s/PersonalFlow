/**
 * Initialization Configuration
 * 
 * Centralized configuration for service initialization performance tuning.
 * Users can modify these settings to optimize startup times for their environment.
 */

export interface InitializationConfig {
  // Parallel initialization settings
  enableParallelInitialization: boolean;
  coreServicesParallelLimit: number;
  essentialServicesParallelLimit: number;
  backgroundServicesParallelLimit: number;
  
  // Performance monitoring
  enablePerformanceMonitoring: boolean;
  logPerformanceMetrics: boolean;
  
  // Timeout settings
  initializationTimeout: number;
  serviceTimeout: number;
  
  // Background initialization
  enableBackgroundInitialization: boolean;
  backgroundInitDelay: number;
  
  // Dependency optimization
  enableDependencyOptimization: boolean;
  maxDependencyDepth: number;
  
  // Error handling
  failFastOnCriticalErrors: boolean;
  retryFailedServices: boolean;
  maxRetries: number;
  
  // Memory management
  enableMemoryOptimization: boolean;
  maxConcurrentServices: number;
}

/**
 * Default configuration optimized for most environments
 */
export const defaultInitializationConfig: InitializationConfig = {
  // Parallel initialization settings
  enableParallelInitialization: true,
  coreServicesParallelLimit: 3,        // Conservative for core services
  essentialServicesParallelLimit: 8,   // Moderate for essential services
  backgroundServicesParallelLimit: 12, // Aggressive for background services
  
  // Performance monitoring
  enablePerformanceMonitoring: true,
  logPerformanceMetrics: true,
  
  // Timeout settings
  initializationTimeout: 30000,        // 30 seconds total
  serviceTimeout: 10000,               // 10 seconds per service
  
  // Background initialization
  enableBackgroundInitialization: true,
  backgroundInitDelay: 2000,           // 2 seconds delay
  
  // Dependency optimization
  enableDependencyOptimization: true,
  maxDependencyDepth: 5,
  
  // Error handling
  failFastOnCriticalErrors: true,
  retryFailedServices: false,          // Disabled for now
  maxRetries: 3,
  
  // Memory management
  enableMemoryOptimization: true,
  maxConcurrentServices: 15,
};

/**
 * High-performance configuration for powerful machines
 */
export const highPerformanceConfig: InitializationConfig = {
  ...defaultInitializationConfig,
  coreServicesParallelLimit: 5,
  essentialServicesParallelLimit: 12,
  backgroundServicesParallelLimit: 20,
  maxConcurrentServices: 25,
  serviceTimeout: 15000,
};

/**
 * Conservative configuration for resource-constrained environments
 */
export const conservativeConfig: InitializationConfig = {
  ...defaultInitializationConfig,
  enableParallelInitialization: false, // Sequential initialization
  coreServicesParallelLimit: 1,
  essentialServicesParallelLimit: 2,
  backgroundServicesParallelLimit: 4,
  maxConcurrentServices: 8,
  serviceTimeout: 5000,
  backgroundInitDelay: 5000,
};

/**
 * Development configuration with detailed logging
 */
export const developmentConfig: InitializationConfig = {
  ...defaultInitializationConfig,
  logPerformanceMetrics: true,
  enablePerformanceMonitoring: true,
  serviceTimeout: 20000, // Longer timeouts for debugging
  initializationTimeout: 60000,
};

/**
 * Production configuration optimized for reliability
 */
export const productionConfig: InitializationConfig = {
  ...defaultInitializationConfig,
  logPerformanceMetrics: false, // Reduce log noise
  enablePerformanceMonitoring: true,
  failFastOnCriticalErrors: true,
  retryFailedServices: false,
  backgroundInitDelay: 1000, // Faster background init
};

/**
 * Get configuration based on environment
 */
export function getInitializationConfig(): InitializationConfig {
  const env = process.env.NODE_ENV || 'development';
  const isProduction = env === 'production';
  const isDevelopment = env === 'development';
  
  // Check for custom configuration override
  const customConfig = process.env.PERSONALFLOW_INIT_CONFIG;
  if (customConfig) {
    try {
      const parsed = JSON.parse(customConfig);
      return { ...defaultInitializationConfig, ...parsed };
    } catch (error) {
      console.warn('Invalid PERSONALFLOW_INIT_CONFIG, using default');
    }
  }
  
  // Environment-based configuration
  if (isProduction) {
    return productionConfig;
  } else if (isDevelopment) {
    return developmentConfig;
  }
  
  // Check system resources for auto-tuning
  const memoryGB = process.memoryUsage?.() ? 
    Math.round(process.memoryUsage().heapTotal / 1024 / 1024 / 1024) : 4;
  
  if (memoryGB >= 16) {
    return highPerformanceConfig;
  } else if (memoryGB <= 4) {
    return conservativeConfig;
  }
  
  return defaultInitializationConfig;
}

/**
 * Validate configuration
 */
export function validateInitializationConfig(config: InitializationConfig): string[] {
  const errors: string[] = [];
  
  if (config.coreServicesParallelLimit < 1) {
    errors.push('coreServicesParallelLimit must be at least 1');
  }
  
  if (config.essentialServicesParallelLimit < 1) {
    errors.push('essentialServicesParallelLimit must be at least 1');
  }
  
  if (config.backgroundServicesParallelLimit < 1) {
    errors.push('backgroundServicesParallelLimit must be at least 1');
  }
  
  if (config.initializationTimeout < 5000) {
    errors.push('initializationTimeout must be at least 5000ms');
  }
  
  if (config.serviceTimeout < 1000) {
    errors.push('serviceTimeout must be at least 1000ms');
  }
  
  if (config.maxRetries < 0) {
    errors.push('maxRetries must be non-negative');
  }
  
  if (config.maxConcurrentServices < 1) {
    errors.push('maxConcurrentServices must be at least 1');
  }
  
  return errors;
}

/**
 * Get configuration summary for logging
 */
export function getConfigSummary(config: InitializationConfig): Record<string, any> {
  return {
    parallelEnabled: config.enableParallelInitialization,
    coreLimit: config.coreServicesParallelLimit,
    essentialLimit: config.essentialServicesParallelLimit,
    backgroundLimit: config.backgroundServicesParallelLimit,
    maxConcurrent: config.maxConcurrentServices,
    timeout: config.initializationTimeout,
    backgroundDelay: config.backgroundInitDelay,
    performanceMonitoring: config.enablePerformanceMonitoring,
  };
}
