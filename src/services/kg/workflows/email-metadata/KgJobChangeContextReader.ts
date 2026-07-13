// SPDX-License-Identifier: EUPL-1.2
/**
 * Production adapter binding `ContactJobContextReaderLike` (Story 55.6) to the
 * Knowledge Graph.
 *
 * Reads the resolved contact's denormalized employer from `contact_list_cache`
 * (`current_company` / `current_company_id`, populated by the works_at
 * triggers) and derives `employer_domains` — the company→domain anchor — from
 * the current employer Company entity's `properties.domain`, falling back to a
 * bare domain extracted from `properties.website` when `domain` is absent
 * (`website` is populated far more often, so the fallback materially raises
 * recall). Both are normalized through `normalizeDomain` (strips protocol/
 * `www.`/path). When neither is present `employer_domains` is empty and the
 * heuristic emits no hint — there is no company domain to contradict.
 *
 * Read-only: this adapter never writes, and never touches `works_at`.
 */

import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { normalizeDomain } from '../../../../utils/normalizationUtils';
import { logger } from '../../../../utils/logger';
import type {
  ContactJobContextReaderLike,
  JobChangeContactContext,
} from '../JobChangeHintService.types';

interface CacheRow {
  current_company: string | null;
  current_company_id: string | null;
}

export class KgJobChangeContextReader implements ContactJobContextReaderLike {
  constructor(private readonly db: IDatabaseAccess) {}

  async getContactJobContext(
    contactId: string
  ): Promise<JobChangeContactContext | null> {
    const cache = (await this.db.get(
      `SELECT current_company, current_company_id
         FROM contact_list_cache
        WHERE id = ?`,
      [contactId]
    )) as CacheRow | undefined;

    if (!cache) return null;

    return {
      current_company: cache.current_company ?? null,
      current_company_id: cache.current_company_id ?? null,
      employer_domains: await this.employerDomains(cache.current_company_id),
    };
  }

  /**
   * The current employer Company entity's known domain(s): `properties.domain`
   * first, then a bare domain derived from `properties.website`. Deduped,
   * normalized, non-empty entries only. Empty when the company has neither.
   */
  private async employerDomains(companyId: string | null): Promise<string[]> {
    if (!companyId) return [];
    try {
      const row = (await this.db.get(
        `SELECT properties FROM entities WHERE id = ? AND is_current = 1`,
        [companyId]
      )) as { properties: string | null } | undefined;
      if (!row?.properties) return [];
      const props = JSON.parse(row.properties) as {
        domain?: unknown;
        website?: unknown;
      };
      const domains = new Set<string>();
      for (const raw of [props.domain, props.website]) {
        if (typeof raw !== 'string' || !raw.trim()) continue;
        const normalized = normalizeDomain(raw);
        if (normalized) domains.add(normalized);
      }
      return [...domains];
    } catch (error) {
      // A malformed properties blob must not abort a hint pass — degrade to
      // "employer domain unknown" (the heuristic simply emits no hint).
      logger.debug('job-change: employer-domain read failed', {
        workflow: 'job_change_domain_v1',
        error: (error as Error).message,
      });
      return [];
    }
  }
}
