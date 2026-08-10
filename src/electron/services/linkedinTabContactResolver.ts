// SPDX-License-Identifier: EUPL-1.2
/**
 * Resolves the LinkedIn navigation target for a contact (Story 44.2 Task 3).
 *
 * Returns either a stored profile URL or a constructed people-search
 * query, falling back to LinkedIn `/feed/` when no name or company is
 * known. Deliberately *pure orchestration*: the entity and hydration
 * deps are injected per call via narrow `Like` interfaces, so unit
 * tests need no SQLite or Electron setup.
 */
import type { Entity } from '../../types/kg/entity.types';
import type { Relation } from '../../services/kg/RelationshipService.types';
import type { ContactRelationsMap } from '../../services/kg/contacts/ContactHydrationService';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import { logger } from '../../utils/logger';

/** Narrow facade surface needed by the resolver — entity lookup only. */
export interface EntityLookupLike {
  getEntity(id: string): Promise<ServiceResult<Entity | null>>;
}

/** Narrow surface needed by the resolver — current-employment lookup only. */
export interface ContactRelationsLookupLike {
  getContactRelations(
    contactIds: string[]
  ): Promise<ServiceResult<Map<string, ContactRelationsMap>>>;
}

/**
 * Narrow surface needed by Story 44.3's diff resolver — `works_at`
 * relation query. Returns active relations only; the resolver picks the
 * one with the most-recent `valid_from`.
 */
export interface RelationQueryLookupLike {
  queryRelations(options: {
    from_entity_id: string;
    relation_type: string;
    is_current: true;
  }): Promise<ServiceResult<Relation[]>>;
}

export interface LinkedInTabResolverDeps {
  entityService: EntityLookupLike;
  /** Optional: when null, the resolver skips the company lookup. */
  hydrationService: ContactRelationsLookupLike | null;
}

/**
 * Story 44.3 — the contact's current employment as needed by the
 * opt-in diff. `relationId` is the `works_at` row ID; `company` is the
 * resolved company entity (looked up via `entityService.getEntity`);
 * `jobTitle` is sourced from the relation's canonical `properties.title`
 * key (CompanyRelationManager), with legacy `position` / `job_title`
 * fallbacks for pre-migration rows.
 */
export interface CurrentEmployment {
  relationId: string;
  company: { id: string; name: string };
  jobTitle: string | null;
}

export type LinkedInNavigationTarget =
  | { linkedinUrl: string }
  | { searchQuery: string };

/**
 * Structured error code surfaced by the channel when the contact behind
 * `contactId` cannot be loaded. Renderer maps this to an i18n string.
 */
export const CONTACT_NOT_FOUND = 'LINKEDIN_TAB_CONTACT_NOT_FOUND';

const LINKEDIN_FEED_FALLBACK = 'https://www.linkedin.com/feed/';

export interface ResolveLinkedInNavigationTargetOptions {
  /**
   * When true, skip the stored-URL branch and always build a search
   * query from name + current employment. Used by the "Search instead"
   * action (Story 44.2 Task 4.4 → `kg:linkedin-tab:navigate-search`).
   */
  forceSearch?: boolean;
}

/**
 * Compute the LinkedIn navigation target for `contactId`.
 *
 * - `null` if the contact cannot be loaded (caller surfaces
 *   `LINKEDIN_TAB_CONTACT_NOT_FOUND`).
 * - `{linkedinUrl}` if the contact has a stored `linkedin_url` (skipped
 *   when `forceSearch` is true).
 * - `{searchQuery}` built from `first_name` / `last_name` / current
 *   company name (omitting tokens that are absent or whitespace).
 * - `{linkedinUrl: '/feed/'}` when no usable name *or* company exists —
 *   the user can search manually inside the embedded view.
 */
export async function resolveLinkedInNavigationTarget(
  contactId: string,
  deps: LinkedInTabResolverDeps,
  options: ResolveLinkedInNavigationTargetOptions = {}
): Promise<LinkedInNavigationTarget | null> {
  const entityResult = await deps.entityService.getEntity(contactId);
  if (!entityResult.success || !entityResult.data) {
    return null;
  }

  const props = (entityResult.data.properties ?? {}) as Record<string, unknown>;

  if (!options.forceSearch) {
    const storedUrl = readString(props.linkedin_url);
    if (storedUrl) {
      return { linkedinUrl: storedUrl };
    }
  }

  const firstName = readString(props.first_name);
  const lastName = readString(props.last_name);
  const companyName = deps.hydrationService
    ? await readCurrentCompanyName(contactId, deps.hydrationService)
    : null;

  const tokens = [firstName, lastName, companyName].filter(
    (s): s is string => typeof s === 'string' && s.length > 0
  );

  if (tokens.length === 0) {
    return { linkedinUrl: LINKEDIN_FEED_FALLBACK };
  }

  return { searchQuery: tokens.join(' ') };
}

function readString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Comparison key (epoch ms) for the multi-current-employment tiebreak.
 * Prefers `properties.$.start_date` (the canonical employment date), falls
 * back to `properties.$.valid_from` (legacy ISO), then the row's `created_at`.
 * Unparseable / absent values sort as 0 (oldest). See `readCurrentEmployment`.
 */
function employmentSortTime(relation: Relation): number {
  const props = (relation.properties ?? {}) as Record<string, unknown>;
  const candidate =
    readString(props.start_date) ??
    readString(props.valid_from) ??
    (relation.created_at ? String(relation.created_at) : null);
  if (candidate === null) {
    return 0;
  }
  const time = new Date(candidate).getTime();
  return Number.isNaN(time) ? 0 : time;
}

async function readCurrentCompanyName(
  contactId: string,
  hydration: ContactRelationsLookupLike
): Promise<string | null> {
  try {
    const result = await hydration.getContactRelations([contactId]);
    if (!result.success || !result.data) {
      return null;
    }
    const relations = result.data.get(contactId);
    const company = relations?.company;
    if (!company?.is_current) {
      return null;
    }
    return readString(company.name);
  } catch (error) {
    // Code-review patch P9: log transient hydration failures at warn
    // level so silent "no company" search queries are traceable.
    logger.warn(
      'linkedinTabContactResolver: hydration lookup failed; falling back to name-only search',
      { contactId, error: (error as Error).message }
    );
    return null;
  }
}

/**
 * Story 44.3 — resolve the contact's current employment for diffing.
 *
 * Pure orchestration over a relation query + a company-entity lookup.
 * Returns `null` when the contact has no active `works_at` relation
 * (which the caller maps to "no diff possible — show inline note"
 * rather than a hard error).
 *
 * Tiebreak when multiple `is_current=true` relations exist (rare but
 * valid): the one with the most-recent employment start wins. Story 56.1
 * dropped the `relations.valid_from` COLUMN, so the key is derived from the
 * relation's `properties` JSON — preferring `$.start_date` (the canonical
 * employment date), falling back to `$.valid_from` (legacy ISO), then the
 * row's `created_at`. This matches the spec's AC4 "most-recent active
 * employment" requirement.
 */
export async function readCurrentEmployment(
  contactId: string,
  deps: {
    entityService: EntityLookupLike;
    relationService: RelationQueryLookupLike;
  }
): Promise<CurrentEmployment | null> {
  let relations: Relation[] = [];
  try {
    const result = await deps.relationService.queryRelations({
      from_entity_id: contactId,
      relation_type: 'works_at',
      is_current: true,
    });
    if (!result.success || !result.data) {
      return null;
    }
    relations = result.data;
  } catch (error) {
    logger.warn(
      'linkedinTabContactResolver.readCurrentEmployment: relation query failed',
      { contactId, error: (error as Error).message }
    );
    return null;
  }

  // Fix (export-drift train): the query's `is_current: true` filters the
  // ROW soft-delete/lifecycle flag only. Employment currency lives in the
  // relation PROPERTIES (`properties.is_current` — canonical per
  // src/services/kg/CLAUDE.md): a past stint closed by
  // closePreviousEmployment keeps row is_current=1 but stamps
  // properties.is_current=false, and must not resolve as current. A missing
  // property means "current" so legacy rows keep resolving.
  relations = relations.filter((rel) => {
    const value = (rel.properties as Record<string, unknown> | undefined)
      ?.is_current;
    return value !== false && value !== 0 && value !== 'false';
  });

  if (relations.length === 0) {
    return null;
  }

  // Tiebreak — most-recent employment start wins. The comparison key is
  // derived from `properties` ($.start_date → $.valid_from) with a `created_at`
  // fallback, because the `valid_from` COLUMN was dropped in Story 56.1.
  // Explicit comparator (SonarCloud S2871).
  const sorted = [...relations].sort(
    (a, b) => employmentSortTime(b) - employmentSortTime(a)
  );
  const chosen = sorted[0];

  const companyResult = await deps.entityService.getEntity(chosen.to_entity_id);
  if (!companyResult.success || !companyResult.data) {
    return null;
  }
  const companyEntity = companyResult.data;
  const companyName =
    readString(
      (companyEntity.properties as Record<string, unknown> | undefined)?.name
    ) ?? readString(companyEntity.name);
  if (!companyName) {
    return null;
  }

  const props = (chosen.properties ?? {}) as Record<string, unknown>;
  // Canonical `title` key first (readString maps '' to null so the
  // canonical writer's empty title falls through to the legacy keys).
  const jobTitle =
    readString(props.title) ??
    readString(props.position) ??
    readString(props.job_title);

  return {
    relationId: chosen.id,
    company: { id: companyEntity.id, name: companyName },
    jobTitle,
  };
}
