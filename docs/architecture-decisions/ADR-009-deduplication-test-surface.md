# ADR-009: Deduplication Test Surface

**Status:** Accepted
**Date:** 2026-05-18
**Deciders:** Architecture Team
**Related:** ADR-008 (Architecture Governance), Epic A3.1 (Domain Ownership)

## Context

The deduplication scoring cluster at `src/services/kg/workflows/deduplication/`
exposes a 2-method facade — `DeduplicationService.findDuplicates(options)` and
`findAllDuplicates(entities, type, threshold)` — over a 32-file
internal pipeline (5 orchestration stages, 2 strategies, 3 normalizers, 4
similarity calculators, a Union-Find clustering helper, a hash-based dedupe-key
service, and a configuration module).

The test suite developed prior to this ADR did not respect the facade. ~12K
lines of unit tests across 22 files poked individual strategies, orchestration
stages, and scoring internals directly:

- `ContactDeduplicationStrategy.test.ts` (1,211 lines) calls
  `strategy.normalizeEntity(...)`, `strategy.getBlockingKeys(...)`,
  `strategy.calculateSimilarity(...)` directly.
- Each orchestration stage (`BlockingService`, `MatchingService`, etc.) has
  its own test file unit-testing internal methods.
- `interfaces.test.ts` (580 lines) is largely tautological — TypeScript already
  enforces the type shapes it asserts.

The consequence: any internal rename (e.g. `normalizeEntity` → `prepareEntity`)
breaks dozens of test files even when the public facade behavior is unchanged.
The test surface had degraded from "what callers can observe" into "what the
implementation happens to do today" — Ousterhout's "interface is the test
surface" principle was violated.

## Decision

**`DeduplicationService.findAllDuplicates(entities, entityType, threshold)` is the
canonical test surface for deduplication behavior.**

1. Behavioral assertions are written as **scenario fixtures** under
   `tests/fixtures/dedup/scenarios/`. Each scenario is one `DedupScenario`
   object pinning one invariant (e.g. "exact email match clusters pairs even
   when names differ"). A single driver test (`scenarios.test.ts`) iterates
   the registry via `describe.each` and runs each scenario through the facade.

2. Tests in `tests/unit/services/kg/workflows/deduplication/` MUST NOT import:
   - `**/deduplication/ContactDeduplicationStrategy`
   - `**/deduplication/CompanyDeduplicationStrategy`
   - `**/deduplication/orchestration/*`
   - `**/deduplication/scoring/*`

3. **Carve-outs** for pure-leaf or different-facade tests:
   - `similarity/SimilarityCalculators.test.ts` — pure numeric primitives;
     `calc.calculate('hello', 'helo').score` is a one-arg-in-one-number-out
     leaf.
   - `clustering/UnionFind.test.ts` — generic data structure, independent of
     dedup domain.
   - `merge/GoldenRecordBuilder.test.ts` — different facade (merge ≠ detect).
   - `config/DeduplicationConfig.test.ts` — config validation surface.
   - `DedupeKeyService.test.ts` — separate hash-based service.
   - `progress/deduplicationProgress.test.ts` — pure stage→percent mapping
     (numbers in, number out); the module lives outside `orchestration/` for
     exactly this reason.
   - `scoring/phoneticMatching.test.ts` — `phoneticSimilarity(a, b)` is
     `(string, string) => number` over `natural.DoubleMetaphone`; no pipeline
     dependency, no state. Unlike the carve-outs above, its module lives
     *inside* a forbidden directory, so the gate exempts it by name via
     `PURE_LEAF_CARVE_OUTS` rather than by location. Added after commit
     `08bad3b81` swapped the encoder under an unchanged similarity ladder and
     moved ~35 of 350 realistic contact pairs across the `0.93`/`0.65` bands
     with no test noticing: facade-level cluster assertions cannot observe a
     `1.0` → `0.8` code-tier change, only the leaf can. `PURE_LEAF_CARVE_OUTS`
     is **not** an extension of `KNOWN_PIERCED_FILES` and must never be used to
     park a strategy or orchestration test.

4. **Enforcement**: `tests/unit/architecture/dedup-test-surface.test.ts`
   maintains a `KNOWN_PIERCED_FILES` allowlist capturing the noncompliant
   baseline at ADR adoption time. The test asserts the actual set of pierced
   files exactly matches the allowlist. **Shrink, never grow.** Adding a new
   violation fails immediately. Removing an offender without making the file
   compliant fails the test.

5. Cleanup is done as a **series of follow-up PRs**, one stage or strategy at
   a time, each shrinking the allowlist toward empty. Adopting the ADR does
   not require a single big-bang deletion.

## Consequences

**Positive:**
- Internal renames stop churning the test suite.
- New developers learn dedup behavior from scenario fixtures rather than from
  reverse-engineering strategy internals.
- The interface IS the test surface (Ousterhout).
- The shrinking-allowlist gate makes progress visible: PR descriptions
  literally show "list shrank from 13 → 12 files."

**Negative:**
- During the transition window (`KNOWN_PIERCED_FILES` non-empty), there are
  two coexisting test styles — facade-driven scenarios AND legacy internal
  pierces. Reviewers must check that new tests use scenarios.
- Some test cases that were granular ("does `getBlockingKeys` emit
  `email_domain:x.com`?") translate to coarser scenario assertions
  ("blocking pairs these two entities"). The translation is lossless at the
  behavioral level but loses internal-state visibility.

**Out of scope** (deferred to follow-up ADRs / PRs):
- Applying the same pattern to other workflow services (merge, search, etc.).
  Each has its own facade and its own test-surface question.
- Mechanical ESLint enforcement: `eslint.config.mjs` currently `ignores`
  `tests/**`. Pulling tests into ESLint scope is a separate, larger change.
  The architecture-test gate provides equivalent enforcement via vitest.

## Adoption history

- **2026-05-18**: ADR adopted. Initial scaffolding lands: scenario format,
  6 invariant scenarios (one per `DedupInvariant`), driver test, architecture
  gate with baseline of 13 pierced files. No legacy tests deleted yet.
- **Future PRs**: each shrinks `KNOWN_PIERCED_FILES` by one entry as the
  corresponding legacy test is ported to scenarios and removed.
