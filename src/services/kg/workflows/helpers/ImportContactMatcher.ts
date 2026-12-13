// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1294: the contact duplicate check of one CSV or vCard import run.
 *
 * Import decides "this row is an existing contact" the way the rest of the
 * app does: the `UnifiedDedupMatcher` (Fellegi-Sunter) band through
 * `scoreBestMatchCandidate`, the function the creation-time check uses, with
 * the canonical thresholds of `DEFAULT_DEDUP_CONFIG` (auto-merge 0.93,
 * review 0.65). Only the `auto` band is a duplicate (skip or update); a
 * `review`-band row is created as a new contact and left to the review queue
 * (Story 90.1, creation-time AC5) until a duplicate scan or the sweep pairs
 * it (DW-1301). The band carries the rules a bare score
 * does not: the identity-key evidence gate, the same-source and keep-separate
 * downgrades.
 *
 * Recall: the contact pool is read ONCE per run and indexed in memory by
 * the sweep's key computation (`BlockingKeyService.computeKeys`: email,
 * phone, name metaphone, company, LinkedIn URL) applied to each contact's
 * PROPERTIES only; the stored Email/Phone entities and source records the
 * sweep also reads are not consulted (DW-1299). A row is scored against the
 * contacts that share any key with it. If the pool cannot be read, every
 * lookup of the run throws `ImportContactPoolError` and the run fails: a
 * run without the pool would create every row unchecked (DW-1300).
 *
 * A contact the run creates is added to the index (built from its row,
 * `importRowContact`), so a later row of the same file matches it. An
 * UPDATE is not re-indexed: the preview cannot know the handling, so both
 * paths see existing contacts as they were before the run (DW-1304).
 *
 * Why not `DeduplicationService.findDuplicates`: it is a batch clustering
 * pipeline. It compares only the candidate list it is given (none = nothing
 * found), blocks on coarse keys (email domain, phone area, last-name
 * initial) so one row against the whole pool is quadratic and truncated at
 * `maxCandidates` pairs, and it decides on `score >= threshold`, which skips
 * the band rules above.
 */

import type { Entity } from '../../EntityService.types';
import type { BulkImportItem } from './types';
import type { BlockingKeyService } from '../deduplication/blocking/BlockingKeyService';
import { extractScoringFields } from '../deduplication/blocking/contactKeyFields';
import type { UnifiedDedupMatcher } from '../deduplication/scoring/UnifiedDedupMatcher';
import { scoreBestMatchCandidate } from '../contactWorkflow/creation/creationTimeDedupRouting';
import type { ContactBlockingKeys } from '../../../../types/contact-blocking-key';

/**
 * The run could not read the contact pool. Unlike a failed lookup of one
 * row, this fails the whole run: without the pool every row would be
 * "new" (DW-1300 review). Thrown by every lookup of the run.
 */
export class ImportContactPoolError extends Error {
  constructor(cause: unknown) {
    super(
      `Could not read existing contacts for the duplicate check: ${
        cause instanceof Error ? cause.message : String(cause)
      }`,
      { cause }
    );
    this.name = 'ImportContactPoolError';
  }
}

/** What a run needs; production wires the app's own instances. */
export interface ImportContactMatcherDeps {
  /** The app's matcher (same source-record repo and keep-separate rules). */
  unifiedMatcher: UnifiedDedupMatcher;
  /** The sweep's key computation, used on properties only (pure). */
  blockingKeys: Pick<BlockingKeyService, 'computeKeys'>;
  /** Every current Contact, read once per run. */
  loadContacts: () => Promise<Entity[]>;
}

/**
 * Most candidates one row is scored against. Identity-key matches (email,
 * phone, LinkedIn) are taken first, then name / company matches ranked by
 * how many of the two they share, so a broad bucket never crowds out a
 * better-supported candidate. Identity matches keep index order (DW-1303).
 */
export const MAX_CANDIDATES_PER_ROW = 50;

type KeyKind = 'email' | 'phone' | 'linkedin' | 'name' | 'company';

/** Keys decisive on their own (FellegiSunterMatcher's identity keys). */
const IDENTITY_KINDS: ReadonlySet<KeyKind> = new Set([
  'email',
  'phone',
  'linkedin',
]);

function keysOf(keys: ContactBlockingKeys): string[] {
  const out: string[] = [];
  const add = (kind: KeyKind, value: string | null | undefined) => {
    if (value) out.push(`${kind}:${value}`);
  };
  for (const email of new Set([
    ...(keys.emailNorms ?? []),
    ...(keys.emailNorm ? [keys.emailNorm] : []),
  ])) {
    add('email', email);
  }
  for (const phone of new Set([
    ...(keys.phoneE164s ?? []),
    ...(keys.phoneE164 ? [keys.phoneE164] : []),
  ])) {
    add('phone', phone);
  }
  add('linkedin', keys.linkedinUrlNorm);
  add('name', keys.nameDm);
  add('company', keys.companyDomain);
  return out;
}

const kindOf = (key: string): KeyKind => key.split(':', 1)[0] as KeyKind;

/**
 * The record the run indexes for a row it creates, built from the row
 * itself on BOTH paths: the preview (pretend id) and the commit (the new
 * contact's id). So the two key a created row alike, whatever shape the
 * stored entity takes.
 */
export function importRowContact(id: string, item: BulkImportItem): Entity {
  const data = item.data as Record<string, unknown>;
  const name = [data.first_name, data.last_name]
    .filter((part) => typeof part === 'string' && part.trim() !== '')
    .join(' ');
  return {
    id,
    type: item.entity_type,
    name,
    properties: data,
    source: item.source,
    confidence: 1,
    is_current: 1,
    deleted_at: null,
  };
}

/** One import run's matcher: shared by the preview and the commit. */
export class ImportContactMatcher {
  private index: Map<string, Map<string, Entity>> | null = null;
  private loading: Promise<void> | null = null;
  /** A failed pool read, kept for the run: it is not retried per row. */
  private loadFailure: ImportContactPoolError | null = null;
  private readonly keysById = new Map<string, string[]>();

  constructor(private readonly deps: ImportContactMatcherDeps) {}

  /**
   * The existing contact this row is, or null: the highest-scoring
   * candidate in the `auto` band.
   */
  async findDuplicate(
    data: Record<string, unknown>,
    source?: string
  ): Promise<Entity | null> {
    await this.ensureIndex();
    const candidates = this.candidatesFor(data);
    const row = { ...data, ...(source ? { source } : {}) };

    let best: { entity: Entity; overall: number } | null = null;
    for (const candidate of candidates) {
      const scored = scoreBestMatchCandidate(
        this.deps.unifiedMatcher,
        row as Parameters<typeof scoreBestMatchCandidate>[1],
        candidate
      );
      if (scored?.band !== 'auto') continue;
      if (!best || scored.overall > best.overall) {
        best = { entity: candidate, overall: scored.overall };
      }
    }
    return best?.entity ?? null;
  }

  /** A contact the run created: later rows match it. Replaces by id. */
  remember(entity: Entity): void {
    if (!this.index || entity.type !== 'Contact') return;
    this.forget(entity.id);
    const keys = keysOf(
      this.deps.blockingKeys.computeKeys(
        extractScoringFields(entity.properties ?? {})
      )
    );
    this.keysById.set(entity.id, keys);
    for (const key of keys) {
      let bucket = this.index.get(key);
      if (!bucket) {
        bucket = new Map();
        this.index.set(key, bucket);
      }
      bucket.set(entity.id, entity);
    }
  }

  /** Drop a contact from the index (a rolled-back batch). */
  forget(id: string): void {
    const keys = this.keysById.get(id);
    if (!keys || !this.index) return;
    for (const key of keys) this.index.get(key)?.delete(id);
    this.keysById.delete(id);
  }

  private async ensureIndex(): Promise<void> {
    if (this.index) return;
    if (this.loadFailure) throw this.loadFailure;
    this.loading ??= (async () => {
      let contacts: Entity[];
      try {
        contacts = await this.deps.loadContacts();
      } catch (error) {
        this.loadFailure = new ImportContactPoolError(error);
        throw this.loadFailure;
      }
      this.index = new Map();
      for (const contact of contacts) this.remember(contact);
    })();
    try {
      await this.loading;
    } finally {
      this.loading = null;
    }
  }

  /**
   * The contacts sharing a key with the row, at most
   * `MAX_CANDIDATES_PER_ROW`: every identity-key match first (email, phone,
   * LinkedIn), then name / company matches, those sharing both first.
   */
  private candidatesFor(data: Record<string, unknown>): Entity[] {
    const keys = keysOf(
      this.deps.blockingKeys.computeKeys(extractScoringFields(data))
    );
    const found = new Map<string, Entity>();
    const weak = new Map<string, { entity: Entity; shared: number }>();
    for (const key of keys) {
      const identity = IDENTITY_KINDS.has(kindOf(key));
      for (const [id, entity] of this.index?.get(key) ?? []) {
        if (identity) {
          found.set(id, entity);
          continue;
        }
        const seen = weak.get(id);
        if (seen) seen.shared++;
        else weak.set(id, { entity, shared: 1 });
      }
    }
    const ranked = [...weak.entries()]
      .filter(([id]) => !found.has(id))
      .sort(([, a], [, b]) => b.shared - a.shared);
    for (const [id, { entity }] of ranked) found.set(id, entity);
    return [...found.values()].slice(0, MAX_CANDIDATES_PER_ROW);
  }
}
