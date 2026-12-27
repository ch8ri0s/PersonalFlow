// SPDX-License-Identifier: EUPL-1.2
/** Duplicate Scan Service — full-scan duplicate detection and single-contact checking. */

import { DatabaseService as DatabaseServiceBase } from '../../BaseService';
import type { DatabaseService, ServiceResult } from '../../../types/services';
import type { Entity } from '../../../types/kg';
import {
  agentScopedEntitySql,
  type AgentReadScope,
} from '../../../types/kg/agentReadScope';
import type {
  DuplicateScanOptions,
  DuplicateScanResult,
  DuplicateSuggestion,
  MatchReason,
  SingleContactCheckOptions,
  SingleContactCheckResult,
} from '../../../types/duplicate';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { logger } from '../../../utils/logger';
import { yieldToEventLoop } from '../../../utils/yieldToEventLoop';
import { v4 as uuidv4 } from 'uuid';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { buildMatchReasonsFromBreakdown } from './duplicateMatchStrategies';
import { UnifiedDedupMatcher } from './deduplication/scoring/UnifiedDedupMatcher';
import {
  contactsInPairs,
  createScanStateLoader,
  scanPairOf,
  type ScanState,
  type ScanStateLoader,
  type ScanStoredStateReader,
} from './duplicateScanFields';
import type { FsBand } from './deduplication/scoring/FellegiSunterMatcher';
import { DEFAULT_DEDUP_CONFIG } from './deduplication/config';
import {
  maybeRunDeepGmailScan,
  type DeepScanDeps,
} from './DuplicateScanDeepGmail';
import {
  abortIfRequested,
  cancelledPipelineResult,
} from './deduplication/orchestration/DeduplicationOrchestratorHelpers';
import { keepCurrentPairs } from './duplicateScan/keepCurrentPairs';
import {
  STORE_CURRENT_PAIR_SQL,
  storeCurrentPairParams,
} from './duplicateScan/storeCurrentPairs';

// Story 5.14: re-export so call sites can import DeepScanDeps from the
// service without reaching into the helper module.
export type {
  DeepScanDeps,
  GmailScanServiceLike,
} from './DuplicateScanDeepGmail';

/**
 * Story 70.4: the pair loop hands the event loop a turn every this many
 * scored pairs (the `ComparisonService` precedent), so a large block never
 * runs as one long synchronous stretch on main. The contacts are read in
 * full before the loop, so no yield falls inside a statement or a
 * transaction, and the pairs and their order are unchanged.
 */
export const SCAN_YIELD_CHUNK_PAIRS = 250;

// Database row interface for type safety
interface DuplicateSuggestionRow {
  id: string;
  contact1_id: string;
  contact2_id: string;
  confidence: number;
  match_reasons: string; // JSON-encoded MatchReason[]
  status: 'pending' | 'confirmed' | 'dismissed';
  created_at: string;
  updated_at: string;
  reviewed_at?: string;
  reviewed_by?: string;
}

export class DuplicateScanService extends DatabaseServiceBase {
  /**
   * Story 5.14: optional dependencies wired in via {@link setDeepScanDeps}.
   * When all three are present and `gmail_deep_scan_pending === 'true'`,
   * `runFullScan` triggers a one-time full-mailbox Gmail scan before dedup.
   * When any are missing, the deep-scan prelude is skipped and the existing
   * dedup pipeline runs unchanged (AC7 regression behaviour).
   */
  private deepScanDeps: DeepScanDeps | null = null;

  /**
   * Story 52.4 Phase 3: the single scoring engine every pair comparison in
   * this service now routes through — replaces the old per-strategy
   * `findMatchReasons` switch and its weighted-average confidence (the
   * legacy strategy helpers were deleted in DW-13). Optional constructor injection lets the composition root wire
   * one built with real `ContactSourceRecordRepository`/
   * `AggregationRuleService` deps (so `sameSource`/`keepSeparate` resolve);
   * when omitted (e.g. existing unit tests that construct this service
   * directly with just a db), a bare instance is built with no such deps —
   * `sameSource`/`keepSeparate` then simply default to `false`, matching
   * `UnifiedDedupMatcher`'s own documented fallback behavior.
   */
  private readonly unifiedMatcher: UnifiedDedupMatcher;

  /**
   * DW-358: loads the stored state (fields, live connectors) pairs are
   * scored on, once per scan (see `duplicateScanFields`). The reader is
   * injectable for tests.
   */
  private readonly loadScanState: ScanStateLoader;

  constructor(
    db: DatabaseService,
    unifiedMatcher?: UnifiedDedupMatcher,
    storedStateReader?: ScanStoredStateReader
  ) {
    super('DuplicateScanService', db);
    this.unifiedMatcher = unifiedMatcher ?? new UnifiedDedupMatcher();
    this.loadScanState = createScanStateLoader(
      db as unknown as IDatabaseAccess,
      storedStateReader
    );
  }

  protected async initializeService(): Promise<void> {
    // No additional initialization needed
  }

  /**
   * Story 5.14: late-bind the dependencies needed for the post-onboarding
   * deep-scan prelude. Called by {@link DuplicateDetectionService} which
   * forwards from the service-container wiring.
   *
   * Why a setter (not constructor): the GmailScanService is owned by the
   * GmailPlugin which loads after CSV import services. We pass a getter so
   * the resolution is deferred until `runFullScan` actually fires.
   */
  setDeepScanDeps(deps: DeepScanDeps): void {
    this.deepScanDeps = deps;
  }

  /**
   * Run full scan for duplicate detection across all contacts
   */
  async runFullScan(
    options: DuplicateScanOptions = {},
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<DuplicateScanResult>> {
    // Story 5.14: post-onboarding deep-scan prelude. Awaits Gmail full-scan
    // completion before falling through to the existing dedup pipeline so
    // dedup runs against the now-complete contact graph (AC2-AC6, AC8).
    await maybeRunDeepGmailScan(this.deepScanDeps);

    // PERF-02 — honour AbortSignal before entering the block walk
    const earlyAbort = abortIfRequested(options.signal);
    if (earlyAbort) return earlyAbort;

    const result = await safeExecute(
      async () => {
        const startTime = Date.now();
        const scanId = uuidv4();

        const {
          entity_types = ['Contact'],
          timeout_ms = 30000,
          // Story 52.4 Phase 3: was a hardcoded 0.7 — now the canonical
          // review-threshold floor from DeduplicationConfig. `strategies`
          // is no longer read: every pair now goes through the single
          // UnifiedDedupMatcher (Fellegi-Sunter) score, which fuses all
          // configured fields rather than gating on a caller-selected
          // strategy subset.
          similarity_threshold = DEFAULT_DEDUP_CONFIG.thresholds
            .reviewThreshold,
          persist = true,
        } = options;

        const contacts = await this.getAllContacts(entity_types, agent_scope);
        const blocks = this.createBlocks(contacts);
        // Story 72.5: same truthiness test as `getAllContacts`.
        const state = await this.loadScanState(contactsInPairs(blocks), {
          agentScoped: Boolean(agent_scope),
          signal: options.signal,
          deadline: startTime + timeout_ms,
        });
        // DW-325: drop pairs naming a contact deleted while the scan ran, so
        // a `persist: false` caller (the agent tool) never sees one either.
        const suggestions = this.keepCurrentPairs(
          await this.processBlocks(blocks, {
            similarityThreshold: similarity_threshold,
            startTime,
            timeoutMs: timeout_ms,
            signal: options.signal,
            state,
          })
        );

        if (persist) {
          await this.storeDuplicateSuggestions(suggestions);
        }

        const elapsed = Date.now() - startTime;

        return {
          scan_id: scanId,
          started_at: new Date(startTime).toISOString(),
          completed_at: new Date().toISOString(),
          total_entities: contacts.length,
          duplicates_found: suggestions.length,
          suggestions,
          elapsed_ms: elapsed,
        };
      },
      {
        service: this.serviceName,
        operation: 'runFullScan',
        context: 'runFullScan',
      }
    );

    // safeExecute maps thrown cancel errors to a plain failure — restore
    // the CANCELLED code so IPC/UI can distinguish abort from hard errors.
    if (!result.success && result.error === 'Deduplication cancelled') {
      return cancelledPipelineResult();
    }
    return result;
  }

  /**
   * Process all blocks and collect duplicate suggestions
   */
  private async processBlocks(
    blocks: Map<string, Entity[]>,
    scan: {
      similarityThreshold: number;
      startTime: number;
      timeoutMs: number;
      signal?: AbortSignal;
      state: ScanState;
    }
  ): Promise<DuplicateSuggestion[]> {
    const { similarityThreshold, startTime, timeoutMs, signal, state } = scan;
    const suggestions: DuplicateSuggestion[] = [];
    const processedPairs = new Set<string>();
    const progress = { pairs: 0 };

    for (const [, blockContacts] of blocks.entries()) {
      if (signal?.aborted) {
        throw new Error('Deduplication cancelled');
      }
      if (Date.now() - startTime > timeoutMs) {
        logger.warn('Full scan timeout reached, stopping early');
        break;
      }

      await this.processBlockPairs(blockContacts, similarityThreshold, {
        processedPairs,
        suggestions,
        progress,
        state,
      });
    }

    return suggestions;
  }

  /**
   * Story 52.4 Phase 3: scores a contact pair through the single
   * `UnifiedDedupMatcher` (Fellegi-Sunter) engine — replaces the old
   * per-strategy `findMatchReasons` switch and its weighted-average
   * confidence (helpers deleted in DW-13). Both contacts here always have real entity ids, so
   * `sameSource`/`keepSeparate` resolve fully (unlike the creation-time
   * caller, which scores an unpersisted contact).
   *
   * DW-358: both sides are scored on their stored state through the shared
   * pair builder, as in the full sweep. The `properties.source` strings are
   * still passed: the matcher uses them only when a side's live records
   * cannot be read (not loaded, and no repository wired or its read threw)
   * and neither side is known to have none. A side with no live record is
   * not same-source (DW-361).
   */
  private scoreContactPair(
    contact1: Entity,
    contact2: Entity,
    state: ScanState
  ): {
    confidence: number;
    matchReasons: MatchReason[];
    band: FsBand;
    keepSeparate: boolean;
  } {
    const { records, ids } = scanPairOf(contact1, contact2, state);
    const scored = this.unifiedMatcher.scorePair(records[0], records[1], ids);

    return {
      confidence: scored.overall,
      matchReasons: buildMatchReasonsFromBreakdown(scored.fieldBreakdown),
      band: scored.band,
      keepSeparate: scored.keepSeparate,
    };
  }

  /**
   * Process all pairs within a single block. Yields to the event loop every
   * {@link SCAN_YIELD_CHUNK_PAIRS} scored pairs, counted across blocks.
   */
  private async processBlockPairs(
    blockContacts: Entity[],
    similarityThreshold: number,
    acc: {
      processedPairs: Set<string>;
      suggestions: DuplicateSuggestion[];
      progress: { pairs: number };
      state: ScanState;
    }
  ): Promise<void> {
    const { processedPairs, suggestions, progress, state } = acc;
    for (let i = 0; i < blockContacts.length; i++) {
      for (let j = i + 1; j < blockContacts.length; j++) {
        const contact1 = blockContacts[i];
        const contact2 = blockContacts[j];

        const pairKey = this.createPairKey(contact1.id, contact2.id);
        if (processedPairs.has(pairKey)) continue;
        processedPairs.add(pairKey);

        progress.pairs += 1;
        if (progress.pairs % SCAN_YIELD_CHUNK_PAIRS === 0) {
          await yieldToEventLoop();
        }

        const suggestion = this.suggestionForPair(
          [contact1, contact2],
          similarityThreshold,
          state
        );
        if (suggestion) suggestions.push(suggestion);
      }
    }
  }

  /** Scores one pair; the suggestion to surface, or null. */
  private suggestionForPair(
    [contact1, contact2]: readonly [Entity, Entity],
    similarityThreshold: number,
    state: ScanState
  ): DuplicateSuggestion | null {
    const { confidence, matchReasons, keepSeparate } = this.scoreContactPair(
      contact1,
      contact2,
      state
    );

    // A `keepSeparate` aggregation rule is a hard negative — always skip.
    // Otherwise the caller's `similarity_threshold` is the surfacing floor
    // (not the fixed review band), so a caller who lowers it genuinely
    // sees more candidates. (Story 52.4 review)
    if (keepSeparate) return null;
    if (confidence < similarityThreshold) return null;
    if (matchReasons.length === 0) return null;

    return this.createDuplicateSuggestion(
      contact1.id,
      contact2.id,
      confidence,
      matchReasons
    );
  }

  /**
   * Get all contacts from database
   */
  private async getAllContacts(
    entityTypes: string[],
    agent_scope?: AgentReadScope
  ): Promise<Entity[]> {
    const validTypes = ['Contact', 'Company'];
    const sanitizedTypes = entityTypes.filter((t) => validTypes.includes(t));

    if (sanitizedTypes.length === 0) {
      throw new Error(
        `Invalid entity types. Must be one of: ${validTypes.join(', ')}`
      );
    }

    const placeholders = sanitizedTypes.map(() => '?').join(',');
    // Story 72.5: an agent scan never reads an out-of-scope candidate.
    const query = agent_scope
      ? `
      SELECT e.* FROM entities e
      WHERE e.type IN (${placeholders})
        AND ${agentScopedEntitySql('e')}
      ORDER BY e.id
    `
      : `
      SELECT * FROM entities
      WHERE type IN (${placeholders})
        AND is_current = 1
      ORDER BY id
    `;

    const contacts = this.executeQuery<Entity>(query, sanitizedTypes);
    return contacts.map((contact: Entity) =>
      this.parseEntityProperties(contact)
    );
  }

  /**
   * Parse entity properties from JSON string if needed
   */
  private parseEntityProperties(entity: Entity): Entity {
    return {
      ...entity,
      properties:
        typeof entity.properties === 'string'
          ? JSON.parse(entity.properties)
          : entity.properties,
    };
  }

  /**
   * Create blocks for performance optimization
   */
  private createBlocks(contacts: Entity[]): Map<string, Entity[]> {
    const blocks = new Map<string, Entity[]>();

    for (const contact of contacts) {
      const email = contact.properties?.email;
      if (email) {
        const domain = this.extractDomain(email);
        if (domain) {
          this.addToBlock(blocks, `email:${domain}`, contact);
        }
      }

      const lastName = contact.properties?.last_name;
      if (lastName && lastName.length >= 3) {
        const nameKey = lastName.substring(0, 3).toLowerCase();
        this.addToBlock(blocks, `name:${nameKey}`, contact);
      }

      if (!email && !lastName) {
        this.addToBlock(blocks, 'default', contact);
      }
    }

    return blocks;
  }

  private extractDomain(email: string): string | null {
    const match = email.match(/@(.+)$/);
    return match ? match[1].toLowerCase() : null;
  }

  private addToBlock(
    blocks: Map<string, Entity[]>,
    key: string,
    contact: Entity
  ): void {
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key)!.push(contact);
  }

  private createPairKey(id1: string, id2: string): string {
    return id1 < id2 ? `${id1}:${id2}` : `${id2}:${id1}`;
  }

  private createDuplicateSuggestion(
    contact1Id: string,
    contact2Id: string,
    confidence: number,
    matchReasons: MatchReason[]
  ): DuplicateSuggestion {
    const [id1, id2] =
      contact1Id < contact2Id
        ? [contact1Id, contact2Id]
        : [contact2Id, contact1Id];

    return {
      id: uuidv4(),
      contact1_id: id1,
      contact2_id: id2,
      confidence: Math.round(confidence * 100) / 100,
      match_reasons: matchReasons,
      status: 'pending',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Store duplicate suggestions in database
   */
  private async storeDuplicateSuggestions(
    suggestions: DuplicateSuggestion[]
  ): Promise<void> {
    if (suggestions.length === 0) return;
    // DW-325: written only if both contacts are still current (one statement).
    for (const suggestion of suggestions) {
      this.executeStatement(
        STORE_CURRENT_PAIR_SQL,
        storeCurrentPairParams(suggestion)
      );
    }
  }

  /** DW-325: the pairs whose two contacts are both still current. */
  private keepCurrentPairs(
    suggestions: DuplicateSuggestion[]
  ): DuplicateSuggestion[] {
    return keepCurrentPairs(suggestions, (sql, params) =>
      this.executeQuery<{ id: string }>(sql, params)
    );
  }

  /**
   * Get duplicate suggestions from database
   */
  async getDuplicateSuggestions(
    status?: 'pending' | 'confirmed' | 'dismissed'
  ): Promise<ServiceResult<DuplicateSuggestion[]>> {
    return safeExecute(
      async () => {
        // DW-325: hide rows naming a contact that is no longer current
        // (soft-deleted); the stale rows stay, they are just not listed.
        let query = `SELECT ds.* FROM duplicate_suggestions ds
          WHERE EXISTS (SELECT 1 FROM entities e1 WHERE e1.id = ds.contact1_id AND e1.is_current = 1)
            AND EXISTS (SELECT 1 FROM entities e2 WHERE e2.id = ds.contact2_id AND e2.is_current = 1)`;
        const params: string[] = [];

        if (status) {
          query += ' AND ds.status = ?';
          params.push(status);
        }

        query += ' ORDER BY ds.confidence DESC, ds.created_at DESC';

        const rows = this.executeQuery<DuplicateSuggestionRow>(query, params);

        return rows.map((row: DuplicateSuggestionRow) => ({
          ...row,
          match_reasons:
            typeof row.match_reasons === 'string'
              ? JSON.parse(row.match_reasons)
              : row.match_reasons,
        }));
      },
      {
        service: this.serviceName,
        operation: 'getDuplicateSuggestions',
        context: 'getDuplicateSuggestions',
      }
    );
  }

  /**
   * Check single contact for duplicates
   */
  async checkSingleContact(
    options: SingleContactCheckOptions
  ): Promise<ServiceResult<SingleContactCheckResult>> {
    return safeExecute(
      async () => {
        const {
          contact_id,
          // Story 52.4 Phase 3: was a hardcoded 0.7 — now the canonical
          // review-threshold floor. `strategies` is no longer read (see
          // `scoreContactPair`).
          similarity_threshold = DEFAULT_DEDUP_CONFIG.thresholds
            .reviewThreshold,
          skip_recent_check = false,
          time_window_days = 90,
        } = options;

        const contact = this.executeQuerySingle<Entity>(
          'SELECT * FROM entities WHERE id = ? AND is_current = 1',
          [contact_id]
        );

        if (!contact) {
          throw new Error(`Contact not found: ${contact_id}`);
        }

        const parsedContact = this.parseEntityProperties(contact);

        if (!skip_recent_check) {
          const wasRecentlyChecked = await this.wasRecentlyChecked(contact_id);
          if (wasRecentlyChecked) {
            return { contact_id, duplicates_found: 0, suggestions: [] };
          }
        }

        const otherContacts = (
          await this.getRecentContacts(contact_id, time_window_days)
        ).map((other) => this.parseEntityProperties(other));
        const suggestions = this.keepCurrentPairs(
          this.compareAgainstContacts(parsedContact, otherContacts, {
            similarityThreshold: similarity_threshold,
            state: await this.loadScanState([parsedContact, ...otherContacts]),
          })
        );

        await this.storeDuplicateSuggestions(suggestions);

        return {
          contact_id,
          duplicates_found: suggestions.length,
          suggestions,
        };
      },
      {
        service: this.serviceName,
        operation: 'checkSingleContact',
        context: 'checkSingleContact',
      }
    );
  }

  private async wasRecentlyChecked(contactId: string): Promise<boolean> {
    const recentCheck = this.executeQuerySingle<{
      last_checked: string | null;
    }>(
      `SELECT MAX(created_at) as last_checked
       FROM duplicate_suggestions
       WHERE contact1_id = ? OR contact2_id = ?`,
      [contactId, contactId]
    );

    if (!recentCheck?.last_checked) return false;
    return new Date(recentCheck.last_checked) > new Date(Date.now() - 3600000);
  }

  private async getRecentContacts(
    excludeId: string,
    timeWindowDays: number
  ): Promise<Entity[]> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - timeWindowDays);
    const cutoffISO = cutoffDate.toISOString();

    return this.executeQuery<Entity>(
      `SELECT * FROM entities
       WHERE type = ?
         AND id != ?
         AND is_current = 1
         AND (created_at >= ? OR updated_at >= ?)
       ORDER BY created_at DESC
       LIMIT 500`,
      ['Contact', excludeId, cutoffISO, cutoffISO]
    );
  }

  private compareAgainstContacts(
    parsedContact: Entity,
    otherContacts: Entity[],
    {
      similarityThreshold,
      state,
    }: { similarityThreshold: number; state: ScanState }
  ): DuplicateSuggestion[] {
    const suggestions: DuplicateSuggestion[] = [];

    for (const parsedOther of otherContacts) {
      const { confidence, matchReasons, keepSeparate } = this.scoreContactPair(
        parsedContact,
        parsedOther,
        state
      );

      // keepSeparate is a hard negative; otherwise the caller's threshold is
      // the surfacing floor (see processBlockPairs). (Story 52.4 review)
      if (keepSeparate) continue;
      if (confidence < similarityThreshold) continue;
      if (matchReasons.length === 0) continue;

      suggestions.push(
        this.createDuplicateSuggestion(
          parsedContact.id,
          parsedOther.id,
          confidence,
          matchReasons
        )
      );
    }

    return suggestions;
  }
}
