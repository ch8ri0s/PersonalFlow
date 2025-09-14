# Dependency Injection Container Pattern

## Overview

This document describes the Dependency Injection (DI) container pattern implemented in PersonalFlow to replace manual service management with automatic dependency resolution, proper error handling, and improved maintainability.

## Problem Statement

The original service management approach had several issues:
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Manual dependency wiring with hardcoded service instantiation
- Complex initialization order management done manually
- No circular dependency detection
- Tight coupling between services and serviceManager
- Difficult testing due to hardcoded dependencies
- No graceful error handling or fallback mechanisms

## Solution Architecture

### Core Components

```
src/services/di/
├── DIContainer.ts              # Core DI container with lifecycle management
├── ServiceRegistry.ts          # Centralized service configuration
├── DIServiceManager.ts         # DI-powered service manager
└── DICompatibilityLayer.ts     # Backward compatibility layer
```

## Implementation Pattern

### 1. DIContainer - Core Dependency Resolution

```typescript
// Service lifecycle types
enum ServiceLifecycle {
<<<<<<< HEAD
  SINGLETON = 'singleton',    // Same instance every time
  TRANSIENT = 'transient',    // New instance every time  
  SCOPED = 'scoped'          // Instance per scope
=======
  SINGLETON = 'singleton', // Same instance every time
  TRANSIENT = 'transient', // New instance every time
  SCOPED = 'scoped', // Instance per scope
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
}

// Service registration with metadata
interface ServiceRegistration<T = any> {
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

class DIContainer {
  // Register services with automatic dependency resolution
<<<<<<< HEAD
  singleton<T>(id: string, factory: ServiceFactory<T>, dependencies: string[] = [])
  
  // Resolve services and all dependencies automatically
  async resolve<T>(id: string): Promise<T>
  
  // Graceful shutdown in reverse dependency order
  async shutdown(): Promise<void>
  
  // Circular dependency detection
  private detectCircularDependency(id: string): void
=======
  singleton<T>(
    id: string,
    factory: ServiceFactory<T>,
    dependencies: string[] = []
  );

  // Resolve services and all dependencies automatically
  async resolve<T>(id: string): Promise<T>;

  // Graceful shutdown in reverse dependency order
  async shutdown(): Promise<void>;

  // Circular dependency detection
  private detectCircularDependency(id: string): void;
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
}
```

**Key Features:**
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Automatic dependency injection based on registration order
- Circular dependency detection with clear error messages
- Service lifecycle management (initialize/shutdown)
- Fallback mechanisms for optional services
- Concurrent resolution handling for singletons

### 2. ServiceRegistry - Centralized Configuration

```typescript
// Service categorization for initialization phases
enum ServiceCategory {
<<<<<<< HEAD
  CORE = 'core',           // Database, Settings, User
  BUSINESS = 'business',   // Contact, Company services
  INTEGRATION = 'integration', // Gmail, LinkedIn
  UTILITY = 'utility',     // Analytics, Monitoring
  OPTIONAL = 'optional'    // AI, Vector services
=======
  CORE = 'core', // Database, Settings, User
  BUSINESS = 'business', // Contact, Company services
  INTEGRATION = 'integration', // Gmail, LinkedIn
  UTILITY = 'utility', // Analytics, Monitoring
  OPTIONAL = 'optional', // AI, Vector services
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
}

interface ServiceConfig {
  id: string;
  factory: ServiceFactory<any>;
  dependencies?: string[];
  lifecycle?: ServiceLifecycle;
  optional?: boolean;
  fallback?: () => any;
  backgroundInit?: boolean; // Can be initialized in background
}

class ServiceRegistry {
  // Register services by category with proper configuration
<<<<<<< HEAD
  register(config: ServiceConfig, category: ServiceCategory): void
  
  // Get services for different initialization phases
  getCoreServices(): string[]
  getBackgroundServices(): string[]
  getOptionalServices(): string[]
=======
  register(config: ServiceConfig, category: ServiceCategory): void;

  // Get services for different initialization phases
  getCoreServices(): string[];
  getBackgroundServices(): string[];
  getOptionalServices(): string[];
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
}
```

**Registration Example:**
<<<<<<< HEAD
```typescript
// Core service - must initialize synchronously
registry.register({
  id: 'database',
  factory: async () => {
    const db = await DatabaseService.getInstance();
    await db.initialize();
    return db;
  },
  description: 'Core database service'
}, ServiceCategory.CORE);

// Optional service with fallback
registry.register({
  id: 'aiService',
  factory: (settings, transformers) => new AIService(settings, transformers),
  dependencies: ['settingsService', 'transformersService'],
  optional: true,
  backgroundInit: true,
  fallback: () => new MockAIService()
}, ServiceCategory.OPTIONAL);
=======

```typescript
// Core service - must initialize synchronously
registry.register(
  {
    id: 'database',
    factory: async () => {
      const db = await DatabaseService.getInstance();
      await db.initialize();
      return db;
    },
    description: 'Core database service',
  },
  ServiceCategory.CORE
);

// Optional service with fallback
registry.register(
  {
    id: 'aiService',
    factory: (settings, transformers) => new AIService(settings, transformers),
    dependencies: ['settingsService', 'transformersService'],
    optional: true,
    backgroundInit: true,
    fallback: () => new MockAIService(),
  },
  ServiceCategory.OPTIONAL
);
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
```

### 3. Smart Initialization Strategy

```typescript
class DIServiceManager {
  async initializeServices(): Promise<boolean> {
    // Phase 1: Core Services (synchronous)
    await this.initializeCoreServices();
<<<<<<< HEAD
    
    // Phase 2: Essential Business Services  
    await this.initializeEssentialServices();
    
=======

    // Phase 2: Essential Business Services
    await this.initializeEssentialServices();

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
    // Phase 3: Background Services (async, non-blocking)
    if (this.config.enableBackgroundInitialization) {
      this.initializeBackgroundServices(); // Don't await
    }
<<<<<<< HEAD
    
    // Phase 4: Service Enhancement (as dependencies become available)
    await this.updateDependentServices();
    
=======

    // Phase 4: Service Enhancement (as dependencies become available)
    await this.updateDependentServices();

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
    return true;
  }
}
```

**Initialization Phases:**
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
1. **Core Services** - Database, Settings, User (must complete before UI)
2. **Essential Services** - Business logic needed immediately
3. **Background Services** - Heavy services (AI, Vector, Integrations)
4. **Service Enhancement** - Update services as dependencies become available

### 4. Backward Compatibility Layer

```typescript
// Maintains exact same API as old serviceManager
export async function initializeServices(): Promise<boolean> {
  return diServiceManager.initializeServices();
}

export function getServices(): Services {
  return diServiceManager.getServices();
}

// Class-based compatibility
export class ServiceManager extends DIServiceManager {
  // Inherits all DI functionality while maintaining old API
}
```

## Error Handling Pattern

### 1. Graceful Degradation
<<<<<<< HEAD
```typescript
// Service with fallback mechanism
container.register('aiService', () => {
  if (!hasRequiredConfig()) {
    throw new Error('AI service configuration missing');
  }
  return new AIService();
}, {
  metadata: {
    optional: true,
    fallback: () => new MockAIService() // Used if main service fails
  }
});
```

### 2. Service Health Monitoring
=======

```typescript
// Service with fallback mechanism
container.register(
  'aiService',
  () => {
    if (!hasRequiredConfig()) {
      throw new Error('AI service configuration missing');
    }
    return new AIService();
  },
  {
    metadata: {
      optional: true,
      fallback: () => new MockAIService(), // Used if main service fails
    },
  }
);
```

### 2. Service Health Monitoring

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
```typescript
// Container tracks service health
const stats = container.getStats();
console.log('Failed services:', stats.failedServices);

// Individual service status
const serviceInfo = container.getServiceInfo('aiService');
if (serviceInfo?.error) {
  logger.warn('Service degraded, using fallback', serviceInfo.error);
}
```

### 3. Circular Dependency Detection
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
```typescript
// Automatic detection with clear error messages
container.singleton('serviceA', (b) => new ServiceA(b), ['serviceB']);
container.singleton('serviceB', (a) => new ServiceB(a), ['serviceA']);

// Throws: "Circular dependency detected: serviceA -> serviceB -> serviceA"
await container.resolve('serviceA');
```

## Testing Pattern

### 1. Easy Service Mocking
<<<<<<< HEAD
```typescript
describe('UserService', () => {
  let container: DIContainer;
  
  beforeEach(() => {
    container = new DIContainer();
    
    // Mock dependencies
    container.instance('database', createMockDatabase());
    container.instance('settings', createMockSettings());
    
    // Service under test with real implementation
    container.singleton('userService', (db, settings) => 
      new UserService(db, settings), ['database', 'settings']);
  });
  
=======

```typescript
describe('UserService', () => {
  let container: DIContainer;

  beforeEach(() => {
    container = new DIContainer();

    // Mock dependencies
    container.instance('database', createMockDatabase());
    container.instance('settings', createMockSettings());

    // Service under test with real implementation
    container.singleton(
      'userService',
      (db, settings) => new UserService(db, settings),
      ['database', 'settings']
    );
  });

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
  it('should create user', async () => {
    const userService = await container.resolve('userService');
    // Test with mocked dependencies
  });
});
```

### 2. Integration Testing
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
```typescript
// Test actual service integration
describe('Service Integration', () => {
  it('should initialize all core services', async () => {
    const manager = new DIServiceManager();
    const success = await manager.initializeServices();
<<<<<<< HEAD
    
    expect(success).toBe(true);
    
=======

    expect(success).toBe(true);

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
    const services = manager.getServices();
    expect(services.db).toBeTruthy();
    expect(services.settingsService).toBeTruthy();
    expect(services.contactService).toBeTruthy();
  });
});
```

## Performance Optimizations

### 1. Lazy Loading
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
```typescript
// Services only created when needed
container.singleton('heavyService', () => new HeavyService());

// Not created until first resolution
const service = await container.resolve('heavyService');
```

### 2. Background Initialization
<<<<<<< HEAD
```typescript
// Heavy services don't block startup
registry.register({
  id: 'transformersService',
  factory: () => new TransformersService(),
  backgroundInit: true // Initialize after UI loads
}, ServiceCategory.OPTIONAL);
```

### 3. Parallel Resolution
=======

```typescript
// Heavy services don't block startup
registry.register(
  {
    id: 'transformersService',
    factory: () => new TransformersService(),
    backgroundInit: true, // Initialize after UI loads
  },
  ServiceCategory.OPTIONAL
);
```

### 3. Parallel Resolution

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
```typescript
// Independent services resolve in parallel
const [user, company, settings] = await Promise.all([
  container.resolve('userService'),
<<<<<<< HEAD
  container.resolve('companyService'), 
  container.resolve('settingsService')
=======
  container.resolve('companyService'),
  container.resolve('settingsService'),
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
]);
```

## Migration Benefits

### Before (Manual)
<<<<<<< HEAD
```typescript
// 700+ lines of manual service management
const services = { db: null, settings: null, /* ... */ };
=======

```typescript
// 700+ lines of manual service management
const services = { db: null, settings: null /* ... */ };
>>>>>>> 3b22066 (feat: Add documentation structure and stories)

// Manual dependency wiring
services.db = await DatabaseService.getInstance();
services.settings = new SettingsService(services.db);
services.user = new UserService(services.db, services.settings);

// No error handling, circular dependency detection, or fallbacks
```

### After (DI Container)
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
```typescript
// Automatic dependency resolution
const registry = new ServiceRegistry(container);
await registry.registerAllServices(); // Self-configuring

// Services resolve automatically with all dependencies
const services = await registry.createServicesObject();

// Built-in error handling, circular dependency detection, fallbacks
```

## Key Advantages

1. **Maintainability** - Services define their own dependencies clearly
<<<<<<< HEAD
2. **Testability** - Easy mocking and dependency injection for tests  
=======
2. **Testability** - Easy mocking and dependency injection for tests
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
3. **Reliability** - Circular dependency detection and graceful error handling
4. **Performance** - Smart initialization strategy and background loading
5. **Backward Compatibility** - Existing code continues to work unchanged
6. **Observability** - Built-in service metrics and health monitoring

## Usage Guidelines

### 1. Service Design
<<<<<<< HEAD
- Keep services focused and single-purpose
- Use dependency injection for all external dependencies  
=======

- Keep services focused and single-purpose
- Use dependency injection for all external dependencies
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Implement proper `initialize()` and `shutdown()` methods
- Handle failures gracefully

### 2. Registration Best Practices
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Register services in appropriate categories
- Use descriptive service IDs
- Mark optional services as such
- Provide fallbacks for non-critical services
- Use background initialization for heavy services

### 3. Error Handling
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Always handle service failures gracefully
- Use fallbacks for optional services
- Log initialization issues clearly
- Monitor service health in production

## Implementation Status

✅ **Completed**
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- [x] DIContainer with full lifecycle management
- [x] ServiceRegistry with categorized registration
- [x] DIServiceManager with smart initialization
- [x] DICompatibilityLayer for seamless migration
- [x] Full TypeScript compilation
- [x] Unit tests covering all functionality
- [x] All PersonalFlow services registered and working

**Ready for Production Deployment**

<<<<<<< HEAD
The DI container system is fully implemented and tested, providing a robust foundation for PersonalFlow's service architecture while maintaining 100% backward compatibility.
=======
The DI container system is fully implemented and tested, providing a robust foundation for PersonalFlow's service architecture while maintaining 100% backward compatibility.
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
