// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA — Member Snapshot API (CONNECTIONS) constants.
 *
 * Story 59.2: everything the paginating pull needs to talk to
 * `GET /rest/memberSnapshotData?domain=CONNECTIONS` lives here, in one place,
 * per the spike doc's own instruction (`docs/05-implementation/2026-07-06-
 * linkedin-dma-spike-findings.md`, "Gate status for downstream stories") so a
 * human reconciling against a live response has exactly one file to edit.
 *
 * Kept as a SIBLING of `./dmaConstants.ts` (rather than folded into it)
 * because that file is the OAuth/consent/geo-gate constant set (Story 59.1)
 * and this one is the snapshot-pull constant set (Story 59.2) — splitting
 * keeps each file scoped to the story that owns it.
 */

/**
 * CONFIRMED by the spike doc (no live call needed): the Member Snapshot API is pinned
 * to this single version; any other value fails with `426 NONEXISTENT_VERSION`.
 * A fixed constant, not a moving `YYYYMM` value.
 */
export const DMA_SNAPSHOT_LINKEDIN_VERSION = '202312';

/**
 * Sent defensively (spike doc: "not confirmed required for this endpoint
 * specifically... a no-op if unneeded").
 */
export const DMA_SNAPSHOT_RESTLI_PROTOCOL_VERSION = '2.0.0';

/** The Member Snapshot domain this pull is scoped to (Story 59.2 only pulls
 * CONNECTIONS — company/position/connection-date live here per the spike). */
export const DMA_SNAPSHOT_DOMAIN = 'CONNECTIONS';

export const DMA_SNAPSHOT_ENDPOINT =
  'https://api.linkedin.com/rest/memberSnapshotData';

/**
 * BLOCKED[SPIKE-LIVE-CONFIRM] — this is an EXTERNAL BLOCKER, not deferred
 * work someone forgot. Nobody can finish it from inside this repo: it needs
 * one real `domain=CONNECTIONS` response, and LinkedIn has not granted this
 * app Member Data Portability product access yet (see
 * `docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md`, "What a
 * human must still do"). Guessing values here to close it out would be
 * strictly worse than leaving it open — see the failure mode below.
 *
 * What is unknown: the exact CONNECTIONS JSON key strings. They are inferred
 * from the PROFILE domain's Title-Case sample (spike doc, "CONNECTIONS field
 * coverage" row), never confirmed against a live CONNECTIONS response.
 * `profileUrl` is an even weaker guess — the spike doc's "Not confirmed" list
 * explicitly flags that neither a profile URL nor a stable per-connection ID
 * field is confirmed present at all.
 *
 * All payload field access in the client/ingest code MUST go through this
 * object — never a scattered string literal — so the eventual reconciliation
 * is a one-file edit.
 *
 * Being wrong here is not SILENT, which is what makes shipping it acceptable:
 * `LinkedInDmaSnapshotClient` checks the first page of every pull against
 * these keys and aborts with a `DmaSchemaMismatchError` (naming both the
 * expected and the actually-observed keys) if not one record recognizes any
 * of them. Nothing is persisted on that path.
 *
 * TO CLOSE: run one real pull, take the observed-key list out of that error
 * message, paste it into this object, and drop the BLOCKED marker here and at
 * its three cross-references (`LinkedInDmaSnapshotClient`, `dmaConsent`).
 */
export const DMA_CONNECTIONS_FIELD_KEYS = {
  firstName: 'First Name',
  lastName: 'Last Name',
  company: 'Company',
  position: 'Position',
  connectedOn: 'Connected On',
  /** Best-effort guess — LinkedIn's CONNECTIONS domain description does not
   * confirm a profile-URL field exists at all. `deriveRemoteId` in
   * `LinkedInDmaSnapshotIngest.ts` falls back to a content hash when absent. */
  profileUrl: 'Profile Url',
} as const;

/**
 * BLOCKED[SPIKE-LIVE-CONFIRM]: this app's real numeric quota is not known
 * — only visible in the LinkedIn Developer Portal once product access is
 * granted (spike doc, "still unconfirmed" #3). The values below are
 * placeholder-safe defaults (conservative enough not to hammer LinkedIn
 * before the real limit is known), not a confirmed LinkedIn quota. Mirrors
 * `DeduplicationConfig.ts`'s "one config source" precedent, scaled down to
 * this narrow pull's needs.
 */
export interface DmaSnapshotPullConfig {
  readonly pageSize: number;
  readonly perRunCap: number;
  readonly maxBackoffAttempts: number;
  readonly baseBackoffMs: number;
  readonly maxBackoffMs: number;
}

/**
 * Typed as {@link DmaSnapshotPullConfig} rather than left to `as const`
 * literal inference on purpose: the client accepts an injected config so
 * tests can shrink `perRunCap`/`pageSize`, and a literal-typed
 * `typeof DMA_SNAPSHOT_PULL_CONFIG` would reject every value except the exact
 * production numbers — making the injection seam untypeable.
 */
export const DMA_SNAPSHOT_PULL_CONFIG: DmaSnapshotPullConfig = {
  /** `count` query param per page. */
  pageSize: 50,
  /**
   * Hard stop on connections yielded in a single run, even mid-page.
   *
   * Because every run restarts at `start = 0` (no resume cursor exists), a
   * member with more than this many connections can never reach the
   * remainder — the cap is a permanent ceiling, not a per-run pace limiter.
   * A run that hits it is reported honestly (`PullConnectionsResult.truncated`
   * / `quota_state.truncatedAtCap`) rather than passing for a full snapshot,
   * but reporting is all that is done: the fix is a persisted cursor, which
   * is a deferred story.
   */
  perRunCap: 2000,
  /** Max consecutive 429 retries before the run gives up and fails. */
  maxBackoffAttempts: 5,
  /** Base exponential-backoff delay (doubles per attempt, capped below). */
  baseBackoffMs: 1000,
  /** Ceiling for any single backoff wait, including a `Retry-After` value. */
  maxBackoffMs: 60000,
} as const;
