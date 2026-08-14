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
 * bulkApprove / bulkDismiss) writes its audit trail through a single
 * source of truth.
 */

import { BaseRepository } from '../BaseRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { AISuggestionAuditRepository } from './AISuggestionAuditRepository';
import { AISuggestionCRUDRepository } from './AISuggestionCRUDRepository';
import { AISuggestionQueryRepository } from './AISuggestionQueryRepository';
import { aiSuggestionRowToEntity } from './AISuggestionMapper';
import type {
  AISuggestion,
  AISuggestionAudit,
  AISuggestionRow,
  AuditAction,
  CreateSuggestionInput,
  SuggestionQueryOptions,
  SuggestionStatus,
} from './AISuggestion.types';

export class AISuggestionRepositoryFacade extends BaseRepository<
  AISuggestionRow,
  CreateSuggestionInput,
  Partial<AISuggestionRow>
> {
  private readonly crud: AISuggestionCRUDRepository;
  private readonly query: AISuggestionQueryRepository;
  private readonly audit: AISuggestionAuditRepository;

  constructor(db: IDatabaseAccess) {
    super(db, 'ai_suggestions');
    this.audit = new AISuggestionAuditRepository(db);
    this.crud = new AISuggestionCRUDRepository(db, this.audit);
    this.query = new AISuggestionQueryRepository(db);
  }

  // ---- CRUD + workflow (forward to crud sub-repo) ----

  async create(input: CreateSuggestionInput): Promise<AISuggestionRow> {
    return this.crud.create(input);
  }

  async createMany(
    inputs: CreateSuggestionInput[]
  ): Promise<AISuggestionRow[]> {
    return this.crud.createMany(inputs);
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
    return this.crud.update(id, data);
  }

  async delete(id: string): Promise<boolean> {
    return this.crud.delete(id);
  }

  async updatePayload(
    id: string,
    payload: Record<string, unknown>
  ): Promise<AISuggestionRow | null> {
    return this.crud.updatePayload(id, payload);
  }

  async approve(id: string, userId: string): Promise<AISuggestion | null> {
    return this.crud.approve(id, userId);
  }

  async dismiss(id: string, userId: string): Promise<AISuggestion | null> {
    return this.crud.dismiss(id, userId);
  }

  async defer(id: string, userId: string): Promise<AISuggestion | null> {
    return this.crud.defer(id, userId);
  }

  async bulkApprove(ids: string[], userId: string): Promise<number> {
    return this.crud.bulkApprove(ids, userId);
  }

  async bulkDismiss(ids: string[], userId: string): Promise<number> {
    return this.crud.bulkDismiss(ids, userId);
  }

  async clearBySource(sourceContext: string): Promise<number> {
    return this.crud.clearBySource(sourceContext);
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

  async getCountByStatus(): Promise<Record<SuggestionStatus, number>> {
    return this.query.getCountByStatus();
  }

  async archiveStale(
    daysOld: number = 30,
    reason: string = 'auto_expired'
  ): Promise<number> {
    return this.query.archiveStale(daysOld, reason);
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
