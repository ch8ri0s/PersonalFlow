// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure-function helpers for the suggestion approval workflow.
 *
 * Phase 2.9 split — these were private methods on the monolithic
 * `SuggestionApprovalService`. Extracting them as free functions
 * removes any `this`-binding ceremony and lets multiple sub-services
 * (`SuggestionWorkflowService`, `SuggestionQueryService`) share them
 * without cross-class injection.
 */

import type { SuggestionType } from '../../../../repositories/AISuggestionRepository';

/**
 * Extract company info from suggestion payload. Returns `null` when
 * the payload has no `company` sub-object or the sub-object lacks a
 * name. Accepts both snake_case and camelCase keys (the payload
 * originates from multiple AI extraction sources).
 */
export function extractCompanyInfo(payload: Record<string, unknown>): {
  company_name?: string;
  domain?: string;
  confidence: number;
  matched_company_id?: string;
} | null {
  const company = payload.company as Record<string, unknown> | undefined;
  if (!company) return null;

  const company_name =
    (company.company_name as string) ||
    (company.companyName as string) ||
    (company.name as string);

  if (!company_name) return null;

  return {
    company_name,
    domain: (company.domain as string) || undefined,
    confidence: (company.confidence as number) ?? 0.5,
    matched_company_id:
      (company.matched_company_id as string) ||
      (company.matchedCompanyId as string) ||
      undefined,
  };
}

/**
 * Extract email address from suggestion payload. Returns the address
 * field for email suggestions, or the first populated email/primary
 * email field for contact suggestions. Other suggestion types yield
 * `null`.
 */
export function extractEmailFromPayload(
  payload: Record<string, unknown>,
  suggestionType: SuggestionType
): string | null {
  if (suggestionType === 'email') {
    return (payload.address as string) || null;
  }
  if (suggestionType === 'contact') {
    return (
      (payload.email as string) ||
      (payload.primary_email as string) ||
      (payload.primaryEmail as string) ||
      null
    );
  }
  return null;
}

/**
 * Map suggestion type to entity type. Falls back to `'Contact'` for
 * unknown values, preserving legacy behaviour.
 */
export function mapSuggestionTypeToEntityType(
  suggestionType: SuggestionType
): string {
  const typeMap: Record<SuggestionType, string> = {
    contact: 'Contact',
    company: 'Company',
    relationship: 'Relation',
    email: 'Email',
    phone: 'Phone',
    // Story 55.6 — value is never consumed: a `job_change` hint is intercepted
    // in executeApproval before mapSuggestionTypeToEntityType and creates no
    // entity. Present only to satisfy the exhaustive Record.
    job_change: 'Contact',
  };

  return typeMap[suggestionType] || 'Contact';
}
