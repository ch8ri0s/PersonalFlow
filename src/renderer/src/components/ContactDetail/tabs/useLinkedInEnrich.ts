// SPDX-License-Identifier: EUPL-1.2
/**
 * P3c — drives the "Enrich with AI" action in the LinkedIn tab.
 *
 * Calls `kg:linkedin-tab:enrich` (read-only LLM extraction of the open
 * profile) and exposes a small state machine the panel renders:
 *   idle → loading → success (profile) | error (code).
 *
 * Read-only: this does NOT mutate the contact. Surfacing the rich profile
 * (experiences/about/skills) is the deliverable; persisting it is a later step.
 */
import { useCallback, useState } from 'react';
import { logger } from '../../../utils/logger';
import {
  enrichLinkedInProfile,
  type EnrichedLinkedInProfile,
} from '../../../ipc/operations/linkedinTabOperations';
import { intelligenceDirectClient } from '../../../ipc/clients';
import type { CareerBackfillResult } from '../../../ipc/operations/intelligenceOperations';

export type EnrichState = 'idle' | 'loading' | 'success' | 'error';
export type ApplyState = 'idle' | 'applying' | 'applied' | 'error';

/**
 * Story 56.3 code-review fix (AC3) — the LLM rich-profile extraction
 * (`LinkedInProfileLLMExtractor`) is schema-validated JSON extraction, not a
 * scored/probabilistic output: there is no real per-experience or
 * per-profile confidence anywhere in the `kg:linkedin-tab:enrich` response to
 * thread through. Sending no `confidence` let the IPC schema's `.default(1)`
 * silently claim full certainty for every backfilled relation, observation,
 * and conflict suggestion. Send an explicit "unverified LLM extraction"
 * value instead, so the schema default is only ever a last-resort fallback
 * (e.g. for other, non-enrichment callers) — not the everyday behavior.
 */
const LLM_EXTRACTION_CONFIDENCE = 0.75;

export interface UseLinkedInEnrich {
  state: EnrichState;
  profile: EnrichedLinkedInProfile | null;
  /** AI provider that served the extraction (e.g. 'ollama'). */
  provider: string | null;
  /** Machine-readable error code on failure (for i18n message mapping). */
  errorCode: string | null;
  enrich: () => Promise<void>;
  reset: () => void;
  /** Story 56.3 — persist the extracted experiences as dated works_at history. */
  applyState: ApplyState;
  applyResult: CareerBackfillResult | null;
  applyCareerHistory: () => Promise<void>;
}

export function useLinkedInEnrich(contactId: string): UseLinkedInEnrich {
  const [state, setState] = useState<EnrichState>('idle');
  const [profile, setProfile] = useState<EnrichedLinkedInProfile | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [applyState, setApplyState] = useState<ApplyState>('idle');
  const [applyResult, setApplyResult] = useState<CareerBackfillResult | null>(
    null
  );

  const enrich = useCallback(async () => {
    setState('loading');
    setErrorCode(null);
    // A fresh extraction belongs to a fresh apply cycle — clear stale apply
    // state so the button re-enables for the new profile (review P3).
    setApplyState('idle');
    setApplyResult(null);
    try {
      const result = await enrichLinkedInProfile({ contactId });
      if (result.success && result.data?.profile) {
        setProfile(result.data.profile);
        setProvider(result.data.provider ?? null);
        setState('success');
        return;
      }
      setErrorCode(result.error ?? 'LINKEDIN_TAB_ENRICH_FAILED');
      setState('error');
    } catch (e) {
      logger.warn('useLinkedInEnrich: enrich failed', {
        error: e instanceof Error ? e.message : String(e),
      });
      setErrorCode('LINKEDIN_TAB_ENRICH_FAILED');
      setState('error');
    }
  }, [contactId]);

  const applyCareerHistory = useCallback(async () => {
    if (!profile || profile.experiences.length === 0) return;
    setApplyState('applying');
    try {
      const result = await intelligenceDirectClient.backfillCareerHistory({
        contact_id: contactId,
        experiences: profile.experiences,
        source: 'linkedin_enrichment',
        confidence: LLM_EXTRACTION_CONFIDENCE,
      });
      if (result.success) {
        setApplyResult(result.data ?? null);
        setApplyState('applied');
        return;
      }
      setApplyState('error');
    } catch (e) {
      logger.warn('useLinkedInEnrich: applyCareerHistory failed', {
        error: e instanceof Error ? e.message : String(e),
      });
      setApplyState('error');
    }
  }, [contactId, profile]);

  const reset = useCallback(() => {
    setState('idle');
    setProfile(null);
    setProvider(null);
    setErrorCode(null);
    setApplyState('idle');
    setApplyResult(null);
  }, []);

  return {
    state,
    profile,
    provider,
    errorCode,
    enrich,
    reset,
    applyState,
    applyResult,
    applyCareerHistory,
  };
}
