# Architecture Decision Records (ADR-NNNN)

Index of every ADR in this directory on `dev`. Number, title, status, date and PR are copied from each file's own header (`# ADR-NNNN: title`, `**Status:**`, `**Date:**`, `**PR:**`); when a file and this table disagree, the file wins. Regenerate the table from the headers rather than retyping it.

## Numbering

- **Mint the number from `origin/dev` at commit time**, not from your branch or from a draft: run `git fetch origin dev && git ls-tree --name-only origin/dev docs/05-implementation/adr/` and take the next number after the highest. Branch-minted numbers have collided three times: three drafts shared 0050 (now 0050, 0057, 0058), a draft shared 0049 (now 0059), and two committed files shared 0001 (one is now 0060).
- A file that moves keeps its slug and gets a `**Renumbered:**` line under its header saying what it was drafted or committed as. Never reuse a number.
- Numbers ADR-0001 to ADR-0060 are all in use; there are no unused numbers. No number is used twice.
- A separate, older series lives in [`docs/architecture-decisions/`](../../architecture-decisions/) as `ADR-NNN` (three digits, e.g. ADR-011, ADR-013, ADR-014). It is not indexed here, and `ADR-013` there is not `ADR-0013` here.

## Index

| ADR | Title | Status | Date | PR |
| --- | ----- | ------ | ---- | -- |
| [0001](./0001-ephemeral-inferred-connections.md) | Inferred connections are ephemeral; only user decisions persist | Accepted | 2026-06-05 | #494 |
| [0002](./0002-sigma-graphology-knowledge-graph-rendering.md) | Sigma.js + Graphology for Knowledge Graph rendering | Accepted | 2026-06-05 | #78 |
| [0003](./0003-services-tier-database-access-via-repositories.md) | Services tier accesses the database only through repositories | Accepted | 2026-06-07 | #495 |
| [0004](./0004-provider-agnostic-llm-extraction-seam.md) | Provider-agnostic LLM extraction seam with typed-failure error model | Accepted | 2026-06-09 | #508 |
| [0005](./0005-sentrux-layer-direction-gate-and-config-module.md) | Layer-direction architecture gate (sentrux) + layer-neutral `src/config` | Accepted | 2026-06-17 | #528 |
| [0006](./0006-node-protocol-for-builtin-imports.md) | Adopt the `node:` protocol for Node built-in imports in `src/` | Accepted | 2026-06-26 | #552 |
| [0007](./0007-src-import-acyclicity-invariant-and-structural-facade-contracts.md) | `src/` import-graph acyclicity invariant and structural facade contracts | Accepted | 2026-06-30 | #558 |
| [0008](./0008-chat-suggestion-staging-split-persisted-create-vs-in-memory-link.md) | Chat suggestion staging split — persisted `create` proposals vs in-memory `link` staging | Accepted | 2026-07-06 | #587 |
| [0009](./0009-canonical-linkedin-url-identity.md) | Canonical LinkedIn URL as the profile identity key | Accepted | 2026-07-06 | #594 |
| [0010](./0010-linkedin-url-key-top-precedence-dedupe-key.md) | `linkedin_url_key` as the top-precedence dedupe key | Accepted | 2026-07-06 | #595 |
| [0011](./0011-auto-merge-reconcile-fills-only-conflicts-demote.md) | Auto-merge reconciles per field — fills-only writes, conflicts demote to duplicate review | Accepted | 2026-07-07 | #600 |
| [0012](./0012-validate-and-retry-typed-llm-failures.md) | Validate-and-retry with typed failures as the local-LLM output contract | Accepted | 2026-07-07 | #601 |
| [0013](./0013-contact-source-records-raw-layer.md) | Raw source-record layer (`contact_source_records`) for non-destructive identity | Accepted | 2026-07-07 | #604 |
| [0014](./0014-structural-untrusted-content-isolation-in-llm-prompts.md) | Structural isolation of untrusted content in LLM prompts (non-destructive sanitizer) | Accepted | 2026-07-07 | #605 |
| [0015](./0015-aggregation-rules-reversible-merge-substrate.md) | Merge/unmerge as a reversible pairwise-rule store (`aggregation_rules`) | Accepted | 2026-07-07 | #607 |
| [0016](./0016-explainable-fellegi-sunter-matcher-and-blocking-keys-table.md) | Explainable Fellegi-Sunter matcher + dedicated indexed blocking-keys table | Accepted | 2026-07-08 | #609 |
| [0017](./0017-unified-dedup-matcher-single-threshold-source.md) | One dedup scoring engine (UnifiedDedupMatcher) and a single threshold source | Accepted | 2026-07-08 | #610 |
| [0018](./0018-per-field-survivorship-computed-at-read.md) | Per-field survivorship computed at read | Accepted | 2026-07-10 | #611 |
| [0019](./0019-historical-dedup-sweep-split-from-migration.md) | Historical corpus dedup runs as a resumable sweep service, not inside the backfill migration | Accepted | 2026-07-10 | #615 |
| [0020](./0020-matched-linkedin-captures-reconcile-through-diff-apply-engine.md) | Matched LinkedIn captures reconcile through the diff/apply engine via a plugin-context boundary | Accepted | 2026-07-12 | #621 |
| [0021](./0021-multi-provider-calendar-architecture-and-shared-oauth-core.md) | Multi-provider calendar architecture + shared oauth-core kit | Accepted | 2026-07-12 | #622 |
| [0022](./0022-last-verified-at-dedicated-write-path-distinct-from-updated-at.md) | `last_verified_at` is a dedicated verification timestamp, written only by a dedicated path | Accepted | 2026-07-12 | #624 |
| [0023](./0023-provider-agnostic-two-way-sync-engine-and-base-snapshot-status-db.md) | Provider-agnostic two-way sync engine + base-snapshot status DB | Accepted | 2026-07-12 | #626 |
| [0024](./0024-sync-conflicts-first-class-data-conflictsink-boundary.md) | Sync conflicts as first-class durable data behind a ConflictSink boundary | Accepted | 2026-07-13 | #627 |
| [0025](./0025-provider-neutral-resync-first-seam-isfullresync.md) | Provider-neutral resync-first seam (`isFullResync`) — initial sync and recovery are one code path | Accepted | 2026-07-13 | #628 |
| [0026](./0026-cnchangehistory-via-additive-swift-rpc-not-napi-addon.md) | CNChangeHistory as an additive Swift-subprocess RPC, not a new N-API addon | Accepted | 2026-07-13 | #629 |
| [0027](./0027-partial-employment-date-comparison-vs-storage-representation.md) | Dual comparison-vs-storage representation for partial employment dates | Accepted | 2026-07-13 | #636 |
| [0028](./0028-legacy-observations-schema-repaired-via-detect-and-remap-forward-migration.md) | Legacy `observations` schema drift is repaired via a detect-and-remap forward migration, not fixed in place | Accepted | 2026-07-14 | #648 |
| [0029](./0029-migrations-self-contained-no-relative-value-imports.md) | Migrations are self-contained — no relative value imports from the app tree | Accepted | 2026-07-16 | #651 |
| [0030](./0030-linkedin-dma-independent-second-oauth-identity.md) | LinkedIn DMA as a fully independent second OAuth identity | Accepted | 2026-07-17 | #658 |
| [0031](./0031-linkedin-capture-diagnostics-via-extension-push.md) | LinkedIn capture diagnostics reach the app by extension push, not app poll | Accepted | 2026-07-24 | Story 57.2 (Diagnostics Panel) |
| [0032](./0032-cloud-ai-tier-behind-shared-build-time-feature-flag.md) | The cloud AI tier is withdrawn behind a shared build-time feature flag, enforced at every runtime resolution point | Accepted | 2026-08-10 | #753 |
| [0033](./0033-ipc-three-mirror-contract-enforced-by-attributed-baseline-ratchet.md) | The IPC three-mirror contract is enforced by an attributed baseline ratchet that fails in both directions | Accepted | 2026-08-10 | #755 |
| [0034](./0034-extension-capture-gated-by-own-consent-type-and-tofu-origin-pin.md) | Extension capture is gated by its own consent type and a trust-on-first-use origin pin | Accepted | 2026-08-10 | #756 |
| [0035](./0035-macos-app-intents-are-a-broker-rpc-client-not-a-second-writer.md) | macOS App Intents are a broker JSON-RPC client, never a second knowledge-graph writer | Accepted | 2026-08-25 | #830 |
| [0036](./0036-component-size-limits-split-hard-file-limit-from-ratcheted-function-limit.md) | Component size limits split into a hard file limit and a ratcheted function limit | Accepted | 2026-08-28 | #834 |
| [0037](./0037-stdio-mcp-stdout-reserved-for-transport-via-first-import-guard.md) | In the stdio MCP process, stdout is reserved for the transport and enforced by a first-import guard | Accepted | 2026-09-03 | #843 |
| [0038](./0038-shared-consent-interlock-seal-gated-absence-and-unavailable-code.md) | Integration consent gates share one pure interlock with seal-gated absence and a distinct unavailable code | Accepted | 2026-09-13 | #879 |
| [0039](./0039-sync-engine-scoped-by-source-not-connector.md) | Scope the sync engine by source, not by connector | Accepted | 2026-10-03 | #904 |
| [0040](./0040-strict-plugin-boundary-via-plugins-core-reexports-and-generic-consent-gate.md) | New plugins take a strict boundary, reaching the connector contract and consent gating only through `src/plugins/core` | Accepted | 2026-10-06 | #918 |
| [0041](./0041-plugin-contact-sync-as-host-composed-connector-bound-capability.md) | Plugins get contact sync as a host-composed, connector-bound `PluginContext.contactSync` capability | Accepted | 2026-10-15 | #960 |
| [0042](./0042-graph-wide-rollups-reuse-per-entity-pure-evaluator.md) | Graph-wide rollups reuse the per-entity pure evaluator over bulk-loaded inputs | Accepted | 2026-10-16 | #962 |
| [0043](./0043-sync-connector-per-write-capability-seam-canwriteremote-defers-not-fails.md) | Sync connectors gate remote writes per call through `canWriteRemote()`; a declined write is deferred, not failed | Accepted | 2026-10-16 | #966 |
| [0044](./0044-user-dispositions-as-immutable-observations-with-read-through-merge-inheritance.md) | User dispositions are immutable observations, inherited read-through across merges | Accepted | 2026-10-16 | #967 |
| [0045](./0045-empty-full-resync-held-unless-connector-confirms-genuine-empty.md) | An empty full resync is held unless the connector proves the remote is empty (`confirmsGenuineEmpty`) | Accepted | 2026-10-16 | #969 |
| [0046](./0046-single-user-by-construction-multi-user-paths-deleted-not-fixed.md) | PersonalFLOW is single-user by construction; uncalled multi-user code is deleted, not fixed | Accepted | 2026-10-16 | #972 |
| [0047](./0047-custom-attribute-values-live-in-a-typed-satellite-not-entity-properties.md) | Custom attribute values live in a typed satellite, not in `entities.properties` | Accepted (2026-10-19, Olivier) | 2026-10-17 | #975 (proposed) |
| [0048](./0048-field-update-observations-are-the-single-value-history.md) | `field_update` observations are the single value history for built-in and custom fields | Accepted (2026-10-19, Olivier) | 2026-10-17 | #975 (proposed) |
| [0049](./0049-entity-property-writes-go-through-one-audit-choke-point.md) | Entity property writes go through one audit choke point that joins the caller's transaction and audits only record types | Accepted | 2026-10-18 | #981 |
| [0050](./0050-non-graph-entity-kinds-share-kg-tables-behind-one-hidden-kinds-list.md) | Non-graph entity kinds share the KG tables behind one hidden-kinds list | Accepted | 2026-10-18 | #988 |
| [0051](./0051-graph-changes-leave-services-through-an-injected-after-commit-port.md) | Graph changes leave services through an injected, after-commit port | Accepted | 2026-10-18 | #984 |
| [0052](./0052-relationship-strength-is-a-derived-satellite-refreshed-by-a-domain-scheduler.md) | Relationship strength is a derived satellite refreshed by a domain scheduler | Accepted | 2026-10-18 | #985 |
| [0053](./0053-record-timeline-is-a-merged-read-model-with-per-source-keyset-paging.md) | Record timeline is a merged read model with per-source keyset paging | Accepted | 2026-10-18 | #986 |
| [0054](./0054-interactions-are-channel-neutral-one-envelope-one-recorder.md) | Interactions are channel-neutral: one message envelope, one recorder | Accepted | 2026-10-19 | none yet (gates milestone 1 of `replica/spark/architecture.md`) |
| [0055](./0055-sender-screening-rules-are-a-satellite-keyed-by-handle.md) | Sender screening rules are a satellite keyed by handle | Accepted | 2026-10-19 | none yet (gates milestone 3 of `replica/spark/architecture.md`) |
| [0056](./0056-ipc-handlers-declare-required-services-via-factory-requires-option.md) | IPC handlers declare required services via the factory's `requires` option | Accepted | 2026-10-24 | #1007 |
| [0057](./0057-record-filters-are-a-typed-ast-compiled-fail-closed-to-parameterised-sql.md) (renumbered) | Record filters are a typed AST compiled fail-closed to parameterised SQL | Accepted | 2026-10-18 | #982 |
| [0058](./0058-task-reminders-use-a-single-timer-domain-scheduler-with-a-persisted-watermark.md) (renumbered) | Task reminders use a single-timer domain scheduler with a persisted watermark | Accepted | 2026-10-18 | #989 |
| [0059](./0059-task-due-dates-are-caller-zoned-utc-instants-parsed-by-a-pure-kg-task-channel.md) (renumbered) | Task due dates are caller-zoned UTC instants, parsed by a pure `kg:task:` channel | Accepted | 2026-10-18 | #987 |
| [0060](./0060-email-header-envelope-plugin-capability.md) (renumbered) | Header-only email envelope as an optional plugin capability, with tag-link suggestions modeled as relationship suggestions | Accepted | 2026-06-10 | #518 |
