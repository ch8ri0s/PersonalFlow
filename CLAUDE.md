# CLAUDE.md - PersonalFLOW Knowledge Graph CRM

This file provides guidance to Claude Code when working with PersonalFLOW.

## Product Overview

PersonalFLOW is a **privacy-focused desktop CRM** using **Knowledge Graph-first architecture**. All data lives as entities and relationships in a graph structure whose core is **entities, relations, observations** (plus satellite tables — enumerate `src/database/migrations/` for the full schema).

**Stack**: Electron + React + TypeScript + SQLite + Tailwind + shadcn/ui + Zod + Vitest + i18next. Version truth is **`package.json`** — never trust hardcoded versions in prose (they drift; e.g. current majors are Electron 42 / TS 6, not older numbers a doc may cite).

**Architecture**: service facades + factory-pattern IPC handlers + repository pattern — enumerate `src/electron/handlers/migrated/` for the handler set rather than trusting a file count.

> Full vision: [`/docs/00-vision/`](/docs/00-vision/) | Architecture: [`/docs/02-epics/00-overview.md`](/docs/02-epics/00-overview.md)

## Critical Rules

### Naming Conventions

**Backend uses `snake_case`, Frontend uses `camelCase`** — this is non-negotiable.

- SQL/services/handlers: `first_name`, `is_current`, `linkedin_url`
- React/hooks/components: `firstName`, `isCurrent`, `linkedinUrl`
- Transformer layer converts between the two

> Complete guide: [`/docs/04-specification/patterns/naming-conventions.md`](/docs/04-specification/patterns/naming-conventions.md)

### Branding

Product name is **PersonalFLOW** (capital FLOW) in all user-facing text. Exceptions: npm package `personalflow`, appId `com.personalflow.crm`, GitHub repo `PersonalFlow`, code identifiers like `PersonalFlowField`.

### i18n

ALL user-facing strings must use translation keys via `useTranslation()`. No hardcoded text.

### React Keys

ALWAYS use stable IDs (`item.id`, `emp.relationId`), NEVER array indices.

### Accessibility

ALWAYS include `DialogDescription` in modals (use `sr-only` class if visually hidden). Icon-only buttons need `aria-label`. See full checklist in the Patterns section below.

### Import Patterns

```typescript
import type { Entity } from '../services/kg/EntityService.types'; // Production: type-only
import { EntityService } from '../services/kg/EntityServiceFacade'; // Tests: import facade
```

### Options Object Pattern

Functions with >4 parameters must use an options object (ESLint `max-params` rule, max 5).

## Source-of-Truth Map (trust in this order)

When code and prose disagree, trust the code path named here — not a count, a snapshot, or an older doc. Enumerate directories; never trust a hardcoded file count.

- **Schema** → `src/database/migrations/` is canonical (enumerate the directory — don't trust a count). The root `knowledge-graph-schema.sql` is **DEAD/removed** (it described a schema that never ran — wrong table names, columns, and type enum); never read it.
- **Live LLM prompts** → inline strings in `src/services/kg/transformers/extraction/*`, `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts`, and `src/services/kg/intelligence/nl-query-prompts.ts`. `src/prompts/*.yaml` + `PromptLoader` are **DEAD/removed** — there is no YAML-driven prompt system, and `src/electron/ai-worker/` no longer exists.
- **Dedup thresholds & merge semantics** → canonical files and the provenance-vs-stored-values split are documented in `src/services/kg/CLAUDE.md`; the short version: `DeduplicationConfig.ts` (auto-merge `0.93` / review `0.65`) and `MergeOperationsService.ts` win over any other value or doc in the tree.
- **Service architecture docs** → `docs/04-specification/01-service-architecture.md` and the "7 services / 3 tables" model in older ADRs/epics/docs are **SUPERSEDED** — the implemented reality is facades + factory handlers + repositories (enumerate the dirs above).
- **Root `*_ANALYSIS.md`** (`TECHNICAL_DEBT_ANALYSIS.md`, `TEST_DEBT_ANALYSIS.md`, `PERFORMANCE_ANALYSIS.md`) → **HISTORICAL (2025-11)**; do not cite as current.

## Architecture

### Nested guides (auto-loaded when editing under each dir — read proactively when planning)

- `src/services/CLAUDE.md` — backend/service conventions | `src/services/kg/CLAUDE.md` — KG layer + dedup/merge traps
- `src/electron/CLAUDE.md` — IPC handler ritual | `src/repositories/CLAUDE.md` — repo coverage gate
- `src/renderer/CLAUDE.md` — React/frontend | `src/database/CLAUDE.md` — migrations
- `tests/CLAUDE.md` — vitest projects + CI split | `extensions/linkedin/CLAUDE.md` — Chrome extension

### Service Layer

```
/src/services/kg/
  EntityServiceFacade.ts          # CRUD, query, batch
  RelationshipServiceFacade.ts    # Relationships, network
  SearchServiceFacade.ts          # FTS, semantic, duplicate search
  IntelligenceServiceFacade.ts    # AI suggestions
  SettingsService.ts / UserService.ts / AIWorkflowService.ts
  workflows/                      # workflow services (enumerate) + deduplication/ + merge/ + WorkflowExecutionService.ts
  integrations/                   # LinkedIn, Gmail, Apple Contacts
```

### Repository Layer

```
/src/repositories/
  BaseRepository.ts → EntityRepository, RelationRepository,
  AISuggestionRepository, ContactSnapshotRepository,
  DuplicateGroupRepository, MergeHistoryRepository, RepositoryManager
  + helpers/, interfaces/, vector/   # enumerate the dir — don't trust this list
```

### IPC Handlers (Factory Pattern)

```
/src/electron/handlers/migrated/   # enumerate this dir + contact/ — don't trust a count
  entityHandlers, relationHandlers, searchHandlers, settingsHandlers,
  userHandlers, intelligenceHandlers, contactWorkflowHandlers,
  duplicateHandlers, mergeHandlers, connectorHandlers, dataSourceHandlers,
  linkedinTabHandlers, bulkImportHandlers, systemHandlers, ...
```

Channels: `kg:entity:*`, `kg:relation:*`, `kg:search:*`, `kg:workflow:*`, `kg:settings:*`, `kg:system:*` — but `duplicate:*`, `merge:*`, `gmail:*`, `linkedin:*`, `kg:linkedin-tab:*` (no `kg:` prefix on the first four). Truth: enumerate `src/main/preload/` (one module per channel family).

**Adding an IPC handler is a 5-step ritual — missing any step fails silently:**

1. Contract types in `specs/NNN-feature/contracts/*.contract.ts` (spec-kit layout — see below) or `src/contracts/<domain>/`. `/src/electron/contracts/` does NOT exist.
2. Handler in `src/electron/handlers/migrated/` (factory pattern + Zod).
3. Register via `registerAndLog()` in `src/electron/handlers/registerHandlers.ts`.
4. Expose in preload — BOTH `src/main/preload.ts` and the matching channel module in `src/main/preload/`.
5. Update the handler-count assertion in the registration test.

Checker: `node scripts/validate-ipc-contracts.cjs`. Details: `src/electron/CLAUDE.md`.

**Specs**: `specs/NNN-feature/` dirs (spec-kit layout: `spec.md`, `plan.md`, `tasks.md`, `contracts/`) hold per-feature contracts and design — check there before inventing types.

### LinkedIn Chrome Extension

```
/extensions/linkedin/             # Chrome extension for LinkedIn contact capture
  utils/api-client.js             # HTTP client with session token auth (X-PF-Token)
  utils/constants.js              # Ports, storage keys, timeouts
```

The extension communicates with a local HTTP server in `src/plugins/linkedin/server/linkedinApiServer.ts` via `/api/linkedin/*` routes. Auth uses a per-session token fetched from `/api/linkedin/auth` (restricted to `chrome-extension://` origins).

### Plugin System

```
/src/plugins/
  core/
    types.ts                    # IConnectorPlugin, IPluginContext, ConnectorResult, PluginStatus
    PluginRegistry.ts           # Register, lifecycle, error isolation, enable/disable
    PluginContextFactory.ts     # Builds IPluginContext from ElectronServices
    index.ts                    # Re-exports
```

Plugins access core services ONLY through `IPluginContext` — direct imports from `src/services/` or `src/repositories/` are blocked by ESLint (`no-restricted-imports`). `src/plugins/core/` is exempt (it defines the infrastructure). Gmail/LinkedIn migration to plugins is Stories 34.2/35.1.

### Database

```
/src/database/migrations/          # enumerate this dir — canonical schema, don't trust a count
```

### AI/LLM (Local-First)

- Text Generation: `onnx-community/gemma-3-1b-it-ONNX` (1B params, q4 quantized)
- Embeddings: `Xenova/all-MiniLM-L6-v2` (384 dimensions, stored as SQLite BLOBs)
- Provider: AIProviderManager with Ollama -> Transformers.js fallback

## Key Patterns

### Modal Data Flow

Multi-step modals MUST follow: Step local state -> `handleNext()` packages stepData -> `onNext(stepData)` -> modal merges into contactData -> `handleSubmit()` on last step. NEVER call `handleSubmit()` directly — it bypasses step data collection.

### Soft Delete

Entities/relations use `is_current` flag (1=active, 0=deleted) + `valid_to` timestamp. Observations are immutable (CASCADE delete). Undo window: 10-30s.

### Accessibility Checklist

Dialogs: `DialogDescription` (even `sr-only`) + `aria-labelledby` + focus trap + Escape close. Buttons: accessible names, `aria-label` on icon-only. Lists: semantic HTML, `aria-current`, `aria-expanded`. Color: never sole indicator. Keyboard: Tab-focusable + visible indicators.

> Full patterns: [`/docs/04-specification/patterns/kg-development-patterns.md`](/docs/04-specification/patterns/kg-development-patterns.md) | [`/docs/04-specification/patterns/component-patterns.md`](/docs/04-specification/patterns/component-patterns.md)

## Development Workflow

### Commands

```bash
npm run dev                        # Start Electron development
npm run typecheck                  # TypeScript (must pass before commit)
npm run lint                       # ESLint --max-warnings=0 (must pass)
npm run lint:prune                 # Prune stale eslint suppressions (two suppression files exist)
npm run format                     # Prettier
npm test                           # All 13,400+ tests
npm run test:dev                   # Fast local runs (SKIP_REBUILD=true)
npm run test:unit                  # Unit tests only
npm run test:integration           # Integration tests — PR CI runs only a related, observe-only subset; run locally
npm run test:e2e                   # Playwright e2e
npm run test:coverage              # Coverage run
npm run build / rebuild            # Production build / rebuild native modules
npm run seed                       # Seed dev data
npm run migration:create <name>    # New migration
npm run migration:up / down        # Run/revert migrations
npm run migration:pending          # List unapplied migrations (also: migration:executed)
```

**CI gates a PR must clear** (beyond typecheck/lint): diff coverage ≥80% on changed lines (ADR-014, enforcing — `scripts/diff-coverage.cjs`); `check:repo-coverage` (every repository class needs a test); `check:components` (component size limits); `check:circular` (madge); Stryker `mutation:diff` (observe-only for now). Details: `tests/CLAUDE.md`.

### Git Flow

Protected branches: `main` (production), `dev` (integration) — no direct push.

- `feature/<name>` from `dev` | `release/<version>` from `dev` | `hotfix/<name>` from `main`
- Commands: `/feature`, `/release`, `/hotfix`, `/finish`, `/flow-status`

### Issue Tracking & Review

- Issues are tracked with **beads** (`bd ready`, `bd sync`) — workflow + end-of-session "Landing the Plane" ritual: see `AGENTS.md`.
- Code review checklist: **`REVIEW.md`** (repo root) — used by `/code-review`, human reviewers, and CI reviewers.

### Planning Documents

Create in `/.scratch/` (git-ignored) during development. Move to `/docs/04-specification/` or `/docs/05-implementation/` when done. Delete from `.scratch/`.

## Important Reminders

- Do what has been asked; nothing more, nothing less
- NEVER create files unless absolutely necessary
- ALWAYS prefer editing existing files over creating new ones
- NEVER proactively create documentation files unless explicitly requested
- All changes MUST pass TypeScript and ESLint checks before commit
- **Verify before done**: Run `npm run typecheck`, `npm run lint`, and affected tests before claiming work is complete
- **Autonomous bug fixing**: When given a bug report, investigate logs/errors/tests and fix autonomously — don't ask for hand-holding
- **Self-improvement**: After any user correction, update MEMORY.md with a rule that prevents repeating the mistake

---

> Documentation: [`/docs/04-specification/`](/docs/04-specification/) (specs) | [`/docs/05-implementation/`](/docs/05-implementation/) (impl details)

<!-- gitnexus:start -->

# GitNexus — Code Intelligence

This project is indexed by GitNexus as **PersonalFlow** (57021 symbols, 88126 relationships, 300 execution flows). Use the GitNexus MCP tools to understand code, assess impact, and navigate safely.

> If any GitNexus tool warns the index is stale, run `npx gitnexus analyze` in terminal first.

## Always Do

- **MUST run impact analysis before editing any symbol.** Before modifying a function, class, or method, run `gitnexus_impact({target: "symbolName", direction: "upstream"})` and report the blast radius (direct callers, affected processes, risk level) to the user.
- **MUST run `gitnexus_detect_changes()` before committing** to verify your changes only affect expected symbols and execution flows.
- **MUST warn the user** if impact analysis returns HIGH or CRITICAL risk before proceeding with edits.
- When exploring unfamiliar code, use `gitnexus_query({query: "concept"})` to find execution flows instead of grepping. It returns process-grouped results ranked by relevance.
- When you need full context on a specific symbol — callers, callees, which execution flows it participates in — use `gitnexus_context({name: "symbolName"})`.

## Never Do

- NEVER edit a function, class, or method without first running `gitnexus_impact` on it.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis.
- NEVER rename symbols with find-and-replace — use `gitnexus_rename` which understands the call graph.
- NEVER commit changes without running `gitnexus_detect_changes()` to check affected scope.

## Resources

| Resource                                      | Use for                                  |
| --------------------------------------------- | ---------------------------------------- |
| `gitnexus://repo/PersonalFlow/context`        | Codebase overview, check index freshness |
| `gitnexus://repo/PersonalFlow/clusters`       | All functional areas                     |
| `gitnexus://repo/PersonalFlow/processes`      | All execution flows                      |
| `gitnexus://repo/PersonalFlow/process/{name}` | Step-by-step execution trace             |

## CLI

| Task                                         | Read this skill file                                        |
| -------------------------------------------- | ----------------------------------------------------------- |
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus/gitnexus-exploring/SKILL.md`       |
| Blast radius / "What breaks if I change X?"  | `.claude/skills/gitnexus/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?"             | `.claude/skills/gitnexus/gitnexus-debugging/SKILL.md`       |
| Rename / extract / split / refactor          | `.claude/skills/gitnexus/gitnexus-refactoring/SKILL.md`     |
| Tools, resources, schema reference           | `.claude/skills/gitnexus/gitnexus-guide/SKILL.md`           |
| Index, status, clean, wiki CLI commands      | `.claude/skills/gitnexus/gitnexus-cli/SKILL.md`             |

<!-- gitnexus:end -->

# GBrain — Cross-Session Knowledge

A shared knowledge brain (Supabase + pgvector, 768-d nomic embeddings) accessed via the `gbrain` MCP. It holds decisions, transcripts, docs, and an indexed copy of the PersonalFLOW code — the **same brain** the self-hosted Hermes WebUI reads, so anything captured here is queryable from the browser/phone too.

## Layer division — pick the right tool

| Need                                                               | Use                                                  |
| ------------------------------------------------------------------ | ---------------------------------------------------- |
| "What did we decide / discuss before?" — memory, transcripts, docs | **gbrain** (`search`, `recall`, `query`, `get_page`) |
| Code impact / callers / callees / execution flows (authoritative)  | **GitNexus**                                         |
| Exact string or file                                               | **Grep**                                             |

gbrain's `code_*` surfaces overlap GitNexus but are thinner — GitNexus stays the source of truth for "what breaks if I change X". gbrain wins for narrative memory the code graph doesn't hold.

## Capture habit

When a non-obvious decision lands, persist it with `put_page` (or `extract_facts`) so it survives context resets and shows up in Hermes. This is the cross-session, cross-device complement to local `MEMORY.md`.
