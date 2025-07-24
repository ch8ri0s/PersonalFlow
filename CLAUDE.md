# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# important-instruction-reminders
Do what has been asked; nothing more, nothing less.
NEVER create files unless they're absolutely necessary for achieving your goal.
ALWAYS prefer editing an existing file to creating a new one.
NEVER proactively create documentation files (*.md) or README files. Only create documentation files if explicitly requested by the User.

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
The application follows a modular service-oriented architecture:

**Core Services:**
- `DatabaseService`: SQLite connection and query management
- `SettingsService`: Application configuration
- `UserService`/`OrganizationService`: User and organization management
- `ContactService`: Core contact management with AI enhancement

**Intelligence Services:**
- `AIService`: LLM integration (Mistral local + external APIs)
- `KnowledgeGraphService`: Entity relationships and graph analysis
- `ContactIntelligenceService`: AI-powered contact insights
- `RelationshipIntelligenceService`: Network analysis

**Integration Services:**
- `GmailService`: Gmail API integration with modular architecture
- `LinkedInScraperService`: LinkedIn data enrichment
- `SyncService`: Data synchronization
- `BiometricAuthenticationService`: Secure credential storage

**Utility Services:**
- `TransformersService`: Local ML model management
- `PerformanceMonitoringService`: Application performance tracking
- `AnalyticsService`/`PostHogAnalyticsService`: Usage analytics

### Gmail Service Architecture
The Gmail integration uses a modular design with separate services:
- `GmailAuthenticationService`: OAuth2 and credential management
- `GmailApiService`: Gmail API operations
- `GmailCalendarService`: Calendar integration
- `GmailContactSuggestionService`: Contact suggestion generation
- `GmailSyncService`: Contact synchronization
- `GmailFeedbackService`: User feedback and blacklist management

### Service Manager Pattern
Services are initialized through `serviceManager.ts` with dependency injection:
1. Core services (Database, Settings, User)
2. Business logic services (Contact, AI, Knowledge Graph)
3. Integration services (Gmail, LinkedIn)
4. Cross-cutting services (Analytics, Performance)

Biometric authentication is configured for credential services after initialization.

### Data Flow
1. **UI Actions**: React components trigger IPC calls
2. **IPC Handlers**: Electron main process handlers (`src/electron/handlers/`) route to services
3. **Service Layer**: Business logic with database transactions
4. **Database**: SQLite with encrypted storage
5. **External APIs**: Gmail API, LinkedIn, AI services

### Key Patterns
- **Error Handling**: Standardized `ServiceResult` pattern with `ipcErrorHandler`
- **Security**: AES-256 encryption, biometric authentication, secure credential storage
- **Testing**: Jest with separate projects for Node.js and jsdom environments
- **Database**: Migration-based schema evolution with Umzug
- **Native Dependencies**: Automatic rebuilding for Electron vs Node.js environments

### Testing Architecture
- **Unit Tests**: Service and utility layer testing
- **Integration Tests**: IPC handler and service integration
- **Component Tests**: React components with jsdom
- **E2E Tests**: Playwright for full application flows

The application emphasizes privacy with local-first data storage, optional cloud sync, and comprehensive encryption of sensitive data.

## Important Notes

### Node.js Version Management
The project automatically handles Node.js version conflicts between Electron (Node.js 18) and system Node.js:
- `predev` script rebuilds for Electron before development
- `pretest` script rebuilds for current Node.js before tests
- Native modules are automatically rebuilt as needed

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