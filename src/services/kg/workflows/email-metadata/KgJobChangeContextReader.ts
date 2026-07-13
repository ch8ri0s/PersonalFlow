// SPDX-License-Identifier: EUPL-1.2
/**
 * Production adapter binding `ContactJobContextReaderLike` (Story 55.6) to the
 * Knowledge Graph.
 *
 * Reads the resolved contact's denormalized employer from `contact_list_cache`
 * (`current_company` / `current_company_id`, populated by the works_at
 * triggers) and derives:
 *  - `known_email_domains` from the contact's PRIMARY email domain. Deliberately
 *    narrow (primary only) for precision-with-recall: the hint should fire when
 *    a sender uses a domain different from the contact's established primary,
 *    even though the sender's own Email entity is what resolved the contact.
 *  - `employer_domains` from the current employer Company entity's
 *    `properties.domain`, when present (usually absent — the KG stores company
 *    NAMES, not domains — so `employer_domains` is often empty and condition
 *    (d) simply does not fire).
 *
 * Read-only: this adapter never writes, and never touches `works_at`.
 */

import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { EmailNormalizer } from '../../../../shared/matching/normalize/Email';
import { normalizeDomain } from '../../../../utils/normalizationUtils';
import { logger } from '../../../../utils/logger';
import type {
  ContactJobContextReaderLike,
  JobChangeContactContext,
} from '../JobChangeHintService.types';

interface CacheRow {
  current_company: string | null;
  current_company_id: string | null;
  primary_email: string | null;
}

export class KgJobChangeContextReader implements ContactJobContextReaderLike {
  private readonly normalizer = new EmailNormalizer();

  constructor(private readonly db: IDatabaseAccess) {}

  async getContactJobContext(
    contactId: string
  ): Promise<JobChangeContactContext | null> {
    const cache = (await this.db.get(
      `SELECT current_company, current_company_id, primary_email
         FROM contact_list_cache
        WHERE id = ?`,
      [contactId]
    )) as CacheRow | undefined;

    if (!cache) return null;

    const knownDomains: string[] = [];
    const primaryDomain = this.normalizer.extractDomain(
      this.normalizer.normalize(cache.primary_email ?? '')
    );
    if (primaryDomain) knownDomains.push(primaryDomain);

    return {
      current_company: cache.current_company ?? null,
      current_company_id: cache.current_company_id ?? null,
      known_email_domains: knownDomains,
      employer_domains: await this.employerDomains(cache.current_company_id),
    };
  }

  /** The current employer Company entity's `properties.domain`, if any. */
  private async employerDomains(companyId: string | null): Promise<string[]> {
    if (!companyId) return [];
    try {
      const row = (await this.db.get(
        `SELECT properties FROM entities WHERE id = ? AND is_current = 1`,
        [companyId]
      )) as { properties: string | null } | undefined;
      if (!row?.properties) return [];
      const props = JSON.parse(row.properties) as { domain?: unknown };
      if (typeof props.domain !== 'string' || !props.domain.trim()) return [];
      const normalized = normalizeDomain(props.domain);
      return normalized ? [normalized] : [];
    } catch (error) {
      // A malformed properties blob must not abort a hint pass — degrade to
      // "employer domain unknown" (condition (d) simply won't fire).
      logger.debug('job-change: employer-domain read failed', {
        workflow: 'job_change_domain_v1',
        error: (error as Error).message,
      });
      return [];
    }
  }
}
