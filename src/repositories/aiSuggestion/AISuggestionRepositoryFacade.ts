// SPDX-License-Identifier: EUPL-1.2
/**
 * AI suggestion repository facade — composes the three sub-repositories
 * (CRUD+workflow, Query, Audit) and forwards every method on the public
 * surface verbatim. Behaviour, signatures, and error messages preserved
 * exactly — Phase 2.8 is structural-only.
 *
 * The legacy `AISuggestionRepository.ts` is reduced to a one-line
 * re-export shim aliasing this class as `AISuggestionRepository`, so
 * existing import sites (14 across handlers, services, plugins, and
 * composition adapters) and the `RepositoryManager` instantiation
 * continue to resolve unchanged.
 *
 * Sub-repo wiring: `AISuggestionCRUDRepository` takes
 * `AISuggestionAuditRepository` as a constructor dep so every
 * status-changing workflow op (create / approve / dismiss / defer /
 * bulkDismiss) writes its audit trail through a single
 * source of truth.
 */

import { BaseRepository } from '../BaseRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { AISuggestionAuditRepository } from './AISuggestionAuditRepository';
import { AISuggestionCRUDRepository } from './AISuggestionCRUDRepository';
import { AISuggestionQueryRepository } from './AISuggestionQueryRepository';
import { aiSuggestionRowToEntity } from './AISuggestionMapper';
import {
  NOOP_GRAPH_CHANGE_PORT,
  type GraphChangeOperation,
  type GraphChangePort,
} from '../../services/kg/graphChange/GraphChangePort';
import type {
  AISuggestion,
  AISuggestionAudit,
  AISuggestionRow,
  ApprovalAuditRowInput,
  SuggestionRedactionCounts,
  AuditAction,
  CreateSuggestionInput,
  PendingCap,
  SuggestionQueryOptions,
  SuggestionStatus,
} from './AISuggestion.types';

/** Cache key the renderer subscribes to for suggestions (Story 80.4). */
export const SUGGESTION_GRAPH_CHANGE_TYPE = 'suggestion';

export interface AISuggestionRepositoryOptions {
  /**
   * Outward channel every suggestion write announces itself through
   * (AD-28; Story 80.3). This repository is the one choke point all
   * suggestion creation paths share (approval service, gmail scan,
   * email-tag runner, LinkedIn DMA, career backfill), so emitting here
   * covers them all. Defaults to the no-op port (MCP, CLI, tests).
   */
  graphChangePort?: GraphChangePort;
}

export class AISuggestionRepositoryFacade extends BaseRepository<
  AISuggestionRow,
  CreateSuggestionInput,
  Partial<AISuggestionRow>
> {
  private readonly crud: AISuggestionCRUDRepository;
  private readonly query: AISuggestionQueryRepository;
  private readonly audit: AISuggestionAuditRepository;
  private readonly graphChangePort: GraphChangePort;

  constructor(
    db: IDatabaseAccess,
    options: AISuggestionRepositoryOptions = {}
  ) {
    super(db, 'ai_suggestions');
    this.graphChangePort = options.graphChangePort ?? NOOP_GRAPH_CHANGE_PORT;
    this.audit = new AISuggestionAuditRepository(db);
    this.crud = new AISuggestionCRUDRepository(db, this.audit);
    this.query = new AISuggestionQueryRepository(db);
  }

  /** Announce a suggestion write; nothing when no id changed. */
  private announce(operation: GraphChangeOperation, ids: string[]): void {
    if (ids.length === 0) return;
    this.graphChangePort.emit({
      entity_type: SUGGESTION_GRAPH_CHANGE_TYPE,
      operation,
      entity_ids: ids,
    });
  }

  /** Announce a status change when the guarded UPDATE matched a row. */
  private announceUpdated<T extends { id: string } | null>(row: T): T {
    if (row) this.announce('updated', [row.id]);
    return row;
  }

  // ---- CRUD + workflow (forward to crud sub-repo) ----

  async create(input: CreateSuggestionInput): Promise<AISuggestionRow> {
    const row = await this.crud.create(input);
    this.announce('created', [row.id]);
    return row;
  }

  async createMany(
    inputs: CreateSuggestionInput[]
  ): Promise<AISuggestionRow[]> {
    const rows = await this.crud.createMany(inputs);
    this.announce(
      'created',
      rows.map((row) => row.id)
    );
    return rows;
  }

  /** Story 77.1: a create the pending cap may refuse (null, nothing written). */
  async createWithinPendingCap(
    input: CreateSuggestionInput,
    cap: PendingCap
  ): Promise<AISuggestionRow | null> {
    const row = await this.crud.createWithinPendingCap(input, cap);
    if (row) this.announce('created', [row.id]);
    return row;
  }

  async findById(id: string): Promise<AISuggestionRow | null> {
    return this.crud.findById(id);
  }

  async findByIdAsEntity(id: string): Promise<AISuggestion | null> {
    return this.crud.findByIdAsEntity(id);
  }

  async findByIds(ids: string[]): Promise<AISuggestionRow[]> {
    return this.crud.findByIds(ids);
  }

  async update(
    id: string,
    data: Partial<AISuggestionRow>
  ): Promise<AISuggestionRow | null> {
    return this.announceUpdated(await this.crud.update(id, data));
  }

  async delete(id: string): Promise<boolean> {
    const deleted = await this.crud.delete(id);
    if (deleted) this.announce('deleted', [id]);
    return deleted;
  }

  async updatePayload(
    id: string,
    payload: Record<string, unknown>
  ): Promise<AISuggestionRow | null> {
    return this.announceUpdated(await this.crud.updatePayload(id, payload));
  }

  async approve(id: string, userId: string): Promise<AISuggestion | null> {
    return this.announceUpdated(await this.crud.approve(id, userId));
  }

  async dismiss(id: string, userId: string): Promise<AISuggestion | null> {
    return this.announceUpdated(await this.crud.dismiss(id, userId));
  }

  async defer(id: string, userId: string): Promise<AISuggestion | null> {
    return this.announceUpdated(await this.crud.defer(id, userId));
  }

  async bulkDismiss(ids: string[], userId: string): Promise<number> {
    const count = await this.crud.bulkDismiss(ids, userId);
    // The guarded UPDATE skips rows already reviewed; the renderer refetches
    // per type, so announcing the requested ids is enough.
    if (count > 0) this.announce('updated', ids);
    return count;
  }

  async clearBySource(sourceContext: string): Promise<number> {
    const count = await this.crud.clearBySource(sourceContext);
    // The bulk DELETE returns a count, not ids: a synthetic id keeps the
    // payload non-empty (the renderer invalidates the whole type).
    if (count > 0) this.announce('deleted', [`clear:${sourceContext}`]);
    return count;
  }

  // ---- Query (forward to query sub-repo) ----

  async findPending(limit = 50): Promise<AISuggestion[]> {
    return this.query.findPending(limit);
  }

  async findWithOptions(
    options: SuggestionQueryOptions
  ): Promise<AISuggestion[]> {
    return this.query.findWithOptions(options);
  }

  /** Story 95.7: queued / dismissed `new_relation` rows joining two contacts. */
  async findNewRelationsBetween(
    ids: readonly [string, string],
    statuses: readonly SuggestionStatus[]
  ): Promise<AISuggestion[]> {
    return this.query.findNewRelationsBetween(ids, statuses);
  }

  async getCountByStatus(): Promise<Record<SuggestionStatus, number>> {
    return this.query.getCountByStatus();
  }

  async archiveStale(
    daysOld: number = 30,
    reason: string = 'auto_expired'
  ): Promise<number> {
    const count = await this.query.archiveStale(daysOld, reason);
    // Bulk UPDATE by age: count only, so a synthetic id (see clearBySource).
    if (count > 0) this.announce('updated', ['archive-stale']);
    return count;
  }

  async findStale(
    daysOld: number = 7,
    limit: number = 50
  ): Promise<AISuggestion[]> {
    return this.query.findStale(daysOld, limit);
  }

  async findPendingWithStaleness(
    limit: number = 50,
    staleDays: number = 7
  ): Promise<(AISuggestion & { isStale: boolean })[]> {
    return this.query.findPendingWithStaleness(limit, staleDays);
  }

  // ---- Audit (forward to audit sub-repo) ----

  createAuditEntrySync(
    suggestionId: string,
    action: AuditAction,
    userId?: string,
    entityId?: string,
    originalPayload?: string
  ): void {
    this.audit.createAuditEntrySync(
      suggestionId,
      action,
      userId,
      entityId,
      originalPayload
    );
  }

  /** Story 77.6 — one created or changed row of an approval. */
  recordApprovalRow(input: ApprovalAuditRowInput): void {
    this.audit.recordApprovalRow(input);
  }

  async createAuditEntry(
    suggestionId: string,
    action: AuditAction,
    userId?: string,
    entityId?: string,
    originalPayload?: string
  ): Promise<void> {
    return this.audit.createAuditEntry(
      suggestionId,
      action,
      userId,
      entityId,
      originalPayload
    );
  }

  async getAuditHistory(suggestionId: string): Promise<AISuggestionAudit[]> {
    return this.audit.getAuditHistory(suggestionId);
  }

  /** DW-335 — redact a deleted Contact from the suggestion tables. */
  redactContact(contactId: string): SuggestionRedactionCounts {
    const counts = this.audit.redactContact(contactId);
    // AD-28: mounted suggestion views must drop the redacted payloads.
    if (counts.suggestion_ids.length > 0) {
      this.announce('updated', counts.suggestion_ids);
    }
    return counts;
  }

  /** DW-335 — deleted Contacts the startup sweep still has to redact. */
  findUnredactedDeletedContactIds(options: {
    after: string;
    limit: number;
  }): string[] {
    return this.audit.findUnredactedDeletedContactIds(options);
  }

  /**
   * Row → entity mapper exposed for bracket-notation access. The
   * `SuggestionApprovalService.createSuggestion` / `createSuggestions`
   * paths reach in via `repo['toEntity'](row)` after `repo.create()` /
   * `repo.createMany()`. The legacy class made this Just Work; the
   * facade preserves the hook explicitly by forwarding to the
   * `AISuggestionMapper` pure function.
   */
  private toEntity(row: AISuggestionRow): AISuggestion {
    return aiSuggestionRowToEntity(row);
  }
}
