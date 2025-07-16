# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Essential Development Commands

### Development
```bash
npm run dev                    # Start Electron development server (main command)
npm run typecheck              # TypeScript type checking for all projects
npm run lint                   # ESLint linting
npm run test                   # Run all tests (unit, integration)
npm run test:watch             # Run tests in watch mode
```

### Building & Native Dependencies
```bash
npm run build                  # Production build for current platform
npm run rebuild-electron       # Rebuild native modules for Electron (Node.js 18)
npm run rebuild-node          # Rebuild native modules for current Node.js
```

### Database Operations
```bash
npm run migration:up          # Run pending database migrations
npm run migration:pending     # List pending migrations
npm run migration:create <name> # Create new migration file
npm run db:check             # Check database consistency
npm run db:fix               # Fix database issues
```

### Testing Commands
```bash
npm run test:unit            # Unit tests only
npm run test:integration     # Integration tests (uses real SQLite)
npm run test:services        # Service layer tests
npm run test:coverage        # Generate coverage reports
npm run test:e2e            # Playwright end-to-end tests
```

## Architecture Overview

PersonalFlow CRM is an Electron-based desktop application with a React frontend, following a service-oriented architecture with clear separation between main process, renderer, and business logic.

### Project Structure
```
src/
├── main.ts                   # Main Electron process entry
├── preload.ts               # Secure IPC bridge
├── electron/                # Electron-specific code
│   ├── handlers/            # IPC handlers by domain (15+ modules)
│   ├── serviceManager.ts    # Service registry & initialization
│   └── windowManager.ts     # Window lifecycle management
├── services/                # Business logic services (20+ services)
├── renderer/src/            # React UI application
│   ├── components/          # React components
│   ├── pages/              # Route components
│   └── services/           # Frontend-specific services
├── database/               # Database schema & migrations
└── types/                  # TypeScript type definitions
```

### Service Architecture

Services follow a hierarchical initialization pattern with dependency injection:

**Core Services (Required):**
- `DatabaseService` (singleton, SQLite + encryption)
- `SettingsService` 
- `UserService`
- `OrganizationService`
- `ContactService` (with enhanced wrapper)

**Optional Services (graceful degradation):**
- `KnowledgeGraphService` (semantic data)
- `AIService` + `TransformersService` (local AI)
- `LinkedInScraperService`
- `CompanyTrackingService`
- `ContactEnhancementService`

### IPC Communication Pattern

The app uses a structured IPC pattern with type-safe handlers:

1. **Preload** exposes 140+ methods via `contextBridge`
2. **Handlers** are organized by domain (contact, organization, AI, etc.)
3. **Services** are injected into handlers during registration
4. **Error handling** uses consistent `ServiceResult<T>` interface

### Database & Migrations

- **Database**: SQLite with better-sqlite3, AES-256 encryption
- **Migrations**: Umzug-based with TypeScript files in `src/database/migrations/`
- **Pattern**: Each migration has `up()` and `down()` functions
- **Location**: Migrations are ASAR-unpacked for production builds

## Development Guidelines

### Code Quality
- **TypeScript**: Strict typing enabled, use composite projects
- **Testing**: Multi-project Jest setup (main-process, renderer, services, integration)
- **Coverage**: Minimum 70% global, 80% services, 90% critical services
- **File Naming**: PascalCase for TypeScript files (recent migration from kebab-case)

### Service Development
- Implement `BaseService` interface with `initialize()` and `shutdown()`
- Use dependency injection through constructor
- Return `ServiceResult<T>` for consistent error handling
- Register handlers only after service availability check

### Testing Patterns
- **Unit Tests**: Mock all external dependencies
- **Integration Tests**: Use `TestDatabaseService` with real SQLite
- **E2E Tests**: Playwright for full application flows
- **Mocking**: Comprehensive mocks in `tests/__mocks__/`

### Native Module Handling

The project handles Node.js version conflicts between Electron (Node.js 22) and system Node.js:

- **Before dev**: `npm run predev` rebuilds for Electron
- **Before tests**: `npm run pretest` rebuilds for current Node.js
- **Manual**: Use `rebuild-electron`, `rebuild-node`, or `rebuild-all`

Key native modules: `better-sqlite3`, `keytar`, `onnxruntime-node`

## Important Technical Details

### Build Configuration
- **Electron-Vite**: Unified build system for main/preload/renderer
- **External Modules**: better-sqlite3, onnxruntime-node, @xenova/transformers
- **ASAR Unpacking**: Native modules and migrations must be unpacked

### Security Measures
- Context isolation with secure preload script
- CSP configuration for renderer security
- Keychain integration for credentials
- Input validation at IPC boundaries

### AI Integration
- Local Mistral 7B model via @xenova/transformers
- Optional external APIs (OpenAI, Claude) with user API keys
- LangChain orchestration for AI workflows

### Platform-Specific Notes
- **macOS**: Code signing and notarization required for distribution
- **Windows**: NSIS installer with proper native module handling
- **Development**: Supports Node.js 18+ (recommended: 22.x for Electron 37+ compatibility)

## Common Troubleshooting

### Native Module Issues
```bash
npm run rebuild-all          # Rebuild for both environments
npm run check-versions       # Check Node.js compatibility
```

### Database Issues
```bash
npm run db:check            # Diagnose database problems
npm run db:fix              # Attempt automatic fixes
```

### Development Server Issues
- Ensure port 3003 is available (Vite dev server)
- Check native modules are rebuilt for Electron
- Verify all required services are initialized

### Testing Issues
- Ensure native modules are rebuilt for current Node.js before tests
- Check test database permissions and cleanup
- Use `npm run test:debug` for debugging failing tests