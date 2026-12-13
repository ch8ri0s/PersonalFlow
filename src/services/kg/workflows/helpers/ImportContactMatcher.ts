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
 * (Story 90.1, creation-time AC5). The band carries the rules a bare score
 * does not: the identity-key evidence gate, the same-source and keep-separate
 * downgrades.
 *
 * Recall: the contact pool is read ONCE per run and indexed in memory by the
 * sweep's own blocking keys (`BlockingKeyService.computeKeys`: email, phone,
 * name metaphone, company, LinkedIn URL); a row is scored against the
 * contacts that share any key with it. A contact the run creates or updates
 * is put back into the index, so a later row of the same file matches it.
 *
 * Why not `DeduplicationService.findDuplicates`: it is a batch clustering
 * pipeline. It compares only the candidate list it is given (none = nothing
 * found), blocks on coarse keys (email domain, phone area, last-name
 * initial) so one row against the whole pool is quadratic and truncated at
 * `maxCandidates` pairs, and it decides on `score >= threshold`, which skips
 * the band rules above.
 */

import type { Entity } from '../../EntityService.types';
import type { BlockingKeyService } from '../deduplication/blocking/BlockingKeyService';
import { extractScoringFields } from '../deduplication/blocking/contactKeyFields';
import type { UnifiedDedupMatcher } from '../deduplication/scoring/UnifiedDedupMatcher';
import { scoreBestMatchCandidate } from '../contactWorkflow/creation/creationTimeDedupRouting';
import type { ContactBlockingKeys } from '../../../../types/contact-blocking-key';

/** What a run needs; production wires the app's own instances. */
export interface ImportContactMatcherDeps {
  /** The app's matcher (same source-record repo and keep-separate rules). */
  unifiedMatcher: UnifiedDedupMatcher;
  /** The sweep's key computation (pure; no repository read). */
  blockingKeys: Pick<BlockingKeyService, 'computeKeys'>;
  /** Every current Contact, read once per run. */
  loadContacts: () => Promise<Entity[]>;
}

/**
 * Most candidates one row is scored against. Identity keys (email, phone,
 * LinkedIn) are taken first, so a broad name or company bucket never crowds
 * out an exact-key match.
 */
export const MAX_CANDIDATES_PER_ROW = 50;

type KeyKind = 'email' | 'phone' | 'linkedin' | 'name' | 'company';

/** Identity keys first: the order candidates are collected in. */
const KEY_ORDER: readonly KeyKind[] = [
  'email',
  'phone',
  'linkedin',
  'name',
  'company',
];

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

/** One import run's matcher: shared by the preview and the commit. */
export class ImportContactMatcher {
  private index: Map<string, Map<string, Entity>> | null = null;
  private loading: Promise<void> | null = null;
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

  /** A contact the run created or updated: later rows see its new state. */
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
    this.loading ??= (async () => {
      const contacts = await this.deps.loadContacts();
      this.index = new Map();
      for (const contact of contacts) this.remember(contact);
    })();
    try {
      await this.loading;
    } finally {
      this.loading = null;
    }
  }

  private candidatesFor(data: Record<string, unknown>): Entity[] {
    const keys = keysOf(
      this.deps.blockingKeys.computeKeys(extractScoringFields(data))
    );
    const found = new Map<string, Entity>();
    for (const kind of KEY_ORDER) {
      for (const key of keys) {
        if (kindOf(key) !== kind) continue;
        for (const [id, entity] of this.index?.get(key) ?? []) {
          if (found.size >= MAX_CANDIDATES_PER_ROW) return [...found.values()];
          found.set(id, entity);
        }
      }
    }
    return [...found.values()];
  }
}
