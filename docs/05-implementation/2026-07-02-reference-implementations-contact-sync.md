# Reference Implementations — Contact Sync, Identity Resolution, Golden Record, Freshness

**Date:** 2026-07-02 · Companion to [`2026-07-02-architecture-review-unknown-unknowns.md`](./2026-07-02-architecture-review-unknown-unknowns.md) · Researched ahead of the Apple Contacts sync rework and the new Outlook contact sync.

Every mature system studied converges on the same architecture. The short version:

> **Keep one immutable record per (person × source). Never merge destructively — link. Compute the "golden" unified view at read time from a per-field survivorship config. Sync each source with an opaque server token, treat full-resync as a first-class path, and never use wall clocks to decide conflicts.**

| Problem | Best reference | Core idea to copy | Informs |
|---|---|---|---|
| Multi-source identity | **Android ContactsContract** | RawContacts per source + computed aggregate + pairwise exception rules | #563 #564 #570 #571 |
| Non-destructive merge | **Apple unified cards** | Merge is a read-time *view* with its own synthetic ID | #570 |
| Match scoring | **Fellegi-Sunter / Splink** | Blocking keys → per-field log-odds → two thresholds (auto / suggest) | #571 |
| Field survivorship | **Reltio OV / Salesforce Data Cloud** | Per-field strategy config, winner computed at read | #570 |
| Two-way sync core | **vdirsyncer** | Status DB (base snapshot) + a complete decision table | Apple + Outlook sync |
| Outlook delta | **MS Graph delta query** | deltaLink per folder, tombstones, 410-resync | Outlook sync |
| Apple delta | **CNChangeHistoryFetchRequest** | Change tokens + `transactionAuthor` echo suppression | Apple sync |
| Job-change freshness | **UserGems / Dex** | Cadence-based snapshot diff → confidence → human-confirmed *event* | #567 #568 |
| Compliant LinkedIn data | **LinkedIn DMA Portability API** | Consented connections snapshot (EEA/CH only) | product roadmap |
| Prompt evals | **promptfoo** | Native Transformers.js/ONNX provider + derived F1 metrics | #569 |

---

## 1. Identity resolution & merge (#563, #564, #570, #571)

### Android ContactsContract — THE reference architecture

Three tables ([Contacts Provider guide](https://developer.android.com/guide/topics/providers/contacts-provider)):

- **RawContacts** — one row per person *per account/source*; each sync adapter owns exactly its own rows. Apps may NOT insert into the aggregate `Contacts` table (`insert()` throws).
- **Contacts** — provider-managed aggregates; a computed, reversible grouping (a pointer column recomputed on data change).
- **Data** — every field is a row with `RAW_CONTACT_ID` provenance and a mimetype. Even the display name is just a Data row.

Matching (verified in AOSP [`ContactAggregator2.java`](https://github.com/aosp-mirror/platform_packages_providers_contactsprovider/blob/master/src/com/android/providers/contacts/aggregation/ContactAggregator2.java) / [`RawContactMatcher.java`](https://github.com/aosp-mirror/platform_packages_providers_contactsprovider/blob/master/src/com/android/providers/contacts/aggregation/util/RawContactMatcher.java)):

1. User exception rules override everything.
2. Identity + name matches accepted at score ≥ **70** (primary threshold); email/phone matches at ≥ **50** (secondary). `PHONE/EMAIL/IDENTITY_MATCH_SCORE = 71` — a shared email/phone alone is enough only in the secondary pass; weak matches become **suggestions**, never auto-merges (`SCORE_THRESHOLD_SUGGEST = 50`).
3. Components are merged **only when their account sets are disjoint** — two records from the *same* source are never auto-joined (same-source duplicates are the source's problem).

**AggregationExceptions** — user merge intent as pairwise rules `(raw_contact_1, raw_contact_2, type)` with `KEEP_TOGETHER` / `KEEP_SEPARATE` / `AUTOMATIC`. Manual merge/split in the Contacts app just writes these rows; source records are never mutated. One table = manual merge + "not a duplicate" dismissal + permanent undo, and KEEP_SEPARATE pairs feed the matcher as hard negatives.

Sync metadata per RawContact: `DIRTY` (auto-set on local writes, *not* set when the writer passes `CALLER_IS_SYNCADAPTER` — echo suppression), `VERSION` (monotonic change counter), `SOURCE_ID` (stable server ID), `SYNC1..4` (adapter-private columns for etags), `DELETED` (tombstone held until the sync adapter confirms server-side deletion).

### Apple unified cards — merge as a read-time view

"A unified contact is an **in-memory, temporary view** of the set of linked contacts" ([Contacts framework](https://developer.apple.com/documentation/contacts)). Linked cards are never destructively merged; the unified card gets its own synthetic identifier; edits are copied back only to source cards that already carry that field. Fetches return unified contacts by default; `shouldUnifyResults=false` gives sync code the raw per-source records.

### Match scoring — Fellegi-Sunter, in ~200 LOC of TypeScript

[Splink v4](https://github.com/moj-analytical-services/splink) (MoJ, MIT, active — v4.0.16 2026-03) is the OSS gold standard: blocking rules → per-comparison m/u log-odds weights → summed score → thresholds, with per-pair explainability (weight waterfall). No JS port exists and none is needed at PersonalFLOW's scale (10³–10⁴ contacts):

- Precompute indexed blocking-key columns: `email_norm`, `phone_e164`, `name_dm` (double-metaphone), `company_domain`, **`linkedin_url_norm`**.
- Score candidate pairs with per-field weights (Android's tiers are a sane prior: identity/email/phone ≈ decisive; name-only must be strong).
- Two thresholds: auto-aggregate / suggest (→ existing `DuplicateGroupRepository` queue).
- npm stack: [`natural`](https://www.npmjs.com/package/natural) v8 (active; Jaro-Winkler + DoubleMetaphone — replaces the hand-rolled Metaphone in `ContactDeduplicationStrategy.ts:57-187`), [`fastest-levenshtein`](https://www.npmjs.com/package/fastest-levenshtein). Optionally calibrate weights offline with Splink + DuckDB on an export — dev-time tool, not a runtime dependency.

### Survivorship — small vocabulary, per field, computed at read

- **Reltio**: survivorship strategies (recency default, frequency, source priority, aggregation/union, oldest) are config per attribute group, and the "Operational Value" is **computed at read time** — all contributing values are stored; rule changes retroactively re-decide every golden record with no migration ([docs](https://docs.reltio.com/en/model/consolidate-data/design-survivorship-rules/survivorship-rules)).
- **Salesforce**: *matching rules* (is it the same person?) are separate objects from *duplicate rules* (what do we do about it — alert/block/report). Data Cloud reconciliation = last-updated / most-frequent / source-priority, object-level with per-field overrides.
- Minimal config for a single-user CRM:

```
default:            source_priority [manual > apple > linkedin > gmail], tiebreak most_recent
emails/phones/urls: union (dedupe by normalized value, one primary)
job_title/company:  source_priority [manual > linkedin > gmail_signature], tiebreak most_recent
photo:              highest_resolution, tiebreak source_priority
+ per-field manual pin ("super primary") that always wins
```

### Cautionary tales

- **HubSpot**: primary-record-wins merge, **cannot be undone** — an entire third-party "emergency unmerge" market exists. Since 2025 merges even mint a new record ID, breaking external references. Their good ideas: typed per-field exceptions (secondary email is *demoted*, never dropped; `created_at` = earliest; monotone fields take max) and a `merged_record_ids` breadcrumb.
- **Attio**: merge permanently deletes the losing record. Same trap.
- **folk**: best merge-review UX — shows *why* records were flagged, keeps all values, user star-picks the primary per multi-value field.
- **Monica HQ** (OSS personal CRM): merge feature requested since 2017, still open — there is no OSS personal-CRM reference to crib from; the graph model already puts PersonalFLOW ahead.

---

## 2. Sync engine (Apple rework + new Outlook connector)

### The shared core: vdirsyncer's algorithm

Verified from source ([`vdirsyncer/sync/__init__.py`](https://github.com/pimutils/vdirsyncer/blob/main/vdirsyncer/sync/__init__.py), [design doc](https://unterwaditzer.net/2016/sync-algorithm.html)). Status DB = base snapshot after last successful sync:

```sql
CREATE TABLE status (
  ident TEXT PRIMARY KEY,          -- item UID
  href_a TEXT, href_b TEXT,        -- per-side locator
  hash_a TEXT, hash_b TEXT,        -- normalized-content hash
  etag_a TEXT, etag_b TEXT         -- cheap per-side version stamp
);
```

Per run: (1) list each side; etag changed → fetch + hash; **changed = etag differs AND content hash differs** (kills ping-pong from cosmetic server rewrites). (2) **StorageEmpty rail**: if old status non-empty and one side is suddenly empty → abort (prevents an account glitch from mass-deleting the other side). (3) Decision table over every ident: both changed → conflict (policy: a-wins / b-wins / surface — never silent content merge); one changed → copy; present-A/missing-B + A changed → upload (modified beats stale delete = resurrection); + A unchanged → propagate deletion. (4) Per-item status commit with rollback, so failures retry next run.

**For PersonalFLOW**: implement this once as a shared sync core over a `sync_status` table; Apple and Outlook connectors only translate provider events into `(created|updated|deleted, ident, payload)` streams. Delta feeds replace the full `list()` scan; classification logic transfers unchanged.

### Outlook: Microsoft Graph delta query (the only door — EWS is blocked from 2026-10-01)

- Documented endpoint is **per-folder**: `GET /me/contactFolders/{id}/contacts/delta` (+ [`contactFolder: delta`](https://learn.microsoft.com/en-us/graph/api/contactfolder-delta?view=graph-rest-1.0) to track folders). Walk `@odata.nextLink` pages → store the final `@odata.deltaLink` — the client persists exactly one opaque string per folder.
- Changes: creates = full resource; updates = `id` + at least changed props; deletes = `"@removed"` tombstones. Docs mandate: no ordering guarantees, entities can repeat, **"your application must be prepared for replays"** → idempotent upsert by `id`.
- **Token expiry is guaranteed, not an edge case**: `syncStateNotFound` / `410 Gone` (with a fresh empty-token URL in `Location`) → full resync. Initial sync == resync with empty token; build that path first.
- Photos do NOT come through delta (separate `/photo/$value` fetch per flagged contact); `$expand` of extended properties on delta is broken.
- Throttling: **10,000 req / 10 min / mailbox, 4 concurrent**. Serialize photo fetches; respect `Retry-After`.
- Webhooks: max lifetime &lt; 7 days, need a public HTTPS endpoint — impractical for a desktop app. Poll delta on interval + app-focus. (Even Graph's own docs position webhooks as only a "sync now" ping; state flows exclusively through the token chain. Nylas v3 rebuilt on exactly this pattern.)
- EWS retirement: [blocking begins 2026-10-01](https://techcommunity.microsoft.com/blog/exchange/retirement-of-exchange-web-services-in-exchange-online/3924440).

### Apple: CNChangeHistoryFetchRequest (macOS 10.15+) — the existing TODO is the right plan

`MacContactsBridgeAppleScript.ts:489` already carries `TODO: Implement delta sync using CNChangeHistoryFetchRequest`; today the hash-based full-scan fallback is what runs, with a SHA-256 masquerading as `change_token`. The real API:

- Fetch with `startingToken`; persist the token **from the fetch result**. Empty token → `CNChangeHistoryDropEverythingEvent` + add-events for everything — initial sync and resync are the same code path.
- Event types: Add/Update/DeleteContact (delete = identifier-only tombstone), group events (opt-in), DropEverything. The system coalesces redundant events.
- **Echo suppression is built in**: write with `CNSaveRequest.transactionAuthor = "PersonalFLOW"`, fetch history with `excludedTransactionAuthors: ["PersonalFLOW"]` — your own writes never come back as remote changes.
- Token invalidation is explicit (`changeHistoryExpired` / `changeHistoryInvalidAnchor` in `CNError.Code`) → clear token, resync. `CNContactStoreDidChange` notification = wake-up signal.
- **Gotcha**: the enumerator API is Objective-C-only (not exposed to Swift) — fine for a Node N-API addon, which is ObjC++ anyway. [`node-mac-contacts`](https://github.com/codebytere/node-mac-contacts) (by an Electron maintainer) wraps CNContactStore + change notifications but not change history — extend that pattern.
- `shouldUnifyResults=false` for sync (operate on per-container source records); store Apple's per-container contact identifier + container id on the source link; treat Apple's own unified-card linkage as advisory dedup input.

### Cross-cutting invariants (every system studied)

1. **Tombstones everywhere** — deletion is an event to record and propagate, then GC; never just a missing row. Keep source tombstones until every target acknowledged them (Android holds `DELETED` rows until the adapter confirms).
2. **No wall clocks in sync decisions** — opaque server tokens, version counters, content hashes. Timestamps are for display only. (CouchDB goes further: conflicts are first-class stored siblings with a deterministic winner, resolved lazily — the right model for PersonalFLOW's conflict queue.)
3. **Idempotent full-resync as a first-class path** — Graph 410, Apple DropEverything, CardDAV invalid-sync-token (RFC 6578) all *design* token loss as expected. Resync must be pure reconciliation (upsert by stable source id + mark-and-sweep guarded by the StorageEmpty rail), never wipe-and-reimport — otherwise it destroys local-only KG data.
4. **Echo suppression in both directions** — Apple `transactionAuthor`; for Graph, record the `changeKey` your own PATCH returned and skip matching delta entries.

---

## 3. LinkedIn freshness (#567, #568, product roadmap)

- **Dex** (closest competitor): extension riding the user's own session; trickle cadence (new connections every 3–5 days, 10k cap); **dedupe-at-capture** ("Add to Dex / *link existing*" button on the profile); human-confirmed merge queue with a social-URL cross-check as false-merge guard; job changes surfaced as reach-out notifications, not silent field updates; "Keep in Touch" per-contact cadences.
- **Clay → Mesh** (acquired by Automattic 2025): passive multi-source ingestion; job changes as a "moments" feed; interaction-decay-based reconnect prompts.
- **UserGems / Champify** (the B2B signal-quality benchmark): job-change detection is *cadence-based snapshot diffing* — (person → company, title) at t₁ vs t₂ every 14–30 days → confidence-scored match (human verification layer for ambiguity) → routed, context-rich event. Maps directly onto the KG: observation-append per capture, diff `works_at`, emit a workflow item.
- **LinkedIn DMA Member Data Portability API (3rd Party)** — the one compliant route nobody in personal CRM uses yet: EEA + **Switzerland** members consent (up to 1 year), OAuth scope `r_dma_portability_3rd_party`, Member Snapshot API `domain=CONNECTIONS` returns the connection list with company/position (CSV-export shape). Compliant pipeline: yearly consent → snapshot on cadence → **diff locally** = UserGems mechanics, consented and private. Keep the extension as the universal path; DMA as the compliant path where available. ([overview](https://learn.microsoft.com/en-us/linkedin/dma/member-data-portability/member-data-portability-3rd-party/))
- Consistent pattern across all six products: **never silently overwrite; surface job changes as actionable events with context; keep a human-confirm step in merge.**

## 4. Prompt eval harness (#569)

**promptfoo** (v0.121.x, active) is the clear fit:

- Native **Transformers.js provider doing local ONNX inference** — literally PersonalFLOW's stack: `transformers:text-generation:onnx-community/gemma-3-1b-it-ONNX` with `dtype: q4`, `localFilesOnly: true`; `transformers:feature-extraction:Xenova/all-MiniLM-L6-v2` for embedding-similarity assertions. Ollama providers mirror the fallback chain in one config matrix. Better still: a custom `file://` JS provider can call PersonalFLOW's *own* inference path so CI evaluates the production code path.
- Assertions: `javascript`, `is-json` **with JSON schema** (export the Zod schemas), `similar` (local embeddings), and documented **`derivedMetrics` for precision/recall/F1**.
- CI: JSON/JUnit output with a stable schema; ratchet is DIY (~30-line script comparing `namedScores` to a stored best-so-far artifact — copy Braintrust's hill-climbing baseline pattern).
- OpenAI Evals is being shut down (Nov 2026) and OpenAI's own cookbook migrates users to promptfoo; Braintrust/LangSmith are cloud-first (self-host gated to enterprise) — wrong fit for the privacy posture.

---

## 5. Recommended target architecture (the spine for planning)

1. **Raw layer** — one source entity per (person × connector); each connector upserts only its own entities (Android RawContact contract). LinkedIn captures, Apple containers, Outlook folders, Gmail suggestions all land here with full provenance.
2. **Link layer** — aggregation as computed grouping + an `aggregation_exceptions` table (`entity_a, entity_b, keep_together|keep_separate|automatic`). Merge = write a rule + recompute; unmerge = delete the rule. HubSpot's failure mode is designed out.
3. **Matcher** — Fellegi-Sunter-lite in TS over SQLite blocking keys (incl. `linkedin_url_norm`); two thresholds (auto ≈ Android 70 / suggest ≈ 50); never auto-join same-source records; keep-separate pairs as hard negatives.
4. **Golden view** — computed at read (Apple unified card / Reltio OV) from the per-field survivorship config + per-field manual pins. If materialized for FTS/perf, it is a cache invalidated on member change.
5. **Sync core** — one vdirsyncer-style engine (`sync_status` base-snapshot table, content-hash change detection, decision table, StorageEmpty rail, per-item commit); thin Apple (CNChangeHistory) and Outlook (Graph delta) connectors; echo suppression both directions; resync-first design.
6. **Freshness** — every capture/sync appends observations; job-change = diff against prior snapshot on cadence; surfaced as confirmable events feeding `last_verified_at` (#567) and interaction signals (#568).

### How this lands on the existing tickets

| Ticket | Reference guidance |
|---|---|
| #563 linkedin_url identity | Add `linkedin_url_norm` as blocking key + FS field; Dex's "link existing" capture UX |
| #564 diff/apply reconciliation | Raw-layer capture + link, don't overwrite; UserGems event surfacing |
| #567/#568 freshness | Dex cadences, Mesh moments feed, UserGems snapshot-diff loop |
| #569 eval harness | promptfoo + transformers provider + derivedMetrics F1 + DIY ratchet |
| #570 golden record | Reltio compute-at-read + survivorship config + Apple edit-routing + HubSpot field exceptions |
| #571 dedup consolidation | FS-lite scoring, Android thresholds & same-source rule, `natural` replaces hand-rolled Metaphone |
| Apple sync rework | CNChangeHistory + transactionAuthor; extend node-mac-contacts pattern; kill AppleScript scan |
| Outlook sync (new) | Graph per-folder delta + 410-resync-first + throttling budget; no webhooks on desktop |
