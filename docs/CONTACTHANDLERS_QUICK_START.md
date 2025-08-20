# ContactHandlers Migration - Quick Start Guide

## Ready to Begin? Start Here! 🚀

This guide provides the exact code snippets you need to start the ContactHandlers migration immediately.

## Step 1: Create the Rate Limiting Middleware (15 minutes)

**Add this code after line 36 in `contactHandlers.ts`:**

```typescript
// Rate limiting middleware integration for UnifiedHandlerFactory
import { MiddlewareContext } from './UnifiedHandlerFactory';

const createContactRateLimitMiddleware = (limitType: string) => {
  return async (context: MiddlewareContext, next: () => Promise<any>) => {
    const rateLimitResult = rateLimiterManager.checkLimit(limitType, { userId: 'default' });
    
    if (!rateLimitResult.allowed) {
      const errorMessage = `Rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds.`;
      rateLimiterManager.recordResult(limitType, { userId: 'default' }, false);
      throw new Error(errorMessage);
    }

    try {
      const result = await next();
      rateLimiterManager.recordResult(limitType, { userId: 'default' }, true);
      return result;
    } catch (error) {
      rateLimiterManager.recordResult(limitType, { userId: 'default' }, false);
      throw error;
    }
  };
};

// Create specific middleware instances
const contactCreationRateLimit = createContactRateLimitMiddleware('contact_creation');
const contactOperationsRateLimit = createContactRateLimitMiddleware('contact_operations');
const contactDeletionRateLimit = createContactRateLimitMiddleware('contact_deletion');
```

## Step 2: Create Enhanced CRUD Handler Function (30 minutes)

**Add this function before the `registerContactHandlers` function (around line 250):**

```typescript
function createEnhancedContactCrudHandlers(
  ipcMain: IpcMain, 
  service: ExtendedContactService, 
  config: EntityConfig
): string[] {
  const events = {
    CREATE: `${config.eventPrefix}:create`,
    UPDATE: `${config.eventPrefix}:update`,
    DELETE: `${config.eventPrefix}:delete`,
    GET_BY_ID: `${config.eventPrefix}:getById`,
    GET_ALL: `${config.eventPrefix}:getAll`
  };

  const registeredEvents: string[] = [];

  // Enhanced CREATE with specific rate limiting and transformation
  const createEvent = UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    events.CREATE,
    async (data: any) => {
      // Transform data before validation and creation
      const transformedData = transformContactData(data);
      
      // Enhanced validation
      const validationResult = validateContact(transformedData);
      if (!validationResult.isValid) {
        throw new Error(`Validation failed: ${validationResult.errors.join(', ')}`);
      }
      
      return await service.create(transformedData);
    },
    {
      context: 'Contact Handler',
      operation: 'Create Contact',
      middleware: [
        contactCreationRateLimit,
        UnifiedHandlerFactory.middleware.logging
      ],
      enableMetrics: true
    }
  );
  registeredEvents.push(createEvent);

  // Enhanced UPDATE with different rate limiting
  const updateEvent = UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    events.UPDATE,
    async (id: string, data: any) => {
      if (!validateContactUpdate(data)) {
        throw new Error('Invalid contact update data');
      }
      return await service.update(id, data);
    },
    {
      context: 'Contact Handler',
      operation: 'Update Contact',
      requiredParams: ['id', 'data'],
      middleware: [
        contactOperationsRateLimit,
        UnifiedHandlerFactory.middleware.logging
      ],
      enableMetrics: true
    }
  );
  registeredEvents.push(updateEvent);

  // Enhanced DELETE with stricter rate limiting
  const deleteEvent = UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    events.DELETE,
    async (id: string) => {
      return await service.delete(id);
    },
    {
      context: 'Contact Handler',
      operation: 'Delete Contact',
      requiredParams: ['id'],
      middleware: [
        contactDeletionRateLimit,
        UnifiedHandlerFactory.middleware.logging
      ],
      enableMetrics: true
    }
  );
  registeredEvents.push(deleteEvent);

  // GET_BY_ID handler
  const getByIdEvent = UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    events.GET_BY_ID,
    async (id: string) => {
      const contact = await service.getById(id);
      if (!contact) {
        throw new Error('Contact not found');
      }
      return contact;
    },
    {
      context: 'Contact Handler',
      operation: 'Get Contact By ID',
      requiredParams: ['id'],
      middleware: [UnifiedHandlerFactory.middleware.logging]
    }
  );
  registeredEvents.push(getByIdEvent);

  // GET_ALL handler with rate limiting
  const getAllEvent = UnifiedHandlerFactory.createCustomHandler(
    ipcMain,
    events.GET_ALL,
    async (filters?: any) => {
      return await service.getAll(filters);
    },
    {
      context: 'Contact Handler',
      operation: 'Get All Contacts',
      middleware: [
        contactOperationsRateLimit,
        UnifiedHandlerFactory.middleware.logging
      ],
      enableMetrics: true
    }
  );
  registeredEvents.push(getAllEvent);

  logger.info(`Enhanced Contact CRUD handlers registered:`, registeredEvents);
  return registeredEvents;
}
```

## Step 3: Replace Manual CRUD Handlers (20 minutes)

**1. Find the `registerContactHandlers` function (around line 257)**

**2. COMMENT OUT these sections to start:**
```typescript
// COMMENT OUT: Lines 283-416 (CREATE handler)
/* 
ipcMain.handle(CONTACT_EVENTS.CREATE, withErrorHandling(async (event, data: any) => {
  // ... entire CREATE handler block
}, { 
  context: 'Contact Handler', 
  operation: 'Create Contact' 
}));
registeredEvents.push(CONTACT_EVENTS.CREATE);
*/

// COMMENT OUT: Lines 418-471 (UPDATE handler)
/* 
ipcMain.handle(CONTACT_EVENTS.UPDATE, withErrorHandling(async (event, data: any) => {
  // ... entire UPDATE handler block
}, { 
  context: 'Contact Handler', 
  operation: 'Update Contact' 
}));
registeredEvents.push(CONTACT_EVENTS.UPDATE);
*/

// Continue for DELETE, GET_BY_ID, GET_ALL handlers...
```

**3. ADD this line after the service validation (around line 280):**
```typescript
// Enhanced CRUD operations with operation-specific rate limiting
const crudEvents = createEnhancedContactCrudHandlers(ipcMain, extendedContactService, {
  entityName: 'Contact',
  eventPrefix: 'contact'
});
registeredEvents.push(...crudEvents);
```

## Step 4: Test the Migration (10 minutes)

**1. Run your application and test basic operations:**
- Create a new contact
- Update an existing contact  
- Delete a contact
- Get contact by ID
- Get all contacts

**2. Check the console logs for:**
```
Enhanced Contact CRUD handlers registered: [
  'contact:create',
  'contact:update', 
  'contact:delete',
  'contact:getById',
  'contact:getAll'
]
```

**3. Verify rate limiting still works by creating multiple contacts quickly**

## Quick Verification Commands

Test each operation in your app's dev console:

```javascript
// Test create
window.electronAPI.invoke('contact:create', {
  first_name: 'Test',
  last_name: 'User'
});

// Test get all
window.electronAPI.invoke('contact:getAll');

// Test get by ID (use actual contact ID)
window.electronAPI.invoke('contact:getById', 'your-contact-id');
```

## Next Steps After Step 4 Works

Once basic CRUD operations work with the factory pattern:

1. **Continue with Phase 2**: Migrate import/export and duplicate detection handlers
2. **Remove commented code**: Delete the original manual handlers
3. **Add custom operations**: Follow the implementation guide for remaining handlers

## Troubleshooting

### Common Issues:

**Error: "Cannot find name 'MiddlewareContext'"**
- Solution: Add import: `import { MiddlewareContext } from './UnifiedHandlerFactory';`

**Error: "Rate limiting not working"**
- Solution: Check that `rateLimiterManager.initializePredefinedLimiters()` is called
- Verify rate limit configurations exist for 'contact_creation', 'contact_operations', 'contact_deletion'

**Error: "Handler not responding"**
- Solution: Check browser dev tools Network tab for failed IPC calls
- Verify the correct event names are being used

**Error: "Validation failing"**
- Solution: Check that `transformContactData()` and `validateContact()` functions are accessible
- Verify data format matches expected schema

## Success Indicators

✅ **You're on track when you see:**
- Console logs showing factory handlers registered
- Rate limiting messages in console when testing rapidly
- All CRUD operations working as before
- Metrics being logged for handler performance
- No errors in browser dev tools

❌ **Red flags to watch for:**
- IPC timeout errors
- Missing event handlers
- Rate limiting not triggering
- Data validation errors
- Console errors about missing functions

## Ready to Start?

1. Open `src/electron/handlers/contactHandlers.ts`
2. Follow Step 1 above
3. Test after each step
4. Refer to the detailed implementation guide for Phase 2 & 3

You should see immediate benefits:
- **Cleaner code** with consistent patterns
- **Better error handling** with centralized logging
- **Performance metrics** built-in
- **Maintainable structure** for future enhancements

Good luck with the migration! 🎯
