# ADR-0006: Adopt the `node:` protocol for Node built-in imports in `src/`

**Status:** Accepted
**Date:** 2026-06-26
**PR:** #552

## Context

Sonar `typescript:S7772` flags bare Node built-in import specifiers (e.g. `import { join } from 'path'`) as a code smell. PR #528 fixed the three instances in its own relocated files, but the convention was unenforced and the rest of the tree still used bare specifiers (105 specifiers across 56 `src/` files). A bare built-in name can be shadowed by a userland package of the same name and forces an unnecessary `node_modules` resolution step; the `node:` prefix is unambiguous and resolves directly. Without enforcement the codebase would drift back as new files are added.

## Decision

All Node built-in imports under `src/` use the `node:` protocol — covering static `import`, dynamic `import()`, and `require()`. This is enforced in `eslint.config.js` via a `src/**/*.{ts,tsx}`-scoped `no-restricted-imports` regex that matches every built-in (and its subpaths, e.g. `fs/promises`) but deliberately does not match `node:`-prefixed specifiers, so legitimate userland packages like `fs-extra` and `pathe` are not false-flagged.

`tests/` and `scripts/` are intentionally **out of scope** for now: it keeps the diff reviewable and avoids merge conflicts with the ~40 in-flight worktree branches. Sonar continues to gate new-code violations there. Folding them in is a follow-up once the active-worktree count drops.

## Consequences

- New code under `src/` cannot regress to bare built-in imports — lint fails locally and in CI.
- The change is type-neutral: `node:path` and `path` share the same `@types/node` declarations, so no type churn.
- **Maintenance trap:** ESLint flat config *replaces* (does not merge) options for a repeated rule key across matching config blocks. The `src/` block therefore had to re-list the base `no-restricted-imports` patterns (legacy-duplicate bans, the `Entity`-from-`IEntityRepository` ban), and the more specific `src/plugins/**` block carries its **own** copy of the built-in regex because it wins last for those files. Any future scoped `no-restricted-imports` override must repeat every pattern it needs or silently drop the others. Verify by asserting the rule still fires on a known-banned import within each scope.

## Alternatives considered

- **Sonar-only gating (no ESLint rule):** rejected — Sonar only blocks *new-code* violations and runs in CI, giving no local signal and no protection for edits to existing files.
- **Repo-wide codemod including `tests/` and `scripts/`:** rejected for now — large diff plus high merge-conflict risk against many in-flight branches; deferred rather than abandoned.
