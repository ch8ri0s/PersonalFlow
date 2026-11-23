// SPDX-License-Identifier: EUPL-1.2
/**
 * The agent company key (Story 72.5, D7) — the only key D2, D3 and D7
 * compare, so they always agree.
 *
 * `agentCompanyKey(name) = stripAccents(normalizeCompanyIdentity(name).toLowerCase())`:
 * the app's company-identity rule (trim, collapse whitespace; compared
 * case-insensitively by `findOrCreateCompany`), then Unicode-aware
 * lowercasing (SQLite `lower()` is ASCII-only, so this runs in JS), then the
 * accent folding of name matching. Legal suffixes are NOT stripped
 * ("Acme SA" ≠ "Acme"): that would widen false matches.
 */

import { stripAccents } from '../../../shared/matching/normalize/accents';
import { normalizeCompanyIdentity } from '../workflows/contactRelation/company/CompanyRelationManager';
import {
  createAgentReadScope,
  type AgentReadScope,
} from '../../../types/kg/agentReadScope';
import type { AgentContactCompanyText } from '../../../repositories/AgentScopeRepository';

/** The company-identity key of `name`; `''` for a blank name. */
export function agentCompanyKey(name: string): string {
  return stripAccents(normalizeCompanyIdentity(name).toLowerCase());
}

/** The reads that build a scope (the repository, or a test double). */
export interface AgentScopeReads {
  probeSensitivity(): void;
  getSensitiveCompanyNames(): string[];
  getContactCompanyTexts(): AgentContactCompanyText[];
}

function keyOf(value: unknown): string {
  return typeof value === 'string' ? agentCompanyKey(value) : '';
}

/**
 * Build the scope for one agent call. Probes `entity_sensitivity` first, so
 * a database without it throws (fail closed). The D7 contact scan runs only
 * when at least one hidden Company exists.
 */
export function buildAgentReadScope(reads: AgentScopeReads): AgentReadScope {
  reads.probeSensitivity();
  const hiddenKeys = new Set(
    reads
      .getSensitiveCompanyNames()
      .map((name) => agentCompanyKey(name))
      .filter(Boolean)
  );
  if (hiddenKeys.size === 0) return createAgentReadScope();

  const legacy = reads
    .getContactCompanyTexts()
    .filter(
      (row) =>
        hiddenKeys.has(keyOf(row.company)) ||
        hiddenKeys.has(keyOf(row.company_name))
    )
    .map((row) => row.id);
  return createAgentReadScope({
    legacy_hidden_company_contact_ids: legacy,
    hidden_company_keys: [...hiddenKeys],
  });
}

/** D3: true when `name` resolves to a hidden Company (same key). */
export function isHiddenCompanyName(
  scope: AgentReadScope,
  name: string
): boolean {
  const key = agentCompanyKey(name);
  return key !== '' && scope.hidden_company_keys.includes(key);
}
