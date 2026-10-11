# ADR-0016: Explainable Fellegi-Sunter matcher + dedicated indexed blocking-keys table

**Status:** Accepted
**Date:** 2026-07-08
**PR:** #609

## Context

Deduplication scored candidate pairs with an opaque composite score: a single number with no per-field justification, so a reviewer could not see *why* two contacts were flagged, and downstream stories (52.4 unification, 52.6 review panel) had no structured breakdown to render or consume. That composite scorer is mutation-gated (Stryker baseline 49.88%, `break=44`) and heavily tested, so replacing it wholesale in one story would put that baseline at risk and make the change hard to review.

Separately, candidate generation needed an index-backed lookup. Deriving blocking keys on the fly, or ORing several normalized columns on the `entities` table, would either force a full scan or churn the core schema.

## Decision

Introduce a **Fellegi-Sunter probabilistic record-linkage matcher** (`src/services/kg/workflows/deduplication/scoring/FellegiSunterMatcher.ts`) as a **new, isolated, additive module** — the composite scorer, `DetectionPipeline`, and `ClusteringService` are left byte-untouched. Each comparison field contributes a signed `log2(m/u)` weight (agree / disagree / missing); the summed log-odds `totalScore` maps through a logistic to a 0–1 `normalizedScore` classified into three bands against the **single existing `thresholds` config** (auto 0.93 / review 0.65 — no second default). Every result carries a per-field `fieldBreakdown[]` ("why flagged"), shape-compatible with `duplicate_group_members.field_scores`. Hand-set m/u priors live in `DeduplicationConfig.fellegiSunter`, each documented, with a Splink+DuckDB offline-recalibration path noted. AC4 rules bake in: same-source pairs (via 52.1 `connector`) force `review`; `keep_separate` pairs (via 52.2 `isKeepSeparate`) become `no_match` and are never surfaced.

Blocking keys get a **dedicated `contact_blocking_keys` table** (migration `20260709000000`), one row per entity, with a single-column index per key (`idx_cbk_*`). `BlockingKeyRepository.getCandidates` is built as a **UNION of per-key index-backed equality selects** (not a multi-column OR, which SQLite would resolve as a full scan), proven by an `EXPLAIN QUERY PLAN` test. `BlockingKeyService` reuses the existing normalizers (email/phone-E.164/name/company-domain/linkedin) plus `natural` v8's `DoubleMetaphone` for `name_dm` — never reimplementing normalization. A non-fatal population tap in `ContactWorkflowFacade.createContact` keeps the table live (mirroring 52.1's source-record tap); historical backfill rides with 52.7. `natural` ^8.1.1 (pure-JS, bundles its own types) is added as a dependency now.

## Consequences

- Reviewers and story 52.6 now get a structured, explainable per-field breakdown; 52.4 gets the single matcher to point all three ingest paths at.
- The additive split keeps the mutation-gated composite scorer safe and the diff reviewable, at the cost of two engines coexisting until 52.4 unifies them.
- Two deliberate deferrals to **52.4**: (1) retiring the legacy hand-rolled `doubleMetaphone` inside `ContactDeduplicationStrategy` (swapping it in isolation would change composite-scorer behavior with no interim benefit); (2) live wiring of `DetectionPipeline`/`ClusteringService` through the FS matcher and populating `field_scores` from the breakdown.
- The blocking table is a satellite of `entities` (FK CASCADE), so no core-schema churn; the UNION-per-key query pattern must be preserved on any future edit or index use is lost.

## Alternatives considered

- **Replace the composite scorer now** — rejected: risks the Stryker baseline and bloats the diff; unification is explicitly 52.4's job.
- **Indexed normalized columns on `entities`** instead of a dedicated table — rejected to avoid core-schema churn on the hottest table.
- **Single OR-joined candidate predicate** — rejected: SQLite falls back to a full table scan; the UNION-of-per-key-selects form keeps every branch on its index.
- **Defer adding `natural`** to 52.4 — rejected: the new matcher and `name_dm` key need `DoubleMetaphone` now; the bundle cost is accepted up front.
