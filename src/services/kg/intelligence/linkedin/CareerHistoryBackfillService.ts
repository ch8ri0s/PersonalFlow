// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 56.3 — turn a rich-profile `experiences[]` into dated historical
 * `works_at` relations (FR-AR48). This is orchestration + a dedup/conflict
 * matcher; it COMPOSES existing pieces (company resolve-or-create + the
 * canonical `createWorksAtRelation` writer + provenance observations) and never
 * forks a new relation-insert path.
 *
 * Rules:
 *  - ENDED positions only. An `is_current` experience is SKIPPED here — the
 *    single current role stays governed by the existing rotation machinery, so
 *    backfill never creates a second current `works_at` (AC6).
 *  - Company + overlapping-period dedupe (AC2): same company + overlap → skip
 *    (idempotency, AC5); different company + overlapping window → a conflict
 *    card in the existing Review Inbox, never an overwrite (AC4).
 *  - Provenance on every created relation (AC3): source + confidence + an
 *    observation, reusing the diff/apply observation shape.
 *  - The whole per-contact backfill runs in ONE transaction (AC5 atomicity).
 */
import { randomUUID } from 'node:crypto';
import {
  normalizeExperienceDate,
  toStorableDate,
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
}

export interface BackfillDeps {
  companyRelationManager: {
    findOrCreateCompany(
      name: string,
      industry?: string,
      userId?: string
    ): Promise<CompanyEntity | null>;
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

/** Read a works_at relation's period, honoring both JSON date vocabularies. */
function relationPeriod(
  props: Record<string, unknown> | null | undefined
): Period {
  const p = props ?? {};
  const start = (p.start_date ?? p.valid_from) as string | undefined;
  const end = (p.end_date ?? p.valid_to) as string | undefined;
  return {
    start: normalizeExperienceDate(start),
    end: normalizeExperienceDate(end),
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
    };

    // Existing employment for dedup — loaded once, updated as we create.
    const existing = await this.loadExistingEmployment(contactId);

    for (const exp of profile.experiences) {
      if (exp.is_current === true) {
        // Current role stays with the existing rotation machinery (AC6).
        result.skippedCurrent++;
        continue;
      }
      if (!exp.company || exp.company.trim().length === 0) {
        result.skippedNoCompany++;
        continue;
      }

      const company =
        await this.deps.companyRelationManager.findOrCreateCompany(
          exp.company,
          undefined,
          options.userId
        );
      if (!company) {
        result.skippedNoCompany++;
        continue;
      }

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
        continue;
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
        continue;
      }

      // new → create the ended historical relation + provenance.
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
      this.writeProvenance(contactId, exp, company, options);
      // Track the new relation so later experiences dedupe against it. Use the
      // real created id when available (review P5 — no synthetic `pending-*` id
      // leaks into a conflict payload).
      existing.push({
        relationId: created?.id ?? '',
        companyId: company.id,
        companyName: company.name ?? exp.company,
        period,
      });
      result.created++;
    }

    return result;
  }

  private async loadExistingEmployment(
    contactId: string
  ): Promise<ExistingEmployment[]> {
    const res = await this.deps.relationshipService.queryRelations({
      from_entity_id: contactId,
      relation_type: 'works_at',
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
        period: relationPeriod(r.properties),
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
    // Idempotency (AC5): don't re-queue an already-pending/deferred conflict for
    // the same contact + company + period. NOTE (review P1): do NOT pass
    // `entityId` — the repo compiles it to `json_extract(payload,'$.entity_id')`,
    // a key this payload does not have (it uses `contact_id`), so the filter
    // would match zero rows and every re-apply would duplicate the card. Scan by
    // sourceContext and match `contact_id` in JS below instead.
    const existingCards = await this.deps.suggestionRepo.findWithOptions({
      status: ['pending', 'deferred'],
      suggestionType: 'relationship',
      sourceContext: BACKFILL_SOURCE_CONTEXT,
      limit: 200,
    });
    const already = existingCards.some((card) => {
      const payload =
        typeof card.payload === 'string'
          ? (JSON.parse(card.payload) as Record<string, unknown>)
          : card.payload;
      return (
        payload.kind === EMPLOYMENT_CONFLICT_KIND &&
        payload.contact_id === contactId &&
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
        contact_id: contactId,
        extracted_company_id: company.id,
        extracted_company_name: company.name ?? exp.company,
        extracted_title: exp.title ?? null,
        period_start: period.start,
        period_end: period.end,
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
