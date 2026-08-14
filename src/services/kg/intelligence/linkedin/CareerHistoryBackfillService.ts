// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 56.3 — turn a rich-profile `experiences[]` into dated historical
 * `works_at` relations (FR-AR48). This is orchestration + a dedup/conflict
 * matcher; it COMPOSES existing pieces (company resolve-or-create + the
 * canonical `createWorksAtRelation` writer + provenance observations) and never
 * forks a new relation-insert path.
 *
 * Rules:
 *  - ENDED positions become dated historical `works_at`. An `is_current`
 *    experience is RECONCILED, not skipped (AC6): if it names a different
 *    current employer than the graph already has, the canonical writer's
 *    rotation (`closePreviousEmployment`) runs so exactly one current
 *    `works_at` remains; if it already matches the current employer it is a
 *    no-op skip (idempotent).
 *  - Company + overlapping-period dedupe (AC2): same company + overlap → skip
 *    (idempotency, AC5); different company + overlapping window → a conflict
 *    card in the existing Review Inbox, never an overwrite (AC4).
 *  - Provenance on every created relation (AC3): source + confidence + an
 *    observation, reusing the diff/apply observation shape.
 *  - Persistence is PER-WRITE, not one enclosing transaction. Production wires
 *    no `transactionManager` (see IntelligenceServiceFacade): each
 *    company-resolve + `works_at` write is individually atomic (the writer
 *    holds the TransactionManager), and the whole run is idempotent-retry-safe
 *    — a re-run dedupes already-written stints (AC5) rather than relying on
 *    all-or-nothing rollback. A `transactionManager` may be injected (tests) to
 *    wrap the run, but that is optional wiring, not the production path.
 */
import { randomUUID } from 'node:crypto';
import {
  normalizeExperienceDate,
  toStorableDate,
  coarsenStoredDate,
} from './experienceDateNormalizer';
import type { Period } from './employmentOverlap';
import {
  classifyEmployment,
  type ExistingEmployment,
} from './careerHistoryMatcher';

export interface BackfillExperience {
  company: string;
  title?: string;
  start_date?: string;
  end_date?: string;
  is_current?: boolean;
  location?: string;
}

export interface BackfillProfile {
  experiences: BackfillExperience[];
}

export interface BackfillOptions {
  source: string; // e.g. 'linkedin_enrichment'
  confidence: number;
  userId?: string;
}

export interface BackfillResult {
  created: number;
  skipped: number;
  conflicts: number;
  skippedCurrent: number;
  skippedNoCompany: number;
  /**
   * Ids of Company entities the run NEWLY created (via `findOrCreateCompany`)
   * so the IPC handler can broadcast a `kg:change` for each — a backfill that
   * mints a new employer otherwise only refreshed the Contact, leaving live
   * company-list / graph views stale. Empty when every employer already existed
   * (or the wired company manager can't report creation).
   */
  createdCompanyIds: string[];
}

// ── Narrow collaborator interfaces (decoupled from the concrete facades) ──────

interface CompanyEntity {
  id: string;
  name?: string | null;
}

interface RelationRow {
  id: string;
  to_entity_id: string;
  properties?: Record<string, unknown> | null;
  /**
   * `is_current` COLUMN (from the `SELECT *` queryRelations row), flipped to
   * false by `endRelation`. NOT `properties.is_current` — a role rotated away
   * via the lifecycle path keeps a stale `properties.is_current: true`.
   */
  is_current?: boolean;
  /**
   * `valid_to` COLUMN — the genuine tenure end stamped by `endRelation` when a
   * `works_at` is rotated away (LinkedIn job change / Apple-Contacts sync). The
   * `properties` JSON `end_date` is never written on that path, so this column
   * is the only place the real end lives.
   */
  valid_to?: Date | string | null;
}

export interface BackfillDeps {
  companyRelationManager: {
    findOrCreateCompany(
      name: string,
      industry?: string,
      userId?: string
    ): Promise<CompanyEntity | null>;
    /**
     * Optional — like {@link findOrCreateCompany} but also reports whether the
     * company was CREATED (vs found), so the backfill can collect created ids
     * for a `kg:change` broadcast. When unwired, the run falls back to
     * `findOrCreateCompany` and reports no created companies.
     */
    findOrCreateCompanyDetailed?(
      name: string,
      industry?: string,
      userId?: string
    ): Promise<{ entity: CompanyEntity | null; created: boolean }>;
    createWorksAtRelation(
      contact: { id: string },
      company: { id: string },
      options: {
        jobTitle?: string;
        startDate?: string | null;
        endDate?: string;
        isCurrent?: boolean;
        userId?: string;
        source?: string;
        confidence?: number;
      }
    ): Promise<{ id?: string } | null>;
  };
  relationshipService: {
    queryRelations(opts: {
      from_entity_id: string;
      relation_type: string;
      includeEnded?: boolean;
    }): Promise<{ success?: boolean; data?: RelationRow[] }>;
  };
  /** Optional — resolves a company entity's display name for conflict evidence
   *  (review P6). When unwired, existing company names stay null. */
  entityService?: {
    getEntity(id: string): Promise<{ data?: { name?: string | null } | null }>;
  };
  suggestionRepo: {
    create(input: {
      suggestionType: 'relationship';
      payload: Record<string, unknown>;
      confidence: number;
      sourceContext?: string;
    }): Promise<unknown>;
    findWithOptions(opts: {
      status?: string[];
      suggestionType?: 'relationship';
      sourceContext?: string;
      entityId?: string;
      limit?: number;
    }): Promise<Array<{ payload: Record<string, unknown> | string }>>;
  };
  observationRepo: {
    create(observation: {
      id: string;
      entity_id: string;
      observation_type: string;
      category: string;
      content: string;
      properties: Record<string, unknown>;
      confidence: number;
      source: string;
    }): void;
  };
  transactionManager?: {
    withTransaction<T>(fn: () => Promise<T>): Promise<T>;
  };
}

export const EMPLOYMENT_CONFLICT_KIND = 'employment_conflict';
export const BACKFILL_SOURCE_CONTEXT = 'career_history_backfill';
const OBSERVATION_TYPE = 'career_history_backfilled';
const OBSERVATION_CATEGORY = 'integration';

/** Normalize a `valid_to` COLUMN value (Date | ISO string | null) to a plain
 *  `YYYY-MM-DD` string for period comparison; undefined when unset. */
function validToColumnToDateString(
  validTo: Date | string | null | undefined
): string | undefined {
  if (validTo == null) return undefined;
  if (validTo instanceof Date) return validTo.toISOString().slice(0, 10);
  return validTo;
}

/**
 * Read a works_at relation's period, honoring both JSON date vocabularies AND
 * the `valid_to` COLUMN.
 *
 * Effective end = `COALESCE(json end_date, valid_to column)`: a role rotated
 * away by `endRelation` (LinkedIn job change / Apple sync) carries NO
 * `properties.end_date` — its real tenure end lives only in the `valid_to`
 * COLUMN. Reading JSON alone made such a stint look open-ended (+infinity), so a
 * later, genuinely-new, non-overlapping job mis-classified as a conflict, and a
 * same-company rejoin as identical (silent data loss).
 *
 * Stored dates are full-ISO (the writer padded year/month-only backfill dates to
 * day precision for the validator). `coarsenStoredDate` recovers the coarse
 * granularity they were padded from so a re-extracted year-only candidate
 * dedupes against them on re-apply (AC5) instead of duplicating — see
 * {@link coarsenStoredDate} for why plain normalization collapses "2019" →
 * "2019-01" and breaks the round-trip.
 */
function relationPeriod(
  props: Record<string, unknown> | null | undefined,
  validToColumn?: Date | string | null
): Period {
  const p = props ?? {};
  const start = (p.start_date ?? p.valid_from) as string | undefined;
  const jsonEnd = (p.end_date ?? p.valid_to) as string | undefined;
  const end = jsonEnd ?? validToColumnToDateString(validToColumn);
  return {
    start: coarsenStoredDate(start, 'start'),
    end: coarsenStoredDate(end, 'end'),
  };
}

export class CareerHistoryBackfillService {
  constructor(private readonly deps: BackfillDeps) {}

  async backfill(
    contactId: string,
    profile: BackfillProfile,
    options: BackfillOptions
  ): Promise<BackfillResult> {
    const run = () => this.runBackfill(contactId, profile, options);
    return this.deps.transactionManager
      ? this.deps.transactionManager.withTransaction(run)
      : run();
  }

  private async runBackfill(
    contactId: string,
    profile: BackfillProfile,
    options: BackfillOptions
  ): Promise<BackfillResult> {
    const result: BackfillResult = {
      created: 0,
      skipped: 0,
      conflicts: 0,
      skippedCurrent: 0,
      skippedNoCompany: 0,
      createdCompanyIds: [],
    };

    // Existing employment for dedup — loaded once, updated as we create.
    const existing = await this.loadExistingEmployment(contactId);

    for (const exp of profile.experiences) {
      if (!exp.company || exp.company.trim().length === 0) {
        result.skippedNoCompany++;
        continue;
      }

      // Eager company resolution — BEFORE classification, so a conflicted /
      // rejected / current experience still persists (or reuses) the Company
      // entity. Intentional side effect (review): company names are deduped and
      // cheap to create, and a conflict card's evidence needs the resolved
      // company id/name. Not a leak — do not "optimize" this to only run on the
      // create path.
      const company = await this.resolveCompany(exp.company, options, result);
      if (!company) {
        result.skippedNoCompany++;
        continue;
      }

      if (exp.is_current === true) {
        await this.reconcileCurrentExperience(
          contactId,
          exp,
          company,
          existing,
          options,
          result
        );
        continue;
      }

      await this.applyEndedExperience(
        contactId,
        exp,
        company,
        existing,
        options,
        result
      );
    }

    return result;
  }

  /**
   * ENDED experience → dedupe / conflict / create the dated historical
   * `works_at` (+ provenance). A null writer result is a FAILED write (review):
   * do not write provenance, count it created, or push a phantom dedup entry.
   */
  // eslint-disable-next-line max-params
  private async applyEndedExperience(
    contactId: string,
    exp: BackfillExperience,
    company: CompanyEntity,
    existing: ExistingEmployment[],
    options: BackfillOptions,
    result: BackfillResult
  ): Promise<void> {
    const period: Period = {
      start: normalizeExperienceDate(exp.start_date),
      end: normalizeExperienceDate(exp.end_date),
    };
    const classification = classifyEmployment(
      { companyId: company.id, period },
      existing
    );

    if (classification.kind === 'identical') {
      result.skipped++;
      return;
    }
    if (classification.kind === 'conflict') {
      await this.queueConflict({
        contactId,
        exp,
        company,
        period,
        conflictsWith: classification.conflictsWith,
        options,
      });
      result.conflicts++;
      return;
    }

    const created =
      await this.deps.companyRelationManager.createWorksAtRelation(
        { id: contactId },
        { id: company.id },
        {
          jobTitle: exp.title,
          // Pad the comparison-form date to full YYYY-MM-DD for persistence:
          // the relation validator rejects "2020"/"2020-06", so a year/
          // month-only backfill would silently never write. null (dateless)
          // stays null → NULL start (review D2). Start pads to the period's
          // first day, end to its last (review follow-up: validation blocker).
          startDate: toStorableDate(period.start, 'start'),
          endDate: toStorableDate(period.end, 'end') ?? undefined,
          isCurrent: false,
          userId: options.userId,
          // Relation-level provenance (review D3).
          source: options.source,
          confidence: options.confidence,
        }
      );
    if (!created) {
      // Failed write — surface it as a non-creation, never a silent success.
      result.skipped++;
      return;
    }
    this.writeProvenance(contactId, exp, company, options);
    // Track the new relation so later experiences dedupe against it. Use the
    // real created id when available (review P5 — no synthetic `pending-*` id
    // leaks into a conflict payload).
    existing.push({
      relationId: created.id ?? '',
      companyId: company.id,
      companyName: company.name ?? exp.company,
      period,
    });
    result.created++;
  }

  /**
   * CURRENT experience (AC6) → reconcile the single current employer by
   * rotation instead of skipping. If the graph's current employer is already
   * this company, it is a no-op skip (idempotent). Otherwise the canonical
   * writer creates an `is_current` `works_at`, whose `closePreviousEmployment`
   * ends any prior current role — so exactly one current relation remains.
   */
  // eslint-disable-next-line max-params
  private async reconcileCurrentExperience(
    contactId: string,
    exp: BackfillExperience,
    company: CompanyEntity,
    existing: ExistingEmployment[],
    options: BackfillOptions,
    result: BackfillResult
  ): Promise<void> {
    if (existing.some((e) => e.isCurrent && e.companyId === company.id)) {
      // Already the current employer for this company — genuine skip.
      result.skippedCurrent++;
      return;
    }
    const created =
      await this.deps.companyRelationManager.createWorksAtRelation(
        { id: contactId },
        { id: company.id },
        {
          jobTitle: exp.title,
          startDate: toStorableDate(
            normalizeExperienceDate(exp.start_date),
            'start'
          ),
          isCurrent: true,
          userId: options.userId,
          source: options.source,
          confidence: options.confidence,
        }
      );
    if (!created) {
      // Failed write — not a genuine skip; do not claim provenance/creation.
      result.skipped++;
      return;
    }
    this.writeProvenance(contactId, exp, company, options);
    // The writer rotated any prior current role to ended; mirror that in-memory
    // so a later experience in this run sees exactly one current employer.
    for (const e of existing) e.isCurrent = false;
    existing.push({
      relationId: created.id ?? '',
      companyId: company.id,
      companyName: company.name ?? exp.company,
      period: { start: normalizeExperienceDate(exp.start_date), end: null },
      isCurrent: true,
    });
    result.created++;
  }

  /**
   * Resolve (find-or-create) the Company entity, recording its id in
   * `result.createdCompanyIds` when it was NEWLY created — deduped, so the same
   * new company named by two experiences is broadcast once. Prefers the
   * `findOrCreateCompanyDetailed` reporting variant; falls back to plain
   * `findOrCreateCompany` (no creation reporting) when it is not wired.
   */
  private async resolveCompany(
    companyName: string,
    options: BackfillOptions,
    result: BackfillResult
  ): Promise<CompanyEntity | null> {
    const mgr = this.deps.companyRelationManager;
    if (mgr.findOrCreateCompanyDetailed) {
      const { entity, created } = await mgr.findOrCreateCompanyDetailed(
        companyName,
        undefined,
        options.userId
      );
      if (entity && created && !result.createdCompanyIds.includes(entity.id)) {
        result.createdCompanyIds.push(entity.id);
      }
      return entity;
    }
    return mgr.findOrCreateCompany(companyName, undefined, options.userId);
  }

  private async loadExistingEmployment(
    contactId: string
  ): Promise<ExistingEmployment[]> {
    const res = await this.deps.relationshipService.queryRelations({
      from_entity_id: contactId,
      relation_type: 'works_at',
      // Include stints rotated away by endRelation (is_current column 0): the
      // default query hides them, so a re-applied backfill would recreate a
      // duplicate of an already-ended stint.
      includeEnded: true,
    });
    // Don't let a failed read masquerade as "no existing employment" — that
    // would silently disable dedup and create duplicates (review, edge finding).
    if (res.success === false) {
      throw new Error('failed to load existing employment for dedup');
    }
    return Promise.all(
      (res.data ?? []).map(async (r) => ({
        relationId: r.id,
        companyId: r.to_entity_id,
        companyName: await this.resolveCompanyName(r.to_entity_id),
        // Effective end reads the valid_to COLUMN when the JSON has no end_date
        // (a stint rotated away by endRelation).
        period: relationPeriod(r.properties, r.valid_to),
        // A relation is CURRENT only when it was NOT lifecycle-ended: endRelation
        // stamps valid_to + flips the is_current COLUMN to 0 while leaving a stale
        // `properties.is_current: true`. So gate on the COLUMN/valid_to first,
        // then honor the JSON flag (the column is otherwise always 1 for a
        // freshly-written works_at — its employment-current state lives in JSON).
        isCurrent:
          r.valid_to == null &&
          r.is_current !== false &&
          r.properties?.is_current === true,
      }))
    );
  }

  /** Resolve a company entity's name for conflict-card evidence (review P6);
   *  null when no entity resolver is wired or the lookup fails. */
  private async resolveCompanyName(companyId: string): Promise<string | null> {
    if (!this.deps.entityService) return null;
    try {
      const res = await this.deps.entityService.getEntity(companyId);
      return res.data?.name ?? null;
    } catch {
      return null;
    }
  }

  private writeProvenance(
    contactId: string,
    exp: BackfillExperience,
    company: CompanyEntity,
    options: BackfillOptions
  ): void {
    this.deps.observationRepo.create({
      id: randomUUID(),
      entity_id: contactId,
      observation_type: OBSERVATION_TYPE,
      category: OBSERVATION_CATEGORY,
      content: `career_history backfilled: ${company.name ?? exp.company}${
        exp.title ? ` — ${exp.title}` : ''
      }`,
      properties: {
        company_id: company.id,
        company_name: company.name ?? exp.company,
        title: exp.title ?? null,
        start_date: normalizeExperienceDate(exp.start_date),
        end_date: normalizeExperienceDate(exp.end_date),
      },
      confidence: options.confidence,
      source: options.source,
    });
  }

  private async queueConflict(args: {
    contactId: string;
    exp: BackfillExperience;
    company: CompanyEntity;
    period: Period;
    conflictsWith: ExistingEmployment;
    options: BackfillOptions;
  }): Promise<void> {
    const { contactId, exp, company, period, conflictsWith, options } = args;
    // Idempotency (AC5): don't re-queue a conflict already decided or waiting for
    // the same contact + company + period. The payload now carries `entity_id`
    // (review P1), so the repo can compile `entityId` to
    // `json_extract(payload,'$.entity_id')` and scope the scan to THIS contact in
    // SQL — no global page cap needed. `rejected` is included (review) so a
    // user's decline is not silently re-created on the next enrichment run.
    const existingCards = await this.deps.suggestionRepo.findWithOptions({
      status: ['pending', 'deferred', 'rejected'],
      suggestionType: 'relationship',
      sourceContext: BACKFILL_SOURCE_CONTEXT,
      entityId: contactId,
    });
    const already = existingCards.some((card) => {
      const payload =
        typeof card.payload === 'string'
          ? (JSON.parse(card.payload) as Record<string, unknown>)
          : card.payload;
      return (
        payload.kind === EMPLOYMENT_CONFLICT_KIND &&
        (payload.entity_id === contactId || payload.contact_id === contactId) &&
        payload.extracted_company_id === company.id &&
        payload.period_start === period.start &&
        payload.period_end === period.end
      );
    });
    if (already) return;

    await this.deps.suggestionRepo.create({
      suggestionType: 'relationship',
      confidence: options.confidence,
      sourceContext: BACKFILL_SOURCE_CONTEXT,
      payload: {
        kind: EMPLOYMENT_CONFLICT_KIND,
        // Per-contact filter key (review P1): the repo's `entityId` option
        // reads `$.entity_id`. `contact_id` is kept for existing readers.
        entity_id: contactId,
        contact_id: contactId,
        extracted_company_id: company.id,
        extracted_company_name: company.name ?? exp.company,
        extracted_title: exp.title ?? null,
        period_start: period.start,
        period_end: period.end,
        // Carry the extraction confidence so the accept path
        // (applyEmploymentConflict) stamps the created works_at with the real
        // confidence instead of falling back to undefined/hardcoded.
        confidence: options.confidence,
        // Evidence: what the graph already has for the overlapping window.
        // Null (not a synthetic id) when the conflict is against a relation
        // created earlier in this same run and no real id was returned (P5).
        existing_relation_id: conflictsWith.relationId || null,
        existing_company_id: conflictsWith.companyId,
        existing_company_name: conflictsWith.companyName ?? null,
        existing_period_start: conflictsWith.period.start,
        existing_period_end: conflictsWith.period.end,
        source: options.source,
      },
    });
  }
}
