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
 * Story 77.4: every address a suggestion carries — the primary one
 * ({@link extractEmailFromPayload}) and, for a contact proposal from
 * `add-contact`, each address in `payload.emails` — de-duplicated without
 * regard to case. Dismissing blocklists all of them.
 */
export function extractEmailsFromPayload(
  payload: Record<string, unknown>,
  suggestionType: SuggestionType
): string[] {
  const primary = extractEmailFromPayload(payload, suggestionType);
  const extra =
    suggestionType === 'contact' && Array.isArray(payload.emails)
      ? payload.emails.filter(
          (e): e is string => typeof e === 'string' && e.trim() !== ''
        )
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const email of [...(primary ? [primary] : []), ...extra]) {
    const key = email.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(email.trim());
  }
  return out;
}
