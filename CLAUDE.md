# CLAUDE.md - Knowledge Graph Architecture

This file provides guidance to Claude Code (claude.ai/code) when working with the PersonalFLOW Knowledge Graph architecture.

## 🎯 Product Vision

PersonalFLOW is a **privacy-focused desktop application** using **Knowledge Graph-first architecture**. All data is stored as entities and relationships in a graph structure, providing ultimate flexibility and eliminating data duplication.

**Core Architecture**: Knowledge Graph with everything as entities + 7 service facades + factory-pattern IPC handlers

**Target Users**: Privacy-conscious professionals, sales professionals, founders, regulated industry professionals

→ **Complete Product Vision**: See [`/docs/00-vision/`](/docs/00-vision/) and [`/docs/02-epics/00-overview.md`](/docs/02-epics/00-overview.md)

## 📚 Knowledge Graph Architecture

### System Architecture

- **Knowledge Graph-first**: Everything is an entity (contacts, companies, emails, phones, meetings, settings)
- **3 core tables only**: entities, relations, observations
- **Core service facades**: EntityServiceFacade, RelationshipServiceFacade, SearchServiceFacade, IntelligenceServiceFacade, SettingsService, UserService, WorkflowService
- **Workflow services** (SOLID principle): ContactWorkflowService, ContactRelationService, EntityMergeService, BulkImportService, WorkflowExecutionService, ColumnMappingService, CSVParserService, DuplicateDetectionService, DuplicateReviewService, DuplicateScanService, SuggestionApprovalService, TagNormalizationService, ValidationService + deduplication/ and merge/ subdirectories
- **Repository pattern**: EntityRepository, RelationRepository, AISuggestionRepository, AppleSyncStateRepository, ContactSnapshotRepository, DuplicateGroupRepository, MergeHistoryRepository with IRepository interface + helpers/, interfaces/, vector/ subdirectories
- **IPC handlers**: Factory pattern via `IPCHandlerFactory`, 34 handler files + contact/ subdirectory (8 more)

→ **KG Architecture**: See [`/docs/02-epics/00-overview.md`](/docs/02-epics/00-overview.md)
→ **Service Architecture**: See [`/docs/04-specification/01-service-architecture.md`](/docs/04-specification/01-service-architecture.md)
→ **Data Architecture**: See [`/docs/04-specification/02-data-architecture.md`](/docs/04-specification/02-data-architecture.md)

### Branding: "PersonalFLOW" (not "PersonalFlow")

The product name is **PersonalFLOW** (capital FLOW). Use this casing in all user-facing text (UI, docs, error messages, window titles). What stays lowercase:

- npm package name: `personalflow` (npm convention)
- `appId`: `com.personalflow.crm` (changing breaks updates)
- GitHub repo name in URLs: `PersonalFlow`
- Code identifiers: `PersonalFlowField`, `PersonalFlowMCPServer`, etc.

### Naming Conventions

**CRITICAL ARCHITECTURAL RULE: Backend uses snake_case, Frontend uses camelCase**

PersonalFLOW enforces strict naming convention separation:

- **Database/Backend**: `snake_case` (first_name, last_name, is_current)
- **Frontend**: `camelCase` (firstName, lastName, isCurrent)
- **Transformer Layer**: Converts between the two

→ **Complete Guide**: See [`/docs/04-specification/patterns/naming-conventions.md`](/docs/04-specification/patterns/naming-conventions.md)

**Quick Rule of Thumb:**

- Writing SQL queries or backend services? → Use `snake_case`
- Writing React components or frontend hooks? → Use `camelCase`
- Writing transformers? → Convert between the two

## 🏗️ Architectural Improvements (Completed)

- **Service facade pattern**: 4 monolithic services → 20 specialized services behind facades. See [`/docs/05-implementation/service-facade-migrations.md`](/docs/05-implementation/service-facade-migrations.md)
- **Database performance**: 11 indexes + 5 PRAGMAs + N+1 fixes → 10-100x faster. See [`/docs/05-implementation/database-performance-optimizations.md`](/docs/05-implementation/database-performance-optimizations.md)
- **Test infrastructure**: 10,000+ tests with real in-memory SQLite, AIProviderManager integration (Ollama → Transformers fallback)

**Import Patterns:**

```typescript
// ✅ Production code - Type-only imports
import type { Entity, EntityType } from '../services/kg/EntityService.types';

// ✅ Tests - Import facade
import { EntityService } from '../services/kg/EntityServiceFacade';
```

## ⚡ Knowledge Graph Development Patterns

### Entity Creation

```typescript
const contact = await entityService.createEntity('Contact', {
  first_name: 'John',
  last_name: 'Doe',
  bio: 'Software engineer',
});
```

### Relationship Creation

```typescript
await relationshipService.createRelation(contact.id, email.id, 'has_email', {
  is_primary: true,
});
```

→ **Complete Guide**: See [`/docs/04-specification/patterns/kg-development-patterns.md`](/docs/04-specification/patterns/kg-development-patterns.md)

### Modal Data Flow Pattern

**CRITICAL**: Multi-step modals MUST follow the data collection pattern to ensure step data is captured.

**The Pattern**:

1. Step maintains data in local state
2. Step's `handleNext()` packages data into stepData object
3. Step calls `onNext(stepData)` to pass data to modal
4. Modal's `handleNext()` merges stepData into contactData
5. Modal calls `handleSubmit()` when on last step

**Common Bug - Footer Button Bypass**:

```typescript
// ❌ WRONG - Bypasses step data collection
<Button onClick={() => {
  if (isLastStep) {
    handleSubmit();  // Step data never collected!
  } else {
    handleNext();
  }
}}>

// ✅ CORRECT - Always goes through data collection flow
<Button onClick={() => {
  if (mode === 'update') {
    handleSubmit();  // Update mode can submit directly
  } else {
    handleNext();    // handleNext() calls handleSubmit() on last step
  }
}}>
```

**Why This Matters**:

- Steps maintain data in local state that must be explicitly flushed
- The `handleNext()` flow is the ONLY way to capture this data
- Calling `handleSubmit()` directly skips data collection → data loss
- Example: CompanyStep's company name would never reach the backend

**See Also**: Bug fix for contact creation company issue (January 2025)

### React Key Best Practices

**CRITICAL**: Always use stable, unique identifiers for React keys. Never use array indices.

```typescript
// ❌ WRONG - Array index as key (causes bugs on reorder/delete)
{items.map((item, index) => (
  <Component key={index} data={item} />
))}

// ❌ WRONG - Composite key with index
{items.map((item, index) => (
  <Component key={`${item.id}-${index}`} data={item} />
))}

// ✅ CORRECT - Use stable ID from data
{items.map((item) => (
  <Component key={item.id} data={item} />
))}

// ✅ CORRECT - For relations, use relationId
{employment.map((emp) => (
  <EmploymentCard key={emp.relationId} employment={emp} />
))}
```

**Why This Matters**:

- Index-based keys break when items are reordered, inserted, or deleted
- React uses keys to determine which components to re-render
- Wrong keys cause state to persist incorrectly between items
- This was a recurring issue found in Epic 1 code reviews

### Accessibility Checklist

**REQUIRED for all UI components:**

1. **Dialogs/Modals**:
   - ✅ Include `DialogDescription` (even if visually hidden with `sr-only`)
   - ✅ Set `aria-labelledby` to dialog title
   - ✅ Trap focus within modal when open
   - ✅ Close on Escape key

2. **Interactive Elements**:
   - ✅ All buttons have accessible names (text content or `aria-label`)
   - ✅ Icon-only buttons have `aria-label`
   - ✅ Decorative icons have `aria-hidden="true"`

3. **Lists and Collections**:
   - ✅ Use semantic HTML (`<ul>`, `<ol>`, `<table>`)
   - ✅ Current/active items use `aria-current`
   - ✅ Expandable sections use `aria-expanded`

4. **Color and Contrast**:
   - ✅ Never use color as the only indicator (add text/icon)
   - ✅ Meet WCAG AA contrast ratios (4.5:1 for text)

5. **Keyboard Navigation**:
   - ✅ All interactive elements focusable via Tab
   - ✅ Visible focus indicators
   - ✅ Tooltips accessible via keyboard (not just hover)

```typescript
// ❌ WRONG - Missing DialogDescription
<Dialog>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Edit Employment</DialogTitle>
    </DialogHeader>
    {/* content */}
  </DialogContent>
</Dialog>

// ✅ CORRECT - With DialogDescription
<Dialog>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Edit Employment</DialogTitle>
      <DialogDescription className="sr-only">
        Edit employment details including job title and dates
      </DialogDescription>
    </DialogHeader>
    {/* content */}
  </DialogContent>
</Dialog>
```

### Soft Delete Pattern

PersonalFLOW uses soft delete for entities and relations to enable undo functionality:

```typescript
// Soft delete pattern (is_current flag)
UPDATE entities SET is_current = 0, valid_to = NOW() WHERE id = ?
UPDATE relations SET is_current = 0, valid_to = NOW()
  WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1

// Restore pattern (within undo window)
UPDATE entities SET is_current = 1, valid_to = NULL WHERE id = ?
UPDATE relations SET is_current = 1, valid_to = NULL
  WHERE deleted_at >= ? AND (from_entity_id = ? OR to_entity_id = ?)
```

**Key Points**:

- Entities and relations have `is_current` flag (1 = active, 0 = deleted)
- `valid_to` timestamp marks when soft-deleted
- Observations are immutable audit records (no soft delete, use ON DELETE CASCADE)
- Undo window is 10-30 seconds depending on operation

### Undo Architecture

```typescript
// useUndoStack hook with TTL
const { pushUndo, popUndo } = useUndoStack({ ttlMs: 10000 });

// Push before destructive action
pushUndo({
  type: 'delete_contact',
  payload: { entity, relations },
  restore: async () => {
    await entityService.restore(entity.id);
  }
});

// Toast with undo action
rawToast.custom((t) => (
  <ToastWithUndo
    message="Contact deleted"
    onUndo={() => {
      popUndo()?.restore();
      toast.dismiss(t.id);
    }}
    duration={10000}
  />
));
```

### Options Object Pattern

When a function has more than 4 parameters, use an options object:

```typescript
// ❌ WRONG - Too many positional parameters
async createWorksAtRelation(
  contact: Entity,
  company: Entity,
  jobTitle?: string,
  startDate?: string,
  endDate?: string,
  isCurrent?: boolean,
  userId?: string
): Promise<Relation>

// ✅ CORRECT - Options object pattern
async createWorksAtRelation(
  contact: Entity,
  company: Entity,
  options?: {
    jobTitle?: string;
    startDate?: string;
    endDate?: string;
    isCurrent?: boolean;
    userId?: string;
  }
): Promise<Relation>
```

**Benefits**:

- Complies with ESLint max-params rule (max 5)
- Self-documenting at call sites
- Easy to add new optional parameters
- No positional confusion with optional params

## 🤖 AI/LLM System

PersonalFLOW uses **local-first AI** with Transformers.js for privacy:

- **Text Generation**: `Xenova/flan-t5-base` (580M params)
- **Embeddings**: `Xenova/all-MiniLM-L6-v2` (384 dimensions)
- **Storage**: Embeddings stored directly in SQLite as BLOBs
- **Provider**: AIProviderManager with Ollama → Transformers fallback

## 🗂️ Project Structure

```
/src/services/kg/                    # Core KG service facades + decomposed services
├── EntityServiceFacade.ts           # Facade over crud/, query/, batch/, etc.
├── RelationshipServiceFacade.ts     # Facade over relationship/
├── SearchServiceFacade.ts           # Facade over search/
├── IntelligenceServiceFacade.ts     # Facade over intelligence/
├── SettingsService.ts
├── UserService.ts
├── WorkflowService.ts
├── crud/                            # Entity CRUD operations
├── query/                           # Entity query building
├── search/                          # Search services (duplicate, semantic, FTS)
├── relationship/                    # Relationship CRUD, network, query
├── workflows/                       # Workflow services + deduplication/, merge/
├── embedding/                       # Embedding generation
├── integrations/                    # LinkedIn, Gmail, Apple Contacts
├── privacy/                         # Audit, consent, telemetry
├── validation/                      # Entity validation
├── events/                          # Event handlers, rate limiting
└── helpers/                         # User service helpers

/src/repositories/                   # Repository pattern
├── BaseRepository.ts
├── EntityRepository.ts
├── RelationRepository.ts
├── AISuggestionRepository.ts
├── DuplicateGroupRepository.ts
├── MergeHistoryRepository.ts
├── RepositoryManager.ts
├── helpers/                         # Query helpers
├── interfaces/                      # IRepository, IEntityRepository, etc.
└── vector/                          # SqliteVecRepository

/src/electron/handlers/migrated/     # IPC handlers (factory pattern)
├── entityHandlers.ts                # kg:entity:* channels
├── relationHandlers.ts              # kg:relation:* channels
├── searchHandlers.ts                # kg:search:* channels
├── settingsHandlers.ts              # kg:settings:* channels
├── userHandlers.ts                  # kg:user:* channels
├── intelligenceHandlers.ts          # kg:intelligence:* channels
├── contactWorkflowHandlers.ts       # kg:workflow:* channels
├── duplicateHandlers.ts             # kg:duplicate:* channels
├── mergeHandlers.ts                 # kg:merge:* channels
├── gmailHandlers.ts                 # kg:gmail:* channels
├── linkedinHandlers.ts              # kg:linkedin:* channels
├── ... (34 total + contact/ subdir)
└── contact/                         # Contact-specific handlers (8 files)

/src/database/
├── migrations/                      # 29 migration files
├── migrationCli.ts
├── migrationConfig.ts
├── migrationHelpers.ts
├── sqliteLoader.ts
└── types.ts
```

## 🎓 Quick Reference

**IPC Channels:**

- Entity: `kg:entity:create`, `kg:entity:get`, `kg:entity:update`, `kg:entity:delete`
- Relation: `kg:relation:create`, `kg:relation:traverse`, `kg:relation:network`
- Search: `kg:search:semantic`, `kg:search:by-email`, `kg:search:duplicates`
- Workflow: `kg:workflow:create-contact`, `kg:workflow:merge`, `kg:workflow:import`
- Settings: `kg:settings:get`, `kg:settings:update`, `kg:settings:consent`
- Plus: `kg:duplicate:*`, `kg:merge:*`, `kg:gmail:*`, `kg:linkedin:*`, `kg:system:*`, etc.

**Key Benefits:**

1. **Simplicity**: 7 service facades (decomposed internally), 42+ handler files using factory pattern
2. **Flexibility**: Add new entity types without code changes
3. **No Duplication**: Single source of truth for all data
4. **Performance**: 10-100x faster with optimizations

## 📋 Development Workflow

### Code Quality (Mandatory)

**All changes MUST pass TypeScript and ESLint checks before commit.**

```bash
npm run typecheck              # TypeScript type checking
npm run lint                   # ESLint with --max-warnings=0
npm run format                 # Prettier formatting
```

### Testing

```bash
npm test                       # Run all tests
npm run test:unit              # Unit tests only
npm run test:integration       # Integration tests only
npm run test:coverage          # Generate coverage report
```

### Development

```bash
npm run dev                    # Start Electron development
npm run dev:debug              # Debug mode
```

### Database Migrations

```bash
npm run migration:create <name>   # Create new migration
npm run migration:up              # Run pending migrations
npm run migration:down            # Revert last migration
```

### Branching Strategy (Git Flow)

**Protected branches** (no direct push, no force push):

- `main` — production releases
- `develop` — integration branch

**Branch types:**

- `feature/<name>` — new features, branched from `develop`
- `release/<version>` — release prep, branched from `develop`
- `hotfix/<name>` — emergency fixes, branched from `main`

**Available commands:**

- `/feature <name>` — create feature branch
- `/release <version>` — create release branch
- `/hotfix <name>` — create hotfix branch
- `/finish` — merge and close current branch
- `/flow-status` — show Git Flow status

## 📁 Temporary Planning Documents

**Location**: `/.scratch/` (git-ignored)

**Lifecycle**:

1. **Create** planning/analysis documents in `.scratch/` during active development
2. **Implement** the feature following the plan
3. **Document** completed work in `/docs/04-specification/` or `/docs/05-implementation/`
4. **DELETE** the planning document from `.scratch/`

**Source of Truth**:

- ✅ `/docs/04-specification/` - Technical specifications
- ✅ `/docs/05-implementation/` - Implementation details
- ❌ `.scratch/` - Temporary only, delete after completion

## Important Reminders

- Do what has been asked; nothing more, nothing less
- NEVER create files unless absolutely necessary
- ALWAYS prefer editing existing files over creating new ones
- NEVER proactively create documentation files unless explicitly requested
- Backend: `snake_case`, Frontend: `camelCase`, Transformers: convert
- React keys: ALWAYS use stable IDs (entityId, relationId), NEVER array indices
- Accessibility: ALWAYS include DialogDescription in modals (use `sr-only` if needed)
- i18n: ALL user-facing strings must use translation keys via `useTranslation()`

## Active Technologies

- TypeScript 5.x (Node.js 18 for Electron main, browser runtime for renderer)
- SQLite (Knowledge Graph: entities, relations, observations)
- Electron (Desktop application framework)
- React (Frontend UI framework)

---

**For comprehensive documentation, reference `/docs/` directory:**

- [`/docs/04-specification/patterns/naming-conventions.md`](/docs/04-specification/patterns/naming-conventions.md) - Naming conventions
- [`/docs/04-specification/patterns/kg-development-patterns.md`](/docs/04-specification/patterns/kg-development-patterns.md) - Development patterns
- [`/docs/05-implementation/service-facade-migrations.md`](/docs/05-implementation/service-facade-migrations.md) - Service migrations
- [`/docs/05-implementation/database-performance-optimizations.md`](/docs/05-implementation/database-performance-optimizations.md) - Performance optimizations

<!-- gitnexus:start -->

# GitNexus — Code Intelligence

This project is indexed by GitNexus as **PersonalFlow** (15320 symbols, 36327 relationships, 300 execution flows). Use the GitNexus MCP tools to understand code, assess impact, and navigate safely.

> If any GitNexus tool warns the index is stale, run `npx gitnexus analyze` in terminal first.

## Always Do

- **MUST run impact analysis before editing any symbol.** Before modifying a function, class, or method, run `gitnexus_impact({target: "symbolName", direction: "upstream"})` and report the blast radius (direct callers, affected processes, risk level) to the user.
- **MUST run `gitnexus_detect_changes()` before committing** to verify your changes only affect expected symbols and execution flows.
- **MUST warn the user** if impact analysis returns HIGH or CRITICAL risk before proceeding with edits.
- When exploring unfamiliar code, use `gitnexus_query({query: "concept"})` to find execution flows instead of grepping. It returns process-grouped results ranked by relevance.
- When you need full context on a specific symbol — callers, callees, which execution flows it participates in — use `gitnexus_context({name: "symbolName"})`.

## When Debugging

1. `gitnexus_query({query: "<error or symptom>"})` — find execution flows related to the issue
2. `gitnexus_context({name: "<suspect function>"})` — see all callers, callees, and process participation
3. `READ gitnexus://repo/PersonalFlow/process/{processName}` — trace the full execution flow step by step
4. For regressions: `gitnexus_detect_changes({scope: "compare", base_ref: "main"})` — see what your branch changed

## When Refactoring

- **Renaming**: MUST use `gitnexus_rename({symbol_name: "old", new_name: "new", dry_run: true})` first. Review the preview — graph edits are safe, text_search edits need manual review. Then run with `dry_run: false`.
- **Extracting/Splitting**: MUST run `gitnexus_context({name: "target"})` to see all incoming/outgoing refs, then `gitnexus_impact({target: "target", direction: "upstream"})` to find all external callers before moving code.
- After any refactor: run `gitnexus_detect_changes({scope: "all"})` to verify only expected files changed.

## Never Do

- NEVER edit a function, class, or method without first running `gitnexus_impact` on it.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis.
- NEVER rename symbols with find-and-replace — use `gitnexus_rename` which understands the call graph.
- NEVER commit changes without running `gitnexus_detect_changes()` to check affected scope.

## Tools Quick Reference

| Tool             | When to use                   | Command                                                                 |
| ---------------- | ----------------------------- | ----------------------------------------------------------------------- |
| `query`          | Find code by concept          | `gitnexus_query({query: "auth validation"})`                            |
| `context`        | 360-degree view of one symbol | `gitnexus_context({name: "validateUser"})`                              |
| `impact`         | Blast radius before editing   | `gitnexus_impact({target: "X", direction: "upstream"})`                 |
| `detect_changes` | Pre-commit scope check        | `gitnexus_detect_changes({scope: "staged"})`                            |
| `rename`         | Safe multi-file rename        | `gitnexus_rename({symbol_name: "old", new_name: "new", dry_run: true})` |
| `cypher`         | Custom graph queries          | `gitnexus_cypher({query: "MATCH ..."})`                                 |

## Impact Risk Levels

| Depth | Meaning                               | Action                |
| ----- | ------------------------------------- | --------------------- |
| d=1   | WILL BREAK — direct callers/importers | MUST update these     |
| d=2   | LIKELY AFFECTED — indirect deps       | Should test           |
| d=3   | MAY NEED TESTING — transitive         | Test if critical path |

## Resources

| Resource                                      | Use for                                  |
| --------------------------------------------- | ---------------------------------------- |
| `gitnexus://repo/PersonalFlow/context`        | Codebase overview, check index freshness |
| `gitnexus://repo/PersonalFlow/clusters`       | All functional areas                     |
| `gitnexus://repo/PersonalFlow/processes`      | All execution flows                      |
| `gitnexus://repo/PersonalFlow/process/{name}` | Step-by-step execution trace             |

## Self-Check Before Finishing

Before completing any code modification task, verify:

1. `gitnexus_impact` was run for all modified symbols
2. No HIGH/CRITICAL risk warnings were ignored
3. `gitnexus_detect_changes()` confirms changes match expected scope
4. All d=1 (WILL BREAK) dependents were updated

## CLI

- Re-index: `npx gitnexus analyze`
- Check freshness: `npx gitnexus status`
- Generate docs: `npx gitnexus wiki`

<!-- gitnexus:end -->
