# PersonalFlow CRM -- Development Guide

This guide covers everything you need to set up, develop, test, and contribute to PersonalFlow CRM, a privacy-focused desktop CRM built on a Knowledge Graph architecture with Electron, React, and SQLite.

---

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Quick Start](#2-quick-start)
3. [Development Commands](#3-development-commands)
4. [Project Structure](#4-project-structure)
5. [Key Development Patterns](#5-key-development-patterns)
6. [Testing](#6-testing)
7. [CI/CD](#7-cicd)
8. [Environment Variables](#8-environment-variables)
9. [Common Tasks](#9-common-tasks)
10. [Troubleshooting](#10-troubleshooting)

---

## 1. Prerequisites

### Required Software

| Software   | Version  | Purpose                                     |
| ---------- | -------- | ------------------------------------------- |
| Node.js    | >= 22.x  | Runtime (specified in `engines` and CI)      |
| npm        | latest   | Package manager (ships with Node.js)         |
| Python 3   | >= 3.8   | Native module compilation (better-sqlite3, keytar) |
| Git        | >= 2.30  | Version control                              |

### Platform Support

- **macOS** (primary development platform) -- arm64 and x64
- **Windows** -- x64
- **Linux** -- x64 (AppImage, deb, rpm)

### Recommended Tools

- **VS Code** with the TypeScript, ESLint, Prettier, and Tailwind CSS IntelliSense extensions
- **Storybook** for component development (built in, see commands below)

---

## 2. Quick Start

### Clone and Install

```bash
git clone https://github.com/ch8ri0s/PersonalFlow.git
cd PersonalFlow
npm install
```

The `postinstall` script automatically runs:
- `electron-builder install-app-deps` -- installs native dependencies for Electron
- `node scripts/rebuild-native.cjs electron` -- rebuilds native modules (better-sqlite3, keytar, onnxruntime-node) against Electron's Node.js headers

### Start Development

```bash
npm run dev
```

This starts the Electron app with Vite's development server on **port 3003**, providing hot module replacement for the renderer process.

### Verify the Setup

Run the quality checks to confirm everything works:

```bash
npm run typecheck     # TypeScript compilation
npm run lint          # ESLint with zero warnings policy
npm test              # Run the test suite
```

---

## 3. Development Commands

### Core Development

| Command                | Description                                          |
| ---------------------- | ---------------------------------------------------- |
| `npm run dev`          | Start Electron with Vite dev server (port 3003)      |
| `npm run dev:debug`    | Start with concurrent Vite and Electron (debug mode) |
| `npm run dev:tailwind` | Start with forced color output for Tailwind debugging |
| `npm run dev:build-run`| Build and run without packaging                      |

### Building

| Command                 | Description                              |
| ----------------------- | ---------------------------------------- |
| `npm run build`         | Full production build (main + preload + renderer + package) |
| `npm run build:electron`| Build Electron app without packaging     |
| `npm run build:renderer`| Build renderer process only              |
| `npm run build:mac`     | Build macOS distributable (DMG + ZIP)    |
| `npm run build:win`     | Build Windows distributable (NSIS)       |

### Code Quality (Mandatory Before Commit)

All changes **must** pass these checks. They are also enforced by pre-commit hooks via Husky and lint-staged.

| Command                  | Description                                      |
| ------------------------ | ------------------------------------------------ |
| `npm run typecheck`      | TypeScript type checking (main + renderer)       |
| `npm run lint`           | ESLint with `--max-warnings=0` (zero tolerance)  |
| `npm run format`         | Prettier formatting for `src/` files             |
| `npm run check:components` | Component size analysis (500-line limit)       |
| `npm run check:circular` | Circular dependency detection via madge           |
| `npm run check:deps`     | Unused dependency detection via depcheck          |

### Testing

| Command                         | Description                                |
| ------------------------------- | ------------------------------------------ |
| `npm test`                      | Run all tests (Vitest)                     |
| `npm run test:unit`             | Unit tests only                            |
| `npm run test:integration`      | Integration tests only                     |
| `npm run test:e2e`              | Playwright E2E tests (Electron)            |
| `npm run test:coverage`         | Generate coverage report                   |
| `npm run test:coverage:check`   | Validate coverage against thresholds       |
| `npm run test:coverage:frontend`| Frontend-only coverage (happy-dom)         |
| `npm run test:coverage:backend` | Backend-only coverage (Node.js)            |
| `npm run test:fast`             | Fast run with 8GB heap, excludes perf tests|
| `npm run test:watch`            | Watch mode for test-driven development     |
| `npm run test:e2e:smoke`        | Smoke tests only (tagged `@smoke`)         |
| `npm run test:e2e:headed`       | E2E tests with visible browser             |
| `npm run test:e2e:debug`        | E2E tests with Playwright inspector        |

### Database Migrations

| Command                        | Description                 |
| ------------------------------ | --------------------------- |
| `npm run migration:create <name>` | Create a new migration file |
| `npm run migration:up`         | Run pending migrations       |
| `npm run migration:down`       | Revert the last migration    |
| `npm run migration:pending`    | List pending migrations      |
| `npm run migration:executed`   | List executed migrations     |

### Database Utilities

| Command              | Description                                  |
| -------------------- | -------------------------------------------- |
| `npm run db:init`    | Initialize a fresh database                  |
| `npm run db:backup`  | Back up the current database                 |
| `npm run db:info`    | Display database metadata                    |
| `npm run seed`       | Seed all sample data (contacts, companies, relations, interactions) |
| `npm run seed:clean` | Remove all seeded data                       |

### Storybook

| Command                | Description                          |
| ---------------------- | ------------------------------------ |
| `npm run storybook`    | Start Storybook on port 6006         |
| `npm run build-storybook` | Build static Storybook site       |

### Code Generation

| Command                        | Description                          |
| ------------------------------ | ------------------------------------ |
| `npm run generate:service`     | Scaffold a new KG service            |
| `npm run generate:entity`      | Scaffold a new entity type           |
| `npm run generate:migration`   | Scaffold a new database migration    |
| `npm run generate:handler`     | Scaffold a new IPC handler           |
| `npm run generate:test`        | Scaffold a new test file             |

### Packaging

| Command               | Description                                       |
| ---------------------- | ------------------------------------------------- |
| `npm run build:mac`   | Build macOS DMG (signed + notarized, arm64 + x64) |
| `npm run build:win`   | Build Windows NSIS installer (x64)                |
| `npm run build:publish` | Build and publish to GitHub Releases             |
| `npm run build:draft` | Build and publish as draft release                |

---

## 4. Project Structure

```
PersonalFlow/
|-- src/
|   |-- main/                        # Electron main process entry
|   |   |-- index.ts                 # App entry point
|   |   |-- preload.ts               # Preload script (IPC bridge)
|   |   |-- db/                      # MainDatabaseService
|   |   +-- initialization/          # App initialization sequence
|   |
|   |-- electron/                    # Electron-specific code
|   |   |-- handlers/migrated/       # IPC handlers (modular)
|   |   |   |-- entityHandlers.ts
|   |   |   |-- relationHandlers.ts
|   |   |   |-- searchHandlers.ts
|   |   |   |-- settingsHandlers.ts
|   |   |   |-- userHandlers.ts
|   |   |   |-- intelligenceHandlers.ts
|   |   |   |-- bulkImportHandlers.ts
|   |   |   |-- duplicateHandlers.ts
|   |   |   |-- mergeHandlers.ts
|   |   |   |-- companyHandlers.ts
|   |   |   +-- ...
|   |   +-- ...
|   |
|   |-- services/kg/                 # Core Knowledge Graph services
|   |   |-- EntityServiceFacade.ts   # Entity CRUD (facade over 6 services)
|   |   |-- RelationshipServiceFacade.ts  # Relationship management (4 services)
|   |   |-- SearchServiceFacade.ts   # Search operations (5 services)
|   |   |-- IntelligenceServiceFacade.ts  # AI/intelligence (5 services)
|   |   |-- SettingsService.ts       # Application settings
|   |   |-- UserService.ts           # User management
|   |   |-- ValidationService.ts     # Input validation
|   |   |-- TransactionManager.ts    # Database transactions
|   |   |-- *.types.ts               # Type definitions
|   |   |-- workflows/               # Workflow services (SOLID)
|   |   |   |-- ContactWorkflowService.ts
|   |   |   |-- ContactRelationService.ts
|   |   |   |-- EntityMergeService.ts
|   |   |   |-- BulkImportService.ts
|   |   |   |-- WorkflowExecutionService.ts
|   |   |   |-- DuplicateDetectionService.ts
|   |   |   |-- CSVParserService.ts
|   |   |   +-- ColumnMappingService.ts
|   |   +-- ...subdirectories for specialized service modules
|   |
|   |-- repositories/               # Data access layer (repository pattern)
|   |   |-- BaseRepository.ts       # Shared repository logic
|   |   |-- EntityRepository.ts     # Entity table operations
|   |   |-- RelationRepository.ts   # Relations table operations
|   |   |-- RepositoryManager.ts    # Repository lifecycle
|   |   |-- DuplicateGroupRepository.ts
|   |   +-- ...
|   |
|   |-- database/                   # Database infrastructure
|   |   |-- migrations/             # Timestamped migration files
|   |   |-- seeds/                  # Seed data scripts
|   |   |-- migrationCli.ts         # Migration CLI runner
|   |   +-- sqliteLoader.ts         # SQLite driver loader
|   |
|   |-- renderer/                   # React frontend
|   |   +-- src/
|   |       |-- App.tsx             # Root component
|   |       |-- main.tsx            # React entry point
|   |       |-- components/         # Feature components
|   |       |-- hooks/              # Custom React hooks
|   |       |-- pages/              # Route-level page components
|   |       |-- stores/             # Zustand state stores
|   |       |-- ui/                 # Design system primitives (Radix UI)
|   |       |-- ipc/                # Frontend IPC client wrappers
|   |       |-- i18n/               # Internationalization (i18next)
|   |       |-- layout/             # App layout shell
|   |       |-- services/           # Frontend service adapters
|   |       |-- styles/             # Global CSS / Tailwind
|   |       |-- types/              # Frontend type definitions
|   |       +-- utils/              # Frontend utilities
|   |
|   |-- types/                      # Shared TypeScript types
|   |-- utils/                      # Shared utility functions
|   |-- contracts/                  # API contracts
|   |-- config/                     # App configuration
|   +-- validation/                 # Zod validation schemas
|
|-- tests/
|   |-- unit/                       # Unit tests (Vitest)
|   |   |-- services/               # Service tests
|   |   |-- repositories/           # Repository tests
|   |   |-- handlers/               # IPC handler tests
|   |   |-- hooks/                  # React hook tests
|   |   |-- components/             # Component tests
|   |   +-- renderer/               # Renderer-specific tests
|   |-- integration/                # Integration tests
|   |-- e2e/                        # E2E tests (Playwright + Electron)
|   |-- performance/                # Performance benchmarks
|   |-- builders/                   # Test data builders
|   |-- factories/                  # Test data factories
|   |-- fixtures/                   # Static test data
|   |-- helpers/                    # Shared test helpers
|   +-- setup/                      # Test setup and configuration
|
|-- docs/                           # Project documentation
|-- scripts/                        # Build, CI, and utility scripts
|-- assets/                         # App icons, entitlements
+-- .github/workflows/              # CI/CD pipeline definitions
```

### Key Configuration Files

| File                      | Purpose                                       |
| ------------------------- | --------------------------------------------- |
| `electron.vite.config.js` | Electron-Vite configuration (main, preload, renderer) |
| `vitest.config.ts`        | Vitest test configuration with dual environments |
| `playwright.config.ts`    | Playwright E2E test configuration              |
| `tsconfig.main.json`      | TypeScript config for main process (Node.js)   |
| `tsconfig.renderer.json`  | TypeScript config for renderer (browser)       |
| `.lintstagedrc.js`        | Pre-commit lint-staged configuration           |

---

## 5. Key Development Patterns

### Naming Conventions (Critical Architectural Rule)

PersonalFlow enforces strict naming convention separation between backend and frontend.

| Layer               | Convention   | Examples                                  |
| ------------------- | ------------ | ----------------------------------------- |
| Database / SQL      | `snake_case` | `first_name`, `last_name`, `is_current`   |
| Backend services    | `snake_case` | `entity_type`, `created_at`, `has_email`  |
| Frontend / React    | `camelCase`  | `firstName`, `lastName`, `isCurrent`      |
| Transformer layer   | Converts     | `snake_case` <--> `camelCase`             |

**Rule of thumb:**
- Writing SQL queries or backend services? Use `snake_case`.
- Writing React components, hooks, or stores? Use `camelCase`.
- Writing data transformers? Convert between the two.

Refer to `/docs/04-specification/patterns/naming-conventions.md` for the complete guide.

### Service Architecture (Facade Pattern)

Core services use the **facade pattern**: a thin public facade delegates to specialized internal services. This keeps the public API stable while allowing internal decomposition.

```
EntityServiceFacade (303 lines)
  |-- EntityCRUDService
  |-- EntityEmbeddingService
  |-- EntityValidationService
  +-- ... (6 specialized services total)
```

**Import patterns:**

```typescript
// Production code -- type-only imports
import type { Entity, EntityType } from '../services/kg/EntityService.types';

// Tests -- import the facade
import { EntityService } from '../services/kg/EntityServiceFacade';
```

### IPC Communication

The Electron app uses structured IPC channels with Zod schema validation and rate limiting.

**Frontend (renderer process):**

```typescript
const result = await window.kg.invoke('entity:create', {
  type: 'Contact',
  data: { first_name: 'John', last_name: 'Doe' }
});
```

**Backend (main process handler registration):**

```typescript
factory.register({
  channel: 'kg:entity:create',
  schema: schemas.entity.create,
  rateLimit: { maxRequests: 100, windowMs: 60000 },
  handler: async (params) =>
    services.kgEntityService.createEntity(params.type, params.data)
});
```

**IPC channel naming:**

| Domain       | Channels                                                    |
| ------------ | ----------------------------------------------------------- |
| Entity       | `entity:create`, `entity:get`, `entity:update`, `entity:delete` |
| Relation     | `relation:create`, `relation:traverse`, `relation:network`  |
| Search       | `search:semantic`, `search:by-email`, `search:duplicates`   |
| Workflow     | `workflow:create-contact`, `workflow:merge`, `workflow:import` |
| Settings     | `settings:get`, `settings:update`, `settings:consent`       |

### Knowledge Graph Operations

The Knowledge Graph uses only three tables: `entities`, `relations`, and `observations`.

**Create an entity:**

```typescript
const contact = await entityService.createEntity('Contact', {
  first_name: 'John',
  last_name: 'Doe',
  bio: 'Software engineer',
});
```

**Create a relationship:**

```typescript
await relationshipService.createRelation(contact.id, email.id, 'has_email', {
  is_primary: true,
});
```

**Traverse relationships:**

```typescript
const emails = await relationshipService.traverse(contact.id, 'has_email');
```

Refer to `/docs/04-specification/patterns/kg-development-patterns.md` for the complete development patterns guide.

### Modal Data Flow Pattern

Multi-step modals **must** follow the data collection pattern. Steps maintain data in local state; `handleNext()` is the only path that flushes step data to the parent modal.

```typescript
// WRONG -- bypasses step data collection, causes data loss
<Button onClick={() => {
  if (isLastStep) {
    handleSubmit();  // Step data never collected
  } else {
    handleNext();
  }
}}>

// CORRECT -- always goes through data collection flow
<Button onClick={() => {
  if (mode === 'update') {
    handleSubmit();  // Update mode submits directly
  } else {
    handleNext();    // handleNext() calls handleSubmit() on last step
  }
}}>
```

### Repository Pattern

All database access goes through repository classes that implement a shared `IRepository` interface.

```typescript
// Repositories available via RepositoryManager
const entityRepo = repositoryManager.getEntityRepository();
const relationRepo = repositoryManager.getRelationRepository();
const duplicateRepo = repositoryManager.getDuplicateGroupRepository();
```

---

## 6. Testing

### Test Framework Overview

| Aspect        | Configuration                                          |
| ------------- | ------------------------------------------------------ |
| Framework     | Vitest (unit + integration), Playwright (E2E)          |
| Environments  | `node` (backend), `happy-dom` (React components)       |
| Assertions    | Vitest built-in + Testing Library queries              |
| Timeouts      | 15s local, 30s CI                                      |
| E2E execution | Sequential (1 worker), 60s timeout per test            |
| Coverage      | V8 provider via `@vitest/coverage-v8`                  |

### Dual Environment Configuration

Vitest runs two parallel projects to handle backend and frontend code correctly:

- **`node` project** -- services, repositories, handlers, utilities, integration tests
- **`happy-dom` project** -- React components, hooks, pages, stores, frontend integration tests

### Test Coverage Thresholds

These thresholds are enforced in CI. Contributions that lower coverage below these levels will fail the quality gate.

| Module                     | Branches | Functions | Lines | Statements |
| -------------------------- | -------- | --------- | ----- | ---------- |
| Global (all code)          | 65%      | 65%       | 65%   | 65%        |
| Services (`src/services/kg/`) | 75%   | 80%       | 80%   | 80%        |
| Repositories               | 70%      | 75%       | 75%   | 75%        |
| IPC Handlers               | 70%      | 75%       | 75%   | 75%        |
| Database Migrations        | 60%      | 70%       | 70%   | 70%        |
| React Hooks                | 65%      | 70%       | 70%   | 70%        |
| React Components           | 50%      | 55%       | 55%   | 55%        |
| Utilities                  | 70%      | 75%       | 75%   | 75%        |

### Writing Tests

**Backend tests use real SQLite in-memory databases:**

```typescript
import Database from 'better-sqlite3';
import { EntityRepository } from '../../src/repositories/EntityRepository';

describe('EntityRepository', () => {
  let db: Database.Database;
  let repo: EntityRepository;

  beforeEach(() => {
    db = new Database(':memory:');
    // Run schema setup
    repo = new EntityRepository(db);
  });

  afterEach(() => {
    db.close();
  });

  it('should create an entity', async () => {
    const entity = await repo.create({ type: 'Contact', name: 'Test' });
    expect(entity.id).toBeDefined();
  });
});
```

**Frontend tests use Testing Library with happy-dom:**

```typescript
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ContactCard } from '@renderer/components/ContactCard';

describe('ContactCard', () => {
  it('should display the contact name', () => {
    render(<ContactCard contact={{ firstName: 'John', lastName: 'Doe' }} />);
    expect(screen.getByText('John Doe')).toBeInTheDocument();
  });
});
```

### Path Aliases in Tests

The following aliases are available in test files (configured in `vitest.config.ts`):

| Alias                    | Path                              |
| ------------------------ | --------------------------------- |
| `@`                      | `./src`                           |
| `@main`                  | `./src/main`                      |
| `@electron`              | `./src/electron`                  |
| `@services`              | `./src/services`                  |
| `@types`                 | `./src/types`                     |
| `@tests`                 | `./tests`                         |
| `@utils`                 | `./src/utils`                     |
| `@database`              | `./src/database`                  |
| `@renderer`              | `./src/renderer/src`              |
| `@renderer/components`   | `./src/renderer/src/components`   |
| `@renderer/hooks`        | `./src/renderer/src/hooks`        |
| `@renderer/ui`           | `./src/renderer/src/ui`           |

### E2E Testing with Playwright

E2E tests run against the actual Electron application. Tests are tagged for selective execution:

```bash
npm run test:e2e              # All E2E tests
npm run test:e2e:smoke        # Only @smoke tagged tests
npm run test:e2e:contact      # Only @contact tagged tests
npm run test:e2e:company      # Only @company tagged tests
npm run test:e2e:fast         # Exclude @slow tests
npm run test:e2e:headed       # Run with visible window
npm run test:e2e:debug        # Run with Playwright inspector
```

E2E tests are configured for sequential execution (1 worker) because Electron requires a single application instance. Test artifacts (screenshots, videos, traces) are saved in `tests/e2e-results/`.

---

## 7. CI/CD

### Pipeline Overview

PersonalFlow uses GitHub Actions with multiple workflows:

#### Quality Gate (`quality-gate.yml`)

Runs on every push to `main`/`dev` and on all pull requests. This is the primary gate for code quality.

Steps in order:
1. TypeScript compilation check
2. ESLint analysis
3. Component size check (500-line limit)
4. Circular dependency check
5. Dependency analysis
6. Security audit (`npm audit --audit-level critical`)
7. Run tests
8. Test coverage (uploaded to Codecov)
9. Build check

#### Optimized CI/CD (`optimized-unified-ci-cd.yml`)

A smarter pipeline with change detection that conditionally runs jobs:

1. **Preflight** -- Analyzes changed files to determine which jobs to run
2. **Tests** -- Conditional based on source/test file changes
3. **Build** -- Conditional based on source file changes
4. **Security scan** -- Runs on dependency or config changes

#### Additional Workflows

| Workflow                  | Purpose                                    |
| ------------------------- | ------------------------------------------ |
| `release.yml`             | Automated release packaging                |
| `release-production.yml`  | Production release with versioning         |
| `claude-code-review.yml`  | AI-assisted code review on PRs             |
| `legacy-check.yml`        | Track legacy code markers                  |
| `native-modules-check.yml`| Verify native module compilation           |

### Pre-commit Hooks

Husky runs lint-staged on every commit with the following checks:

| File Pattern                  | Actions                                    |
| ----------------------------- | ------------------------------------------ |
| `*.{ts,tsx}`                  | `eslint --fix --max-warnings 0` + Prettier |
| `*.{json,md,yml,yaml}`       | Prettier                                   |
| `src/database/migrations/*.ts`| Migration structure validation             |
| `src/renderer/src/i18n/locales/*.json` | i18n structure validation         |
| `package.json`                | Prettier                                   |

---

## 8. Environment Variables

### Development

| Variable                | Description                               | Default          |
| ----------------------- | ----------------------------------------- | ---------------- |
| `NODE_ENV`              | Environment mode                          | `development`    |
| `ELECTRON_DEV`          | Flag for Electron development mode        | `true`           |
| `VITE_DEV_SERVER_PORT`  | Vite dev server port                      | `3003`           |
| `ELECTRON_PRELOAD_TS`   | Enable TypeScript preload compilation     | `1`              |
| `ENABLE_EMBEDDINGS`     | Enable AI embedding generation            | `true`           |

### AI/LLM

| Variable              | Description                                 | Default    |
| --------------------- | ------------------------------------------- | ---------- |
| `ORT_LOGGING_LEVEL`   | ONNX Runtime logging level (0-4)            | `3`        |
| `OPENAI_API_KEY`      | Optional: OpenAI cloud AI key               | (none)     |
| `ANTHROPIC_API_KEY`   | Optional: Anthropic cloud AI key            | (none)     |

### OAuth / Integrations

| Variable               | Description                                | Default    |
| ---------------------- | ------------------------------------------ | ---------- |
| `OAUTH_CALLBACK_PORT`  | Port for OAuth callback server             | `8080`     |

### CI-specific

| Variable               | Description                                | Default    |
| ---------------------- | ------------------------------------------ | ---------- |
| `CI`                   | Set automatically by GitHub Actions        | `true`     |
| `NODE_OPTIONS`         | Node.js memory and runtime flags           | `--max-old-space-size=4096` |

### Build / Packaging

| Variable                          | Description                                  |
| --------------------------------- | -------------------------------------------- |
| `CSC_LINK`                        | Code signing certificate (base64)            |
| `CSC_KEY_PASSWORD`                | Code signing certificate password            |
| `APPLE_ID`                        | Apple ID for notarization                    |
| `APPLE_APP_SPECIFIC_PASSWORD`     | App-specific password for notarization       |
| `APPLE_TEAM_ID`                   | Apple Developer Team ID                      |

**Important:** Never commit `.env` files, API keys, or signing credentials to the repository.

---

## 9. Common Tasks

### Adding a New Entity Type

The Knowledge Graph architecture means no schema migration is required for new entity types. All entities share the same three tables.

1. Add the type to the `EntityType` union in the type definitions (if strict typing is desired).
2. Create a validation schema in `src/services/kg/schemas/` or `src/services/kg/validators/`.
3. The entity is immediately available through `EntityService.createEntity('YourType', data)`.
4. Write tests for the new type's validation rules.

### Adding a New IPC Handler

1. Create the handler file in `src/electron/handlers/migrated/`:

```typescript
// src/electron/handlers/migrated/myFeatureHandlers.ts
import type { HandlerFactory } from '../types';

export function registerMyFeatureHandlers(factory: HandlerFactory, services: Services) {
  factory.register({
    channel: 'kg:myfeature:action',
    schema: schemas.myFeature.action,
    handler: async (params) => services.myFeatureService.doAction(params),
  });
}
```

2. Register the handler in the handler registration module.
3. Add a Zod validation schema in `src/validation/`.
4. Add the channel to the preload whitelist in `src/main/preload.ts`.
5. Write unit tests for the handler.

### Adding a React Component

1. Create the component in the appropriate feature directory under `src/renderer/src/components/`.
2. Follow the component/hooks/utils decomposition pattern.
3. Keep components under 500 lines (enforced by CI).
4. Add a Storybook story in `src/stories/` if the component is reusable.
5. Add tests in the corresponding `tests/unit/components/` or `tests/unit/renderer/` directory.

### Creating a Database Migration

```bash
npm run migration:create add-index-for-entity-type
```

This creates a timestamped migration file in `src/database/migrations/`. Edit the file to define `up()` and `down()` functions:

```typescript
import type { Database } from 'better-sqlite3';

export const up = (db: Database) => {
  db.exec(`CREATE INDEX idx_entities_type ON entities(entity_type)`);
};

export const down = (db: Database) => {
  db.exec(`DROP INDEX IF EXISTS idx_entities_type`);
};
```

Run migrations:

```bash
npm run migration:up      # Apply
npm run migration:down    # Revert
npm run migration:pending # Check status
```

### Adding a Zustand Store

Frontend state management uses Zustand. Stores live in `src/renderer/src/stores/`.

```typescript
// src/renderer/src/stores/myFeatureStore.ts
import { create } from 'zustand';

interface MyFeatureState {
  items: Item[];
  isLoading: boolean;
  fetchItems: () => Promise<void>;
}

export const useMyFeatureStore = create<MyFeatureState>((set) => ({
  items: [],
  isLoading: false,
  fetchItems: async () => {
    set({ isLoading: true });
    const items = await window.kg.invoke('myfeature:list', {});
    set({ items, isLoading: false });
  },
}));
```

### Seeding Development Data

```bash
npm run seed              # Seed all categories
npm run seed:contacts     # Contacts only
npm run seed:companies    # Companies only
npm run seed:relations    # Relations only
npm run seed:interactions # Interactions only
npm run seed:clean        # Remove all seeded data
```

### Running the Quality Gate Locally

Before pushing, run the same checks that CI will enforce:

```bash
npm run typecheck && npm run lint && npm run check:components && npm run check:circular && npm test
```

Or use the quality gate script:

```bash
npm run quality:gate
```

---

## 10. Troubleshooting

### Native Module Build Failures

**Symptom:** `npm install` fails with compilation errors for `better-sqlite3`, `keytar`, or `onnxruntime-node`.

**Solution:**

1. Ensure Python 3 is installed and accessible:
   ```bash
   python3 --version
   ```

2. On macOS, ensure Xcode command-line tools are installed:
   ```bash
   xcode-select --install
   ```

3. Force a clean rebuild of native modules:
   ```bash
   npm run native:clean
   npm run rebuild:all
   ```

4. If the issue persists, clear the native module cache:
   ```bash
   npm run native:cache:clear
   npm install
   ```

### Native Module ABI Mismatch

**Symptom:** Runtime error like `NODE_MODULE_VERSION mismatch` or `was compiled against a different Node.js version`.

This happens when native modules are compiled for Node.js but Electron needs a different ABI version (or vice versa).

**Solution:**

```bash
# For Electron runtime
npm run rebuild:electron

# For Node.js runtime (tests)
npm run rebuild:node

# Rebuild both
npm run rebuild:all

# Use the cache manager for switching
npm run native:switch:electron    # Switch to Electron binaries
npm run native:switch:node        # Switch to Node.js binaries
```

The `pretest` script automatically ensures native modules are built for Node.js before running tests.

### Vite Dev Server Not Starting

**Symptom:** `npm run dev` hangs or fails to start.

**Solutions:**

1. Check if port 3003 is already in use:
   ```bash
   lsof -i :3003
   ```

2. Kill any lingering Electron processes:
   ```bash
   pkill -f electron
   ```

3. Clear the Vite dependency cache:
   ```bash
   rm -rf node_modules/.vite
   npm run dev
   ```

### Tests Failing with Memory Errors

**Symptom:** `FATAL ERROR: CALL_AND_RETRY_LAST Allocation failed` or OOM crashes.

**Solution:**

Vitest is configured for single-worker execution to prevent memory duplication. If tests still fail:

```bash
# Run with increased memory
NODE_OPTIONS='--max-old-space-size=8192' npm test

# Run tests sequentially to minimize memory usage
npm run test:fast
```

### TypeScript Errors After Pulling Changes

**Symptom:** Type errors that did not exist before pulling new code.

**Solution:**

```bash
# Clean build artifacts and reinstall
rm -rf dist dist-electron node_modules/.vite
npm install
npm run typecheck
```

### ESLint Showing Unexpected Errors

**Symptom:** ESLint reports errors on files you did not change.

**Solution:**

```bash
# Auto-fix what can be fixed
npm run lint:fix

# Format with Prettier (resolves most formatting-related lint issues)
npm run format
```

### Database Migration Failures

**Symptom:** `migration:up` fails or the app crashes on startup with schema errors.

**Solutions:**

1. Check migration status:
   ```bash
   npm run migration:pending
   npm run migration:executed
   ```

2. If a migration partially applied, revert and retry:
   ```bash
   npm run migration:down
   npm run migration:up
   ```

3. For development databases, reinitialize:
   ```bash
   npm run db:init
   ```

4. Back up before destructive operations:
   ```bash
   npm run db:backup
   ```

### E2E Tests Timing Out

**Symptom:** Playwright tests fail with timeout errors.

**Solutions:**

1. Ensure the app builds successfully first:
   ```bash
   npm run build:electron
   ```

2. Run in headed mode to see what is happening:
   ```bash
   npm run test:e2e:headed
   ```

3. Use the Playwright inspector for debugging:
   ```bash
   npm run test:e2e:debug
   ```

4. Check if previous test runs left orphaned processes:
   ```bash
   pkill -f electron
   ```

### Storybook Not Loading Components

**Symptom:** Storybook starts but components fail to render.

**Solution:**

1. Clear the Storybook cache:
   ```bash
   rm -rf node_modules/.cache/storybook
   npm run storybook
   ```

2. Ensure all dependencies are installed:
   ```bash
   npm install
   npm run storybook
   ```

### Git Lock File Issues

**Symptom:** Git operations fail with `Unable to create '.git/index.lock': File exists`.

**Solution:**

```bash
npm run clean:git-locks
```

---

## Further Reading

- [Knowledge Graph Development Patterns](/docs/04-specification/patterns/kg-development-patterns.md)
- [Naming Conventions](/docs/04-specification/patterns/naming-conventions.md)
- [Service Facade Migrations](/docs/05-implementation/service-facade-migrations.md)
- [Database Performance Optimizations](/docs/05-implementation/database-performance-optimizations.md)
- [Service Architecture](/docs/04-specification/01-service-architecture.md)
- [Data Architecture](/docs/04-specification/02-data-architecture.md)
- [Testing Guide](/tests/TESTING_GUIDE.md)
