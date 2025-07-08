# Handler Factory Pattern - Usage Guide

## Overview

The Handler Factory Pattern implementation significantly reduces code duplication in IPC handler registration. This guide demonstrates how to use the new system.

## Key Components

### 1. **HandlerFactory** (Base Factory)
- Provides standardized CRUD handler creation
- Handles validation, error handling, and logging automatically
- Supports custom handlers with consistent patterns

### 2. **EnhancedHandlerFactory** (Advanced Features)
- Adds middleware support (logging, validation, rate limiting)
- Performance monitoring and metrics
- Caching capabilities
- Bulk registration

### 3. **HandlerRegistry** (Dynamic Registration)
- Automatic handler discovery and registration
- Configuration-based registration
- Statistics and monitoring

## Migration Examples

### Before: Manual Handler Implementation (195 lines)
```typescript
// Old reminderHandlers.ts - Manual implementation
export function registerReminderHandlers(ipcMain: IpcMain, services: Services): string[] {
  const registeredEvents: string[] = [];
  const reminderService = new ReminderService(services.db);

  // Manual create handler with repetitive error handling
  ipcMain.handle(REMINDER_EVENTS.CREATE, async (event, data) => {
    try {
      if (!validateReminderCreate(data)) {
        throw new Error('Invalid reminder data');
      }
      logger.debug('Creating reminder', { data });
      const result = await reminderService.create(data);
      return result;
    } catch (error) {
      logger.error('Failed to create reminder', { error, data });
      throw error;
    }
  });
  registeredEvents.push(REMINDER_EVENTS.CREATE);

  // Repeat similar pattern for update, delete, getById, getAll...
  // Total: ~195 lines of repetitive code
}
```

### After: Factory Pattern Implementation (137 lines - 30% reduction)
```typescript
// New reminderHandlers.ts - Factory pattern
export function registerReminderHandlers(ipcMain: IpcMain, services: Services): string[] {
  const reminderService = new ReminderService(services.db);
  
  const reminderConfig: EntityConfig = {
    entityName: 'Reminder',
    eventPrefix: 'reminder',
    requiredCreateFields: ['contact_id', 'remind_at'],
    validateCreate: validateReminderCreate,
    validateUpdate: validateReminderUpdate
  };

  // Register all CRUD handlers with one call
  const registeredEvents = HandlerFactory.createCrudHandlers(
    ipcMain,
    reminderService,
    reminderConfig
  );

  // Add custom handlers using factory
  const customEvents = [
    HandlerFactory.createCustomHandler(
      ipcMain,
      REMINDER_EVENTS.GET_UPCOMING,
      (limit?: number) => reminderService.getUpcoming(limit),
      {
        context: 'Reminder Handler',
        operation: 'Get Upcoming Reminders'
      }
    ),
    HandlerFactory.createCustomHandler(
      ipcMain,
      REMINDER_EVENTS.GET_BY_CONTACT_ID,
      (contactId: string) => reminderService.getByContactId(contactId),
      {
        context: 'Reminder Handler',
        operation: 'Get Reminders by Contact ID',
        requiredParams: ['contactId']
      }
    )
  ];

  registeredEvents.push(...customEvents);
  return registeredEvents;
}
```

## Using Enhanced Features

### 1. Middleware Support
```typescript
const config: EnhancedEntityConfig = {
  entityName: 'Contact',
  eventPrefix: 'contact',
  service: contactService,
  middleware: [
    // Built-in middleware
    EnhancedHandlerFactory.middleware.logging,
    EnhancedHandlerFactory.middleware.validation(['email', 'first_name']),
    EnhancedHandlerFactory.middleware.rateLimit(100, 60000), // 100 req/min
    
    // Custom middleware
    async (context, next) => {
      console.log(`Processing ${context.eventName}`);
      const result = await next();
      console.log(`Completed in ${Date.now() - context.startTime}ms`);
      return result;
    }
  ]
};

EnhancedHandlerFactory.registerEntityHandlers(ipcMain, config);
```

### 2. Performance Monitoring
```typescript
const config: EnhancedEntityConfig = {
  entityName: 'ContactIntelligence',
  eventPrefix: 'intelligence',
  enableMetrics: true,
  enableCaching: true,
  cacheTTL: 300000, // 5 minutes
  customHandlers: [
    {
      eventName: 'intelligence:findDuplicates',
      handler: (contactId?: string) => intelligenceService.findDuplicates(contactId),
      description: 'Find duplicate contacts'
    }
  ]
};

// Register with metrics
const result = EnhancedHandlerFactory.registerEntityHandlers(ipcMain, config);

// Later, get performance stats
const metrics = EnhancedHandlerFactory.getPerformanceMetrics();
console.log(metrics);
// Output: { 'ContactIntelligence:Find duplicate contacts': { count: 42, avgTime: 235, ... } }
```

### 3. Bulk Registration with Registry
```typescript
// In your main initialization
import { HandlerRegistry } from './handlers/HandlerRegistry';

async function initializeHandlers(ipcMain: IpcMain, services: Services) {
  // Register all handlers with one call
  const results = await HandlerRegistry.registerAll(ipcMain, services, {
    // Enable/disable specific handlers
    contact: true,
    organization: true,
    reminder: true,
    user: {
      // Custom configuration for user handlers
      enableCaching: true,
      cacheTTL: 600000,
      middleware: [EnhancedHandlerFactory.middleware.logging]
    },
    contactIntelligence: {
      enableMetrics: true,
      middleware: [
        EnhancedHandlerFactory.middleware.rateLimit(10, 60000)
      ]
    },
    // Disable unused handlers
    note: false
  });

  console.log(`Registered ${results.totalHandlers} handlers in ${results.registrationTime}ms`);
}
```

## Best Practices

### 1. Use Configuration Objects
```typescript
// Define reusable configurations
const ENTITY_CONFIGS = {
  contact: {
    entityName: 'Contact',
    eventPrefix: 'contact',
    requiredCreateFields: ['first_name'],
    enableMetrics: true
  },
  organization: {
    entityName: 'Organization', 
    eventPrefix: 'organization',
    requiredCreateFields: ['name'],
    enableMetrics: true
  }
};
```

### 2. Validation Functions
```typescript
// Centralize validation logic
const validators = {
  validateEmail: (data: any) => {
    return data.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email);
  },
  
  validatePhone: (data: any) => {
    return data.phone && /^\+?[\d\s-()]+$/.test(data.phone);
  }
};

// Use in configuration
const config: EntityConfig = {
  validateCreate: (data) => validators.validateEmail(data) && data.first_name,
  validateUpdate: (data) => Object.keys(data).length > 0
};
```

### 3. Custom Handler Patterns
```typescript
// Group related custom handlers
const contactMethodHandlers: CustomHandlerConfig[] = [
  {
    eventName: 'contact:addMethod',
    handler: (id, method) => contactService.addContactMethod(id, method),
    requiredParams: ['id', 'method'],
    description: 'Add contact method'
  },
  {
    eventName: 'contact:removeMethod',
    handler: (id, methodId) => contactService.removeContactMethod(id, methodId),
    requiredParams: ['id', 'methodId'],
    description: 'Remove contact method'
  }
];
```

## Benefits Achieved

### 1. **Code Reduction**
- **30-50% less code** in handler files
- Eliminated repetitive try-catch blocks
- Standardized error handling and logging

### 2. **Consistency**
- All handlers follow the same pattern
- Consistent validation and error responses
- Unified logging format

### 3. **Maintainability**
- Changes to handler behavior in one place
- Easy to add new features (caching, metrics)
- Clear separation of concerns

### 4. **Performance**
- Built-in performance monitoring
- Optional caching layer
- Efficient bulk registration

### 5. **Developer Experience**
- Less boilerplate to write
- Clear, declarative configuration
- Built-in middleware for common tasks

## Migration Checklist

- [x] Update `reminderHandlers.ts` to use HandlerFactory
- [ ] Migrate remaining manual handlers
- [ ] Implement EnhancedHandlerFactory for performance-critical handlers
- [ ] Add middleware for authentication/authorization
- [ ] Enable metrics for production monitoring
- [ ] Document custom validation functions
- [ ] Create handler registration tests

## Next Steps

1. **Immediate**: Migrate all manual handlers to use HandlerFactory
2. **Short-term**: Implement caching for frequently-accessed data
3. **Long-term**: Add comprehensive middleware for security, monitoring, and analytics