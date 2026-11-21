# CLAUDE.md - PersonalFLOW Knowledge Graph CRM

This file provides guidance to Claude Code when working with PersonalFLOW.

## Product Overview

PersonalFLOW is a **privacy-focused desktop CRM** using **Knowledge Graph-first architecture**. All data lives as entities and relationships in a graph structure whose core is **entities, relations, observations** (plus satellite tables — enumerate `src/database/migrations/` for the full schema).

**Stack**: enumerate `package.json` — it is the version truth. Never trust hardcoded versions in prose (they drift; e.g. current majors are Electron 42 / TS 6, not older numbers a doc may cite).

**Architecture**: service facades + factory-pattern IPC handlers + repository pattern — enumerate `src/electron/handlers/migrated/` for the handler set rather than trusting a file count.

> Full vision: [`/docs/00-vision/`](/docs/00-vision/) | Architecture spine: [`/_bmad-output/planning-artifacts/architecture.md`](/_bmad-output/planning-artifacts/architecture.md)

## Critical Rules

### Naming Conventions

**Backend uses `snake_case`, Frontend uses `camelCase`** — this is non-negotiable.

- SQL/services/handlers: `first_name`, `is_current`, `linkedin_url`
- React/hooks/components: `firstName`, `isCurrent`, `linkedinUrl`
- Typed IPC clients (`src/renderer/src/ipc/`) and residual preload helpers convert at the bridge — never inside services (AD-5)

> Complete guide: [`/docs/04-specification/patterns/naming-conventions.md`](/docs/04-specification/patterns/naming-conventions.md)

### Branding

Product name is **PersonalFLOW** (capital FLOW) in all user-facing text. Exceptions: npm package `personalflow`, appId `com.personalflow.crm`, GitHub repo `PersonalFlow`, code identifiers like `PersonalFlowField`.

### i18n

ALL user-facing strings must use translation keys via `useTranslation()`. No hardcoded text.

### React Keys

ALWAYS use stable IDs (`item.id`, `emp.relationId`), NEVER array indices.

### Accessibility

ALWAYS include `DialogDescription` in modals (use `sr-only` class if visually hidden). Icon-only buttons need `aria-label`. Full checklist: `src/renderer/CLAUDE.md`.

### Import Patterns

```typescript
import type { Entity } from '../services/kg/EntityService.types'; // Production: type-only
import { EntityService } from '../services/kg/EntityServiceFacade'; // Tests: import facade
```

### Options Object Pattern

Functions with >4 parameters must use an options object (ESLint `max-params` rule, max 5).

## Source-of-Truth Map (trust in this order)

When code and prose disagree, trust the code path named here — not a count, a snapshot, or an older doc. Enumerate directories; never trust a hardcoded file count.

- **Architecture spine** → `_bmad-output/planning-artifacts/architecture.md` (re-distilled 2026-09-02, AD-1..AD-20). Nested `CLAUDE.md` files are layer-local traps and must not contradict those ADs. The 2026-02-04 Electron-38 snapshot of this file is superseded. `docs/04-specification/00-architecture-overview.md` and `01-service-architecture.md` remain **SUPERSEDED**.
- **Schema** → `src/database/migrations/` is canonical (enumerate the directory — don't trust a count). The root `knowledge-graph-schema.sql` is **DEAD/removed** (it described a schema that never ran — wrong table names, columns, and type enum); never read it.
- **Live LLM prompts** → inline strings in `src/services/kg/transformers/extraction/*`, `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts`, and `src/services/kg/intelligence/nl-query-prompts.ts`. `src/prompts/*.yaml` + `PromptLoader` are **DEAD/removed** — there is no YAML-driven prompt system, and `src/electron/ai-worker/` no longer exists.
- **Dedup thresholds & merge semantics** → canonical files and the provenance-vs-stored-values split are documented in `src/services/kg/CLAUDE.md`; the short version: `DeduplicationConfig.ts` (auto-merge `0.93` / review `0.65`) and `MergeOperationsService.ts` win over any other value or doc in the tree.
- **Service layout** → facades + factory handlers + repositories — enumerate `src/services/kg/`, `src/electron/handlers/migrated/`, `src/repositories/`. Do not implement the old "7 services / 3 tables" model.
- **Root `*_ANALYSIS.md`** (`TECHNICAL_DEBT_ANALYSIS.md`, `TEST_DEBT_ANALYSIS.md`, `PERFORMANCE_ANALYSIS.md`) → **HISTORICAL (2025-11)**; do not cite as current.
- **`instructions/`** → **HISTORICAL** early brief (REST / LangChain). See `instructions/README.md`. Live guidance is this file + nested `src/**/CLAUDE.md`.

## Architecture

### Nested guides (auto-loaded when editing under each dir — read proactively when planning)

- `src/services/CLAUDE.md` — backend/service conventions | `src/services/kg/CLAUDE.md` — KG layer + dedup/merge traps
- `src/electron/CLAUDE.md` — IPC handler ritual | `src/repositories/CLAUDE.md` — repo coverage gate
- `src/renderer/CLAUDE.md` — React/frontend | `src/database/CLAUDE.md` — migrations
- `tests/CLAUDE.md` — vitest projects + CI split | `extensions/linkedin/CLAUDE.md` — Chrome extension

Layer layouts are not listed here — enumerate the directories, and read the nested guide above for the layer you are touching (it holds the traps the file tree can't show).

**Specs**: `specs/NNN-feature/` dirs (spec-kit layout: `spec.md`, `plan.md`, `tasks.md`, `contracts/`) hold per-feature contracts and design — check there before inventing types. `/src/electron/contracts/` does NOT exist.

**Plugin boundary**: `src/plugins/**` receives host capabilities via **`PluginContext`** (`src/plugins/core/types.ts`) — ADR-011 removed the old `IPluginContext` name. ESLint `no-restricted-imports` blocks only **absolute-path** imports of `src/services/**` / `src/repositories/**`, with `allowTypeImports: true`; **relative** imports are deliberately exempt (rationale inline in `eslint.config.js`), and ~100 exist today, so a relative import is not a violation. `src/plugins/core/` is exempt entirely. The real smell is a plugin **constructing** a core service (`new ConsentService(...)` in `AppleContactsSyncService`) instead of receiving it injected — see `appleConsentGate` for the preferred shape.

## Key Patterns

Pattern detail lives in the nested guide for the layer it applies to — modal step-data flow and the a11y checklist in `src/renderer/CLAUDE.md`, soft-delete/temporal semantics in `src/services/kg/CLAUDE.md`.

> Full patterns: [`/docs/04-specification/patterns/kg-development-patterns.md`](/docs/04-specification/patterns/kg-development-patterns.md) | [`/docs/04-specification/patterns/component-patterns.md`](/docs/04-specification/patterns/component-patterns.md)

## Development Workflow

### Commands

Enumerate `package.json` scripts — they are the truth. Non-obvious ones: `test:dev` (fast local runs: plain `vitest run`), `lint:prune` (prunes stale eslint suppressions — two suppression files exist), `test:integration` (PR CI runs a related, **blocking** subset — still run the full suite locally when unsure), `check:epic-close` (run `npm run check:epic-close -- <epic>` before an epic retrospective: reconciles story/spec/tracker/epic-file statuses and checks each done story's `final_revision` reached dev; on demand, not CI).

**CI gates a PR must clear** (beyond typecheck/lint): diff coverage ≥80% on changed lines (ADR-014, enforcing — `scripts/diff-coverage.cjs`); `check:repo-coverage` (every repository class needs a test); `check:components` (component size limits); `check:circular` (madge); related integration (`Integration (related)`, enforcing); Stryker `mutation:diff` with `MUTATION_ENFORCE=1` (enforcing on allowlisted hot paths). Details: `tests/CLAUDE.md`.

### Git Flow

Protected branches: `main` (production), `dev` (integration) — no direct push.

- `feature/<name>` from `dev` | `release/<version>` from `dev` | `hotfix/<name>` from `main`
- Commands: `/feature`, `/release`, `/hotfix`, `/finish`, `/flow-status`

### Issue Tracking & Review

- Follow-up work is tracked in `_bmad-output/implementation-artifacts/deferred-work.md` and `sprint-status.yaml`. Beads (`bd`) was removed on 2026-10-15; its issues, including the still-open ones, are archived in `beads-archive.md` in the same directory, so `PersonalFlow-xxx` IDs resolve there. End-of-session "Landing the Plane" ritual: see `AGENTS.md`.
- Code review checklist: **`REVIEW.md`** (repo root) — used by `/code-review`, human reviewers, and CI reviewers.

### Planning Documents

Create in `/.scratch/` (git-ignored) during development. Move to `/docs/04-specification/` or `/docs/05-implementation/` when done. Delete from `.scratch/`.

## Important Reminders

- All changes MUST pass TypeScript and ESLint checks before commit
- **Verify before done**: Run `npm run typecheck`, `npm run lint`, and affected tests before claiming work is complete
- **Autonomous bug fixing**: When given a bug report, investigate logs/errors/tests and fix autonomously — don't ask for hand-holding
- **Self-improvement**: After any user correction, update MEMORY.md with a rule that prevents repeating the mistake

### Pragmatic Programmer principles

- **Fix small problems as soon as you see them** (no broken windows). A stale comment, a dead import, a wrong i18n key, a typo or an obviously wrong line in a file you are already touching gets fixed in the same change, not logged. Only problems that are too big, risky or out of scope for the current change go to `deferred-work.md` as a DW entry.
- **Prototype to learn, tracer bullets to ship.** A prototype answers one question (does this API behave as assumed, is this layout usable, is this query fast enough) and is thrown away: keep it in `.scratch/` or a throwaway branch, never merge it. Shipping work is built as a tracer bullet: a thin, production-quality slice that runs end to end through the real layers (UI → typed IPC client → handler → service → repository → SQLite), with tests, then widened. Don't build one layer fully before the path works end to end.

---

> Documentation: [`/docs/04-specification/`](/docs/04-specification/) (specs) | [`/docs/05-implementation/`](/docs/05-implementation/) (impl details)

# GBrain — Cross-Session Knowledge

A shared knowledge brain (Supabase + pgvector, 768-d nomic embeddings) accessed via the `gbrain` MCP. It holds decisions, transcripts, docs, and an indexed copy of the PersonalFLOW code — the **same brain** the self-hosted Hermes WebUI reads, so anything captured here is queryable from the browser/phone too.

## Layer division — pick the right tool

| Need                                                               | Use                                                  |
| ------------------------------------------------------------------ | ---------------------------------------------------- |
| "What did we decide / discuss before?" — memory, transcripts, docs | **gbrain** (`search`, `recall`, `query`, `get_page`) |
| Code impact / callers / callees / call paths (authoritative)       | **CodeGraph** (`codegraph_explore`)                  |
| Exact string or file                                               | **Grep**                                             |

gbrain's `code_*` surfaces overlap CodeGraph but are thinner — CodeGraph stays the source of truth for "what breaks if I change X". gbrain wins for narrative memory the code graph doesn't hold.

**GitNexus is gone.** Do not call `gitnexus_*` tools, read `.claude/skills/gitnexus/`, or treat a missing GitNexus MCP as a gap. The replacement is **CodeGraph** (`.codegraph/`).

## CodeGraph

- One tool: `codegraph_explore` (MCP) or `codegraph explore "<question or symbols>"` / `codegraph node <symbol|file>` (shell).
- Reach for it **before** grep/find when locating code or checking who calls what. One call returns verbatim line-numbered source plus call paths and blast radius.
- It reports what it found, not what it missed. For negative or exhaustive claims ("nothing else calls X", "this is dead"), confirm with grep before asserting.
- **Check freshness first.** The file watcher only runs while the CodeGraph daemon is alive, and it exits after 5 minutes idle — so anything landing while it is down (`git pull`, another worktree, overnight work) is silently missed. A stale index does not error; it answers "no indexed file matches" for code that exists. Run `codegraph sync` (incremental, ~1s) after pulling or at session start; `codegraph status` shows the current state.

## Capture habit

When a non-obvious decision lands, persist it with `put_page` (or `extract_facts`) so it survives context resets and shows up in Hermes. This is the cross-session, cross-device complement to local `MEMORY.md`.
