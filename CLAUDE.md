# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# important-instruction-reminders
Do what has been asked; nothing more, nothing less.
NEVER create files unless they're absolutely necessary for achieving your goal.
ALWAYS prefer editing an existing file to creating a new one.
NEVER proactively create documentation files (*.md) or README files. Only create documentation files if explicitly requested by the User.

## Code Quality Rules

### **MANDATORY: TypeScript and Lint Validation**
**All new file modifications MUST pass TypeScript checking and linting before being committed.**

The pre-commit hook automatically enforces:
- `npm run typecheck:main` - TypeScript checking for main process
- `npm run typecheck:renderer` - TypeScript checking for renderer  
- ESLint with auto-fix and validation

**Before creating or modifying any TypeScript files:**
1. Run `npm run typecheck` to verify TypeScript compliance
2. Run `npm run lint` to check and fix linting issues
3. Fix all errors before proceeding with the commit

The existing pre-commit hook at `.git/hooks/pre-commit` will automatically enforce these rules.

## Development Commands

### Core Development
```bash
npm run dev                    # Start Electron development with hot reload
npm run dev:debug              # Debug mode with separate processes
npm run dev:build-run          # Build then run (for testing production builds)
```

### Building
```bash
npm run build                  # Full production build with code signing
npm run build:mac              # Build for macOS only
npm run build:win              # Build for Windows only
npm run build:electron         # Build Electron parts only (no packaging)
```

### Testing
```bash
npm test                       # Run all tests
npm run test:unit              # Unit tests only (services, utils)
npm run test:integration       # Integration tests only
npm run test:services          # Service layer tests only
npm run test:renderer          # React component tests only
npm run test:watch             # Watch mode for development
npm run test:coverage          # Generate coverage report
npm run test:e2e               # End-to-end tests with Playwright
```

### Code Quality
```bash
npm run typecheck              # TypeScript type checking
npm run lint                   # ESLint with --max-warnings=0
npm run format                 # Prettier formatting
```

### Database Operations
```bash
npm run migration:create <name>   # Create new database migration
npm run migration:up              # Run pending migrations
npm run migration:down            # Revert last migration
npm run migration:pending         # List pending migrations
npm run migration:executed        # List executed migrations
```

### Native Dependencies
```bash
npm run rebuild-electron       # Rebuild for Electron (Node.js 18)
npm run rebuild-node          # Rebuild for current Node.js (for tests)
npm run rebuild-all           # Rebuild for both environments
npm run check-versions        # Check Node.js version compatibility
```

## Architecture Overview

PersonalFlow is an Electron-based privacy-focused CRM with the following key architectural components:

### Core Structure
- **Electron Main Process** (`src/main/`, `src/electron/`): Application lifecycle, IPC handlers, service orchestration
- **React Renderer** (`src/renderer/`): UI components, React application
- **Services Layer** (`src/services/`): Business logic, data access, external integrations
- **Database Layer** (`src/database/`): SQLite with migrations, schema management

### Service Architecture
The application follows a hierarchical service-oriented architecture with dependency injection:

**Architecture Patterns:**
- **Hierarchical Services**: All services extend `BaseService` or `DatabaseService`
- **Dependency Injection**: DIContainer with automatic dependency resolution
- **Service Lifecycle**: Proper initialization, shutdown, and error handling
- **Graceful Degradation**: Optional services fail without breaking core functionality

**Core Services:**
- `DatabaseService`: SQLite connection and query management
- `SettingsService`: Application configuration
- `UserService`/`OrganizationService`: User and organization management
- `ContactService`: Core contact management with AI enhancement

**Intelligence Services:**
- `AIService`: LLM integration (local + external APIs)
- `TransformersService`: Local ML model management (Transformers.js/ONNX)
- `KnowledgeGraphService`: Entity relationships and graph analysis
- `ContactIntelligenceService`: AI-powered contact insights
- `RelationshipIntelligenceService`: Network analysis

**Integration Services:**
- `GmailService`: Gmail API integration with modular architecture
  - `GmailAuthenticationService`: OAuth2 and credential management
  - `GmailApiService`: Gmail API operations
  - `GmailCalendarService`: Calendar integration
  - `GmailContactSuggestionService`: Contact suggestion generation
  - `GmailSyncService`: Contact synchronization
  - `GmailFeedbackService`: User feedback and blacklist management
- `SyncService`: Data synchronization
- `BiometricAuthenticationService`: Secure credential storage

**Utility Services:**
- `PerformanceMonitoringService`: Application performance tracking
- `AnalyticsService`/`PostHogAnalyticsService`: Usage analytics
- `OpikService`: LLM observability and monitoring

### Gmail Service Architecture
The Gmail integration uses a modular design with separate services:
- `GmailAuthenticationService`: OAuth2 and credential management
- `GmailApiService`: Gmail API operations
- `GmailCalendarService`: Calendar integration
- `GmailContactSuggestionService`: Contact suggestion generation
- `GmailSyncService`: Contact synchronization
- `GmailFeedbackService`: User feedback and blacklist management

### Service Manager Pattern
Services are initialized through `serviceManager.ts` with dependency injection using DIContainer:

**Initialization Phases:**
1. **Core Services** (Database, Settings, User) - Synchronous initialization
2. **Essential Business Services** (Contact, AI, Knowledge Graph) - Required for UI
3. **Background Services** (Heavy integrations, ML models) - Async, non-blocking
4. **Service Enhancement** - Update services as dependencies become available

**DI Container Features:**
- Automatic dependency resolution and circular dependency detection
- Service lifecycle management (initialize/shutdown)
- Fallback mechanisms for optional services
- Health monitoring and graceful degradation

Biometric authentication is configured for credential services after initialization.

### Data Flow
1. **UI Actions**: React components trigger IPC calls
2. **IPC Handlers**: Electron main process handlers (`src/electron/handlers/`) route to services
3. **Service Layer**: Business logic with database transactions
4. **Database**: SQLite with encrypted storage
5. **External APIs**: Gmail API, LinkedIn, AI services

### Key Patterns & Methodologies

#### Error Handling Factory Pattern
The application implements a sophisticated error handling system with standardized patterns:

**ServiceResult Pattern:**
- All service methods return `ServiceResult<T>` objects with consistent structure
- Standardized success/error states with proper typing
- Integrated logging and error tracking

**IPC Error Handling:**
```typescript
// Use createSuccessResult and createErrorResult from ipcErrorHandler
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';

// Success case
return createSuccessResult(data, 'Optional success message');

// Error case with proper code
return createErrorResult(error, IpcErrorCode.VALIDATION_ERROR, 'Context');
```

**ServiceResultBuilder Utility:**
```typescript
// Fluent API for building results
ServiceResultBuilder.success(data);
ServiceResultBuilder.error('Error message');
ServiceResultBuilder.transform(result, transformer);
```

#### IPC Handler Registration System
Multi-layered handler registration with automatic discovery:

**Unified Handler Factory:**
- Centralized factory for CRUD and custom handlers
- Built-in middleware support (logging, validation, rate limiting)
- Schema validation with Zod integration
- Automatic error handling and response formatting
- ServiceResult pattern for consistent responses

**Dynamic Handler Registry:**
```typescript
// Automatic handler discovery and registration
await HandlerRegistry.registerAll(ipcMain, services, {
  contact: true,  // Enable with defaults
  reminder: {     // Custom configuration
    entityName: 'Reminder',
    eventPrefix: 'reminder',
    requiredCreateFields: ['contact_id', 'remind_at'],
    enableMetrics: true,
    middleware: [logging, validation]
  }
});
```

**Handler Registration Pattern:**
```typescript
// Handler registration with dependency validation
{
  name: 'gmail',
  register: () => {
    if (!services.gmailService) {
      logger.warn('Gmail service not available, skipping handlers');
      return [];
    }
    return registerGmailHandlers(ipcMain, services);
  },
  requires: ['gmailService'], // Explicit service dependencies
}
```

**PreloadScript Security:**
- Whitelist-based IPC channel validation
- Type-safe API exposure with proper channel mapping
- Security-first approach with explicit channel registration

#### Service Initialization Patterns

**Dependency Injection Container:**
```typescript
// Service manager with proper dependency ordering
const services: Services = {
  db: null,
  settingsService: null,
  // ... other services
};

// Ordered initialization with dependency resolution
1. Core services (Database, Settings, User)
2. Business logic services (Contact, AI, Knowledge Graph)  
3. Integration services (Gmail, LinkedIn)
4. Cross-cutting services (Analytics, Performance)
```

**Strategy Pattern Implementation:**
```typescript
// Deduplication service with multiple strategies
class ContactDeduplicationService {
  private strategies: IDeduplicationStrategy[] = [];
  
  // Initialize strategies in priority order
  initializeStrategies() {
    if (this.vectorStoreService) {
      this.strategies.push(new VectorEmbeddingStrategy(...));
    }
    this.strategies.push(new FuzzyMatchingStrategy());
  }
  
  // Use best available strategy
  async checkForDuplicates(contactData) {
    for (const strategy of sortedStrategies) {
      if (strategy.isAvailable()) {
        return await strategy.checkForDuplicates(...);
      }
    }
  }
}
```

**Service Health Monitoring:**
- Graceful degradation when optional services fail
- Comprehensive logging for service initialization states
- Biometric authentication configuration after service startup

#### Advanced Architectural Patterns

**Streamlined Contact Workflow:**
```typescript
// Streamlined workflow with background processing
export class StreamlinedContactWorkflow {
  async processContact(data: StreamlinedContactData, options: WorkflowOptions): Promise<WorkflowResult>
  async processContactBackground(data: StreamlinedContactData, options: WorkflowOptions): Promise<WorkflowResult>
}

// Processing phases:
// 1. Validation → 2. Vectorization for dedup → 3. Merge if required → 4. Company extraction → 5. KG storage
```

**Component Composition Patterns:**
- **Container-Presentation Pattern**: Separate data logic from UI rendering
- **Custom Hook Pattern**: Extract complex logic into reusable hooks
- **Compound Component Pattern**: Tightly related sub-components with flexible composition
- **Component Size Guidelines**: Max 500 lines per component, 100 lines per function, 10 props max

**Observer Pattern for Cross-Service Communication:**
- Event-driven architecture for service interactions
- Decoupled service communication through event system
- Analytics and monitoring integration through observers

**Factory Method for Service Creation:**
- Dynamic service instantiation based on availability
- Fallback mechanisms for optional dependencies
- Plugin-like architecture for extensible services

#### Security Patterns
- **Layered Security**: System keychain → Encrypted storage → Biometric auth
- **Encryption at Rest**: AES-256 encryption for sensitive data
- **IPC Security**: Channel whitelisting and parameter validation
- **Credential Management**: Secure storage with biometric verification

#### Testing Patterns
- **Dependency Injection**: Easy mocking and testing isolation with DIContainer
- **Service Factories**: Consistent test service creation with proper lifecycle management
- **Integration Testing**: End-to-end workflow validation with IPC handler testing
- **Component Testing**: React components with jsdom environment using Vitest
- **Hook Testing**: Custom React hooks testing with `renderHook` from React Testing Library

#### Performance Patterns
- **Lazy Loading**: Deferred service initialization for faster startup
- **Caching Strategies**: TTL-based caching with automatic invalidation
- **Rate Limiting**: Built-into IPC handlers for API protection
- **Resource Management**: Automatic cleanup and memory management
- **Background Processing**: Deferred heavy operations until after UI loads
- **Throttled Batch Processing**: Process large datasets in small batches with delays

**Background Processing Example:**
```typescript
// ❌ Bad - Heavy operation blocks startup and recomputes everything
const contacts = await contactService.getAll();
await EmbeddingCoordinator.backfill(contacts); // Blocks for minutes, recomputes all

// ✅ Good - Smart deferred processing with existence checks
setTimeout(async () => {
  const contacts = await contactService.getAll();
  void EmbeddingCoordinator.backfillThrottled(contacts); // Non-blocking, only new embeddings
}, 2000);
```

**Smart Caching Pattern:**
```typescript
// Check if processing is needed before doing expensive operations
static async backfillThrottled(contacts: any[]): Promise<void> {
  // Get existing embeddings to avoid recomputation
  const existingEmbeddings = new Set(await vectorStore.getEmbeddedContactIds());
  const contactsNeedingEmbeddings = contacts.filter(contact => 
    !existingEmbeddings.has(String(contact.id))
  );

  if (contactsNeedingEmbeddings.length === 0) {
    logger.info('All contacts already have embeddings, skipping backfill');
    return;
  }
  
  // Only process what's actually needed
  for (const contact of contactsNeedingEmbeddings) {
    await processContact(contact);
  }
}
```

**Incremental Processing Pattern:**
```typescript
// Generate embeddings for new contacts automatically
async createContact(data: ContactData): Promise<Contact> {
  const contact = await this.contactService.create(data);
  
  // Async embedding generation - doesn't block the response
  this.generateEmbeddingsForContact(contact).catch(error => {
    logger.debug('Failed to generate embeddings (non-fatal)', { contactId: contact.id, error });
  });
  
  return contact;
}
```

**Throttled Processing Example:**
```typescript
static async backfillThrottled(items: any[]): Promise<void> {
  const BATCH_SIZE = 2;
  const DELAY_BETWEEN_BATCHES = 1000;
  
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);
    await Promise.all(batch.map(item => processItem(item)));
    
    // Prevent blocking with delays between batches
    if (i + BATCH_SIZE < items.length) {
      await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_BATCHES));
    }
  }
}
```

### Testing Architecture
PersonalFlow uses **Vitest** as the primary testing framework, providing fast, modern testing with native ESM support.

**Testing Framework Stack:**
- **Unit & Integration Tests**: Vitest with React Testing Library
- **Component Tests**: React components with jsdom environment 
- **E2E Tests**: Playwright for full application workflows
- **Mocking**: Vitest's built-in mocking (`vi.mock`, `vi.fn`)
- **Coverage**: Native Vitest coverage with c8
- **UI**: Vitest UI for interactive test debugging

**Test Types & Structure:**
- **Unit Tests**: Service and utility layer testing (`*.test.ts`)
- **Integration Tests**: IPC handler and service integration (`*.integration.test.ts`)
- **Component Tests**: React components (`*.test.tsx`)
- **E2E Tests**: End-to-end workflows (`*.e2e.test.ts`)

**Key Vitest Features Used:**
- Fast test execution with native ESM
- Built-in TypeScript support
- Hot module reloading for test files
- Snapshot testing capabilities
- Concurrent test execution
- Watch mode with intelligent re-running

The application emphasizes privacy with local-first data storage, optional cloud sync, and comprehensive encryption of sensitive data.

## Important Notes

### Database Migrations
All schema changes must use the migration system. Migrations are located in `src/database/migrations/` and use timestamp prefixes. Always implement both `up` and `down` functions.

### Service Initialization Order
Services have dependencies and must be initialized in the correct order via `serviceManager.ts`. Biometric authentication is configured after all services are initialized.

### Secure Storage
Credentials use a layered approach:
1. System keychain (keytar) when available
2. Encrypted electron-store as fallback
3. Biometric authentication when configured

Always ensure credentials persist between application restarts by verifying the secure storage implementation.

## Development Best Practices

### When Adding New Services
1. **Follow Initialization Order**: Add to `serviceManager.ts` in dependency order
2. **Implement ServiceResult Pattern**: All methods should return `ServiceResult<T>`
3. **Add Error Handling**: Use `ipcErrorHandler` utilities for consistent error responses
4. **Register IPC Handlers**: Use `UnifiedHandlerFactory` or `HandlerRegistry` for automatic registration
5. **Update Preload Security**: Add channels to `validChannels` array in preload script

### When Adding New IPC Handlers
1. **Use Factory Methods**: Prefer `UnifiedHandlerFactory.createHandler()` over manual registration
2. **Add Validation**: Use built-in parameter validation and schema validation
3. **Include Middleware**: Add logging, rate limiting, and caching as appropriate
4. **Follow Naming Conventions**: Use `entity:operation` format (e.g., `contact:create`)
5. **Document in Registry**: Add to `HandlerRegistry` default configs for automatic discovery

### Error Handling Guidelines
```typescript
// ✅ Good - Consistent error handling
try {
  const result = await someService.operation(data);
  return createSuccessResult(result);
} catch (error) {
  return createErrorResult(error, IpcErrorCode.INTERNAL_ERROR, 'Operation Context');
}

// ❌ Bad - Inconsistent error responses
try {
  return await someService.operation(data);
} catch (error) {
  throw error; // Unhandled error propagation
}
```

### Service Pattern Guidelines
```typescript
// ✅ Good - Strategy pattern with fallbacks
class MyService {
  private strategies: IStrategy[] = [];
  
  async performOperation(data) {
    for (const strategy of this.strategies) {
      if (strategy.isAvailable()) {
        try {
          return await strategy.execute(data);
        } catch (error) {
          logger.warn(`Strategy ${strategy.getName()} failed`, { error });
          // Continue to next strategy
        }
      }
    }
    throw new Error('No strategies available');
  }
}

// ❌ Bad - Hard dependency without fallbacks
class MyService {
  async performOperation(data) {
    return await this.requiredDependency.execute(data); // Fails if dependency unavailable
  }
}
```

### Testing Pattern Guidelines
```typescript
// ✅ Good - Use service factories for consistent testing with Vitest
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('ContactService', () => {
  let contactService: ContactService;
  let mockDatabase: ReturnType<typeof vi.mocked<DatabaseService>>;
  
  beforeEach(() => {
    mockDatabase = createMockDatabase();
    contactService = new ContactService(mockDatabase);
  });
});

// ✅ Good - Test both success and error cases
it('should handle validation errors correctly', async () => {
  const result = await contactService.create({});
  expect(result.success).toBe(false);
  expect(result.error).toContain('required');
});

// ✅ Good - Use Vitest mocking
const mockFunction = vi.fn().mockResolvedValue({ success: true });
vi.mock('../services/MyService', () => ({
  MyService: vi.fn().mockImplementation(() => ({
    method: mockFunction
  }))
}));
```

### Performance Guidelines
- **Lazy Loading**: Initialize heavy services only when needed
- **Caching**: Use TTL-based caching for expensive operations
- **Rate Limiting**: Apply rate limits to prevent abuse
- **Resource Cleanup**: Always implement proper cleanup in service shutdown methods

### Security Guidelines
- **Input Validation**: Validate all inputs at IPC boundaries
- **Channel Whitelisting**: Only expose necessary IPC channels in preload
- **Credential Security**: Use biometric authentication for sensitive operations
- **Logging Security**: Never log sensitive data (credentials, personal info)

# LEARNING

During doing a task, recognize what information would
help you do the task better and faster next time.
For example where is what in the project and save
them to ai-learnings.md file in the project. Use that
file to do things better and faster
- runtime logs are accessible in /.logs
- database is stored in Application Support folder