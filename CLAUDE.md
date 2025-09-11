# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 🎯 Product Vision

PersonalFlow is a **privacy-focused desktop CRM** for professionals who value data sovereignty while maintaining productivity. Built with **local-first architecture**, it stores all data on the user's device with optional, selective cloud integrations.

**Core Value**: Privacy by design + AI-enhanced relationship intelligence + streamlined professional workflows

**Target Users**: Privacy-conscious professionals, sales professionals, founders, regulated industry professionals

→ **Complete Product Vision**: See [`/docs/00-vision/`](/docs/00-vision/) and [`/docs/03-user-stories/00-overview.md`](/docs/03-user-stories/00-overview.md)

## 📚 Architecture & Specifications

### System Architecture
- **Electron-based desktop CRM** with React renderer + Node.js main process
- **Local-first SQLite storage** with AES-256 encryption
- **Service-oriented architecture** with dependency injection (DIContainer)
- **6-step streamlined contact workflow** with AI-powered deduplication

→ **Complete Architecture**: See [`/docs/04-specification/README.md`](/docs/04-specification/README.md)  
→ **Service Architecture**: See [`/docs/04-specification/01-service-architecture.md`](/docs/04-specification/01-service-architecture.md)  
→ **Data Architecture**: See [`/docs/04-specification/02-data-architecture.md`](/docs/04-specification/02-data-architecture.md)

### Implementation Guides
- **Streamlined Contact Workflow**: [`/docs/05-implementation/streamlined-contact-workflow-architecture.md`](/docs/05-implementation/streamlined-contact-workflow-architecture.md)
- **Contact Deduplication System**: [`/docs/05-implementation/contact-deduplication-system.md`](/docs/05-implementation/contact-deduplication-system.md)
- **Dependency Injection Pattern**: [`/docs/05-implementation/dependency-injection-pattern.md`](/docs/05-implementation/dependency-injection-pattern.md)
- **Component Patterns**: [`/docs/05-implementation/component-patterns.md`](/docs/05-implementation/component-patterns.md)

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

### Environment Setup
```bash
./scripts/setup-dev-env.sh     # Initialize development environment
./scripts/validate-secrets.js  # Validate environment configuration
```

## ⚡ Essential Development Patterns

### Core Service Pattern
```typescript
// All services extend BaseService or DatabaseService
export class MyService extends DatabaseService {
  async performOperation(data: any): Promise<ServiceResult<T>> {
    try {
      const result = await this.businessLogic(data);
      return ServiceResultBuilder.success(result);
    } catch (error) {
      return ServiceResultBuilder.error(error);
    }
  }
}
```

### IPC Handler Pattern
```typescript
// Use UnifiedHandlerFactory for consistent handlers
import { UnifiedHandlerFactory } from '../../utils/UnifiedHandlerFactory';

registeredEvents.push(
  UnifiedHandlerFactory.createHandler(
    ipcMain,
    'entity:operation',
    async (event, data) => {
      const result = await service.operation(data);
      return result; // ServiceResult format
    },
    { validation: schema, rateLimiting: true }
  )
);
```

### Error Handling Pattern
```typescript
// Use createSuccessResult and createErrorResult
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';

// Success case
return createSuccessResult(data, 'Optional success message');

// Error case with proper code
return createErrorResult(error, IpcErrorCode.VALIDATION_ERROR, 'Context');
```

### Testing Pattern (Vitest)
```typescript
import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('MyService', () => {
  let service: MyService;
  let mockDatabase: ReturnType<typeof vi.mocked<DatabaseService>>;
  
  beforeEach(() => {
    mockDatabase = createMockDatabase();
    service = new MyService(mockDatabase);
  });
  
  it('should handle success case', async () => {
    const result = await service.operation(validData);
    expect(result.success).toBe(true);
  });
});
```

### **TDD Rule: No UI Component Mocking**
**Follow TDD (Test-Driven Development) principles without mocking UI components.** Test components through actual rendering and user interactions rather than mocking their behavior. This ensures tests validate real component functionality and user experience.

## 🚀 Key Workflows

### 6-Step Contact Creation Process
1. **Contact modal entry** (user input)
2. **Check deduplication** (vector + fuzzy matching)  
3. **Merge decision** (below threshold → proceed, above threshold → manual merge)
4. **Auto-company extraction** (background service)
5. **Company confirmation** (if found) or skip (if none)
6. **Contact created** (toaster notification)

**Employment Relationship Management**: When company changes, old company becomes "previous employment" with historical tracking.

→ **Complete Workflow Details**: See [`/docs/05-implementation/streamlined-contact-workflow-architecture.md`](/docs/05-implementation/streamlined-contact-workflow-architecture.md)

### Performance Patterns

**✅ Good - Smart Background Processing:**
```typescript
// Non-blocking, only processes new embeddings
setTimeout(async () => {
  const contacts = await contactService.getAll();
  void EmbeddingCoordinator.backfillThrottled(contacts);
}, 2000);
```

**✅ Good - Throttled Batch Processing:**
```typescript
// Process in small batches with delays
const BATCH_SIZE = 2;
const DELAY_BETWEEN_BATCHES = 1000;
for (let i = 0; i < items.length; i += BATCH_SIZE) {
  await Promise.all(batch.map(item => processItem(item)));
  await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_BATCHES));
}
```

## 🔧 Development Guidelines

### Service Development
1. **Extend BaseService/DatabaseService** for proper lifecycle management
2. **Use ServiceResult pattern** for consistent error handling
3. **Follow dependency order** in `serviceManager.ts`
4. **Implement graceful degradation** for optional services
5. **Add comprehensive tests** with Vitest

### Database & Migrations
- **All schema changes** must use the migration system (`src/database/migrations/`)
- **Always implement** both `up` and `down` functions
- **Use proper indexing** for performance with large datasets

### Security & Storage
- **Layered credential storage**: System keychain → Encrypted store → Biometric auth
- **Environment-specific secret management**: Separate credentials for dev/prod environments
- **Never log sensitive data** (credentials, personal info)
- **Validate all IPC inputs** with proper error handling
- **Use channel whitelisting** in preload scripts

#### Secret Management
**Environment Configuration Files:**
```
.env.example                 # Template with placeholder values (committed)
.env.development.local       # Development secrets (NOT committed)
.env.production.local        # Production secrets (NOT committed)
```

**Setup Commands:**
```bash
./scripts/setup-dev-env.sh   # Initialize development environment
./scripts/validate-secrets.js # Validate environment configuration
```

**Security Rules:**
- **Never commit actual secrets** to the repository
- **Use separate credentials** for development and production
- **Validate environment files** are properly ignored by git
- **Rotate credentials** immediately if accidentally exposed

### Performance
- **Background processing** for heavy operations (AI, company extraction)
- **Throttled batch processing** to prevent UI blocking
- **Smart caching** with TTL and invalidation strategies
- **Memory cleanup** in service shutdown methods

→ **Complete Implementation Guide**: See [`/docs/04-specification/03-implementation-guide.md`](/docs/04-specification/03-implementation-guide.md)

## 💡 Company Intelligence Features

PersonalFlow's **privacy-first company intelligence** differentiates it from traditional CRMs:

### Core Capabilities
- **🔍 Automatic Company Extraction**: LLM-powered extraction from contact data
- **📈 Company Growth Tracking**: Monitor size changes and expansion over time
- **🏢 Industry Classification**: Automatic tagging and categorization
- **💼 Employment History**: Track career progression across companies
- **🎯 Key Contact Identification**: Identify decision-makers and influencers
- **🕸️ Network Analysis**: Relationship strength and influence patterns

### Privacy-Compliant Processing
- **🏠 Local Processing**: All analysis happens locally when possible
- **🔒 Transparent AI Usage**: Clear indicators for cloud LLM usage
- **⚙️ User Control**: Granular control over data processing
- **📋 Audit Trail**: Complete logging of AI activities

→ **Complete Company Intelligence Specs**: See [`/docs/03-user-stories/05-company-intelligence-features.md`](/docs/03-user-stories/05-company-intelligence-features.md)

## 🗂️ Project Structure & Navigation

### Key Directories
- **`/src/services/`**: Business logic services with dependency injection
- **`/src/electron/handlers/`**: IPC handlers for renderer-main communication  
- **`/src/renderer/`**: React UI components and frontend logic
- **`/src/database/`**: SQLite schema and migration system
- **`/tests/`**: Vitest unit/integration tests + Playwright E2E tests
- **`/docs/`**: Comprehensive project documentation

### Documentation Navigation
- **📋 Project Vision**: [`/docs/00-vision/`](/docs/00-vision/)
- **👥 User Stories**: [`/docs/03-user-stories/`](/docs/03-user-stories/)
- **🏗️ Architecture Specs**: [`/docs/04-specification/`](/docs/04-specification/)
- **⚡ Implementation Guides**: [`/docs/05-implementation/`](/docs/05-implementation/)

## 🎓 Learning & Quick Reference

**Runtime Logs**: Accessible in `/.logs/` directory  
**Database Location**: Stored in Application Support folder  
**Service Initialization Order**: Core → Business → Intelligence → Integration → Utility

### Quick Troubleshooting
- **Service not available**: Check dependency order in `serviceManager.ts`
- **IPC handler errors**: Verify channel registration in preload script
- **Database issues**: Check migrations and connection pooling
- **Performance issues**: Review background processing and caching strategies
- **Testing failures**: Ensure Vitest mocking with `vi.mock()` syntax

### Essential Files to Know
- **`serviceManager.ts`**: Service initialization and dependency management
- **`ipcErrorHandler.ts`**: Consistent error handling utilities
- **`UnifiedHandlerFactory.ts`**: IPC handler creation with middleware
- **`StreamlinedContactWorkflow.ts`**: 6-step contact creation process
- **Database migrations**: `src/database/migrations/`

---

**For comprehensive documentation, always reference the `/docs/` directory first, then use this file for quick patterns and immediate guidance.**