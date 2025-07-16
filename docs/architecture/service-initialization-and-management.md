# Service Initialization and Management Architecture

## Overview

This document provides a comprehensive guide for implementing, debugging, and managing services in PersonalFlow CRM. It was created after the challenging Gmail service debugging session to prevent similar issues in the future.

## Service Architecture Fundamentals

### 1. Service Base Classes

PersonalFlow uses a hierarchical service architecture:

```typescript
// Base service - All services extend this
export abstract class BaseService {
  protected initialized = false;
  protected serviceName: string;
  protected db?: DatabaseServiceType;
  
  // Common initialization with error handling
  async initialize(): Promise<void>
  protected abstract initializeService(): Promise<void>
}

// For database-dependent services  
export abstract class DatabaseService extends BaseService {
  protected db: DatabaseServiceType; // Required, not optional
}
```

### 2. Service Manager Architecture

The `serviceManager.ts` follows a strict initialization order:

```typescript
const initializationSteps = [
  { name: 'Database Service', percent: 10, init: () => initializeDatabase() },
  { name: 'Settings Service', percent: 20, init: () => initializeSettings() },
  { name: 'User Service', percent: 30, init: () => initializeUser() },
  // ... other core services
  { name: 'Gmail Service', percent: 76, init: () => initializeGmail() },
  // ... optional services
];
```

**Key Principles:**
- **Dependency Order**: Core services first, optional services last
- **Error Isolation**: Optional service failures don't break initialization
- **Progress Tracking**: Each step reports initialization progress

## Implementation Checklist

### Before Creating a New Service

1. **Identify Dependencies**
   - Which services does this depend on?
   - Are they core (required) or optional?
   - What's the initialization order?

2. **Choose Base Class**
   ```typescript
   // If service needs database access
   class MyService extends DatabaseService {
     constructor(db: DatabaseServiceType) {
       super('MyService', db);
     }
   }
   
   // If service is standalone
   class MyService extends BaseService {
     constructor() {
       super('MyService');
     }
   }
   ```

3. **Plan Error Handling**
   - What happens if initialization fails?
   - Should it be retried?
   - Can the app continue without it?

### Service Implementation Pattern

```typescript
export class NewService extends BaseService {
  private dependency1: Dependency1 | null = null;
  private dependency2: Dependency2;

  constructor(dependency2: Dependency2) {
    super('NewService');
    this.dependency2 = dependency2;
  }

  protected async initializeService(): Promise<void> {
    // 1. Initialize dependencies using dynamic imports
    const Dep1Module = await import('./Dependency1Service');
    this.dependency1 = await Dep1Module.default.getInstance();
    
    // 2. Validate required dependencies
    if (!this.dependency2) {
      throw new Error('Dependency2 is required for NewService');
    }
    
    // 3. Initialize internal components
    await this.initializeInternalComponents();
    
    // 4. Test connectivity/functionality
    await this.validateInitialization();
    
    logger.info('NewService initialized successfully');
  }

  // Always check initialization before operations
  async performOperation(): Promise<ServiceResult<any>> {
    await this.ensureInitialized();
    // ... operation logic
  }
}
```

## Common Initialization Pitfalls

### 1. Dynamic Import Issues

**Problem**: `undefined` when importing services
```typescript
// ❌ Wrong - doesn't work with default exports
const { DatabaseService } = await import('./DatabaseService');
const db = await DatabaseService.getInstance(); // undefined

// ✅ Correct - use module.default pattern
const DatabaseServiceModule = await import('./DatabaseService');
const db = await DatabaseServiceModule.default.getInstance();
```

### 2. Constructor Parameter Issues

**Problem**: Missing required parameters in constructors
```typescript
// ❌ Wrong - missing required options
this.secureStorage = new SecureStorage(); // Error: options required

// ✅ Correct - provide required options
this.secureStorage = new SecureStorage({
  service: 'PersonalFlow-Gmail'
});
```

### 3. Array vs Single Parameter Mismatches

**Problem**: Method expects array but receives single value
```typescript
// ❌ Wrong - findContactsByEmail expects array
const contacts = await this.emailMatcher.findContactsByEmail(email);

// ✅ Correct - wrap single values in array
const contacts = await this.emailMatcher.findContactsByEmail([email]);
```

### 4. Service Registration Order

**Problem**: Service not available during handler registration
```typescript
// ❌ Wrong - gmail service might not be initialized yet
{
  name: 'gmail',
  register: () => registerGmailHandlers(ipcMain, services),
  requires: [], // Missing dependency declaration
}

// ✅ Correct - declare dependencies
{
  name: 'gmail', 
  register: () => {
    if (!services.gmailService) {
      logger.error('Gmail service not available');
      return [];
    }
    return registerGmailHandlers(ipcMain, services);
  },
  requires: ['gmailService'], // Explicit dependency
}
```

## Debugging Service Initialization

### 1. Enable Comprehensive Logging

Add detailed logging to service initialization:

```typescript
{ name: 'Gmail Service', percent: 76, init: async () => {
    try {
        logger.info('Initializing Gmail service...');
        
        // Log service availability
        logger.info('Gmail service import check', { 
          hasGmailService: typeof GmailService,
          gmailServiceConstructor: GmailService?.name 
        });
        
        const gmailServiceInstance = new GmailService();
        logger.info('Gmail service instance created', { 
          hasInstance: !!gmailServiceInstance 
        });
        
        await gmailServiceInstance.initialize();
        logger.info('Gmail service initialization completed');
        
        services.gmailService = gmailServiceInstance;
        logger.info('Gmail service assigned to services object', { 
          hasServiceInServices: !!services.gmailService,
          serviceType: typeof services.gmailService,
          serviceName: services.gmailService?.constructor?.name
        });
    } catch (error) {
        // Log full error details
        console.error('Gmail service initialization failed - Full error:', error);
        logger.error('Gmail service initialization failed', { 
          error: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
          name: error instanceof Error ? error.name : 'Unknown',
          cause: error instanceof Error ? (error as any).cause : undefined
        });
        services.gmailService = null;
        logger.warn('Gmail service will not be available');
    }
}}
```

### 2. Validate Service Dependencies

Add dependency validation:

```typescript
// In handler registration
{
  name: 'gmail',
  register: () => {
    logger.info('Attempting to register Gmail handlers', {
      gmailServiceExists: !!services.gmailService,
      gmailServiceType: typeof services.gmailService,
      gmailServiceConstructor: services.gmailService?.constructor?.name,
      allServiceKeys: Object.keys(services).filter(key => 
        services[key as keyof Services] !== null
      )
    });
    
    if (!services.gmailService) {
      logger.error('Gmail service not available during handler registration');
      return [];
    }
    
    const handlers = registerGmailHandlers(ipcMain, services);
    logger.info('Gmail handlers registration completed', { 
      handlerCount: handlers.length 
    });
    return handlers;
  },
  requires: ['gmailService'],
}
```

### 3. Test Service Isolation

Create isolated tests for service initialization:

```typescript
// Test individual service initialization
describe('Service Initialization', () => {
  it('should initialize Gmail service with all dependencies', async () => {
    const mockDb = createMockDatabase();
    const gmailService = new GmailService();
    
    // Test each initialization step
    await expect(gmailService.initialize()).resolves.not.toThrow();
    expect(gmailService.isInitialized()).toBe(true);
  });
});
```

## Service Management Best Practices

### 1. Graceful Degradation

Optional services should fail gracefully:

```typescript
// Service manager - don't throw for optional services
{ name: 'Gmail Service', percent: 76, init: async () => {
    try {
        // ... initialization
        services.gmailService = gmailServiceInstance;
    } catch (error) {
        logger.error('Gmail service failed to initialize', { error });
        services.gmailService = null; // Set to null, don't throw
        // App continues without Gmail functionality
    }
}}
```

### 2. Service Health Checks

Implement health checks for critical services:

```typescript
export class HealthCheckService {
  async checkServiceHealth(): Promise<ServiceHealthReport> {
    const health = {
      database: await this.checkDatabaseHealth(),
      gmail: await this.checkGmailHealth(),
      // ... other services
    };
    
    return health;
  }
  
  private async checkGmailHealth(): Promise<ServiceHealth> {
    if (!services.gmailService) {
      return { status: 'unavailable', message: 'Service not initialized' };
    }
    
    try {
      await services.gmailService.getConnectionStatus();
      return { status: 'healthy' };
    } catch (error) {
      return { status: 'unhealthy', error: error.message };
    }
  }
}
```

### 3. Service Restart Capability

Allow services to be restarted without full app restart:

```typescript
export class ServiceManager {
  async restartService(serviceName: string): Promise<boolean> {
    const service = services[serviceName];
    if (!service) return false;
    
    try {
      await service.shutdown();
      await service.initialize();
      logger.info(`Service ${serviceName} restarted successfully`);
      return true;
    } catch (error) {
      logger.error(`Failed to restart service ${serviceName}`, { error });
      return false;
    }
  }
}
```

## Handler Registration Architecture

### 1. Handler Registration Pattern

```typescript
export const handlerRegistrations = [
  {
    name: 'core',
    register: () => registerCoreHandlers(ipcMain, services),
    requires: ['database', 'settings'], // Core dependencies
  },
  {
    name: 'gmail',
    register: () => {
      // Always check service availability
      if (!services.gmailService) {
        logger.warn('Gmail service not available, skipping handlers');
        return [];
      }
      return registerGmailHandlers(ipcMain, services);
    },
    requires: ['gmailService'], // Service dependencies
  }
];
```

### 2. Handler Validation

Validate that all required services are available:

```typescript
function validateHandlerRequirements(
  registration: HandlerRegistration,
  services: Services
): boolean {
  for (const requirement of registration.requires) {
    if (!services[requirement]) {
      logger.error(`Handler ${registration.name} requires ${requirement} but it's not available`);
      return false;
    }
  }
  return true;
}
```

## Troubleshooting Guide

### Service Won't Initialize

1. **Check Dependencies**: Are all required services initialized first?
2. **Check Constructor**: Are all required parameters provided?
3. **Check Imports**: Are dynamic imports using correct syntax?
4. **Check Environment**: Are environment variables/configs available?

### Handler Not Registered

1. **Check Service Availability**: Is the service in the services object?
2. **Check Registration Order**: Are dependencies initialized first?
3. **Check Handler Requirements**: Are all required services listed?
4. **Check Error Logs**: Did service initialization fail silently?

### Service Fails at Runtime

1. **Check Initialization**: Is `ensureInitialized()` called before operations?
2. **Check Dependencies**: Did a dependency service shut down?
3. **Check Connection**: For external services, is connectivity still available?
4. **Check Rate Limits**: Are external APIs being rate limited?

## Example: Complete Service Implementation

```typescript
// 1. Service definition with proper error handling
export class ExampleService extends BaseService {
  private dependency: DependencyService;
  private externalClient: ExternalClient | null = null;

  constructor(dependency: DependencyService) {
    super('ExampleService');
    this.dependency = dependency;
  }

  protected async initializeService(): Promise<void> {
    // Validate dependencies
    if (!this.dependency) {
      throw new Error('DependencyService is required');
    }

    // Initialize external connections
    this.externalClient = new ExternalClient({
      apiKey: process.env.EXTERNAL_API_KEY
    });

    // Test connectivity
    await this.externalClient.ping();
    
    logger.info('ExampleService initialized successfully');
  }

  async performOperation(data: any): Promise<ServiceResult<any>> {
    await this.ensureInitialized();
    
    if (!this.externalClient) {
      return { success: false, error: 'External client not available' };
    }

    try {
      const result = await this.externalClient.process(data);
      return { success: true, data: result };
    } catch (error) {
      logger.error('ExampleService operation failed', { error });
      return { success: false, error: error.message };
    }
  }
}

// 2. Service manager registration
{ name: 'Example Service', percent: 85, init: async () => {
    try {
      const dependencyService = services.dependencyService;
      if (!dependencyService) {
        throw new Error('DependencyService required for ExampleService');
      }

      const exampleService = new ExampleService(dependencyService);
      await exampleService.initialize();
      services.exampleService = exampleService;
      
      logger.info('ExampleService initialized and registered');
    } catch (error) {
      logger.error('ExampleService initialization failed', { error });
      services.exampleService = null;
    }
}}

// 3. Handler registration
{
  name: 'example',
  register: () => {
    if (!services.exampleService) {
      logger.warn('ExampleService not available, skipping handlers');
      return [];
    }
    return registerExampleHandlers(ipcMain, services);
  },
  requires: ['exampleService'],
}
```

## Conclusion

Following this architecture guide will help prevent the initialization and debugging issues we experienced with the Gmail service. Key takeaways:

1. **Always validate dependencies** before using them
2. **Use proper error handling** and logging throughout initialization
3. **Follow the dynamic import patterns** correctly
4. **Declare service dependencies** explicitly in handler registrations
5. **Implement graceful degradation** for optional services
6. **Add comprehensive logging** for debugging future issues

This document should be referenced whenever implementing new services or debugging initialization issues.