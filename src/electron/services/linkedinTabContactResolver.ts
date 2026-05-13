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
import type { ContactRelationsMap } from '../../services/kg/contacts/ContactHydrationService';
import type { ServiceResult } from '../../types/services';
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

export interface LinkedInTabResolverDeps {
  entityService: EntityLookupLike;
  /** Optional: when null, the resolver skips the company lookup. */
  hydrationService: ContactRelationsLookupLike | null;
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
    if (!company || !company.is_current) {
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
