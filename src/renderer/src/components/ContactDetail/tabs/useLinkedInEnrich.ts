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

export type EnrichState = 'idle' | 'loading' | 'success' | 'error';

export interface UseLinkedInEnrich {
  state: EnrichState;
  profile: EnrichedLinkedInProfile | null;
  /** AI provider that served the extraction (e.g. 'ollama'). */
  provider: string | null;
  /** Machine-readable error code on failure (for i18n message mapping). */
  errorCode: string | null;
  enrich: () => Promise<void>;
  reset: () => void;
}

export function useLinkedInEnrich(contactId: string): UseLinkedInEnrich {
  const [state, setState] = useState<EnrichState>('idle');
  const [profile, setProfile] = useState<EnrichedLinkedInProfile | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const enrich = useCallback(async () => {
    setState('loading');
    setErrorCode(null);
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

  const reset = useCallback(() => {
    setState('idle');
    setProfile(null);
    setProvider(null);
    setErrorCode(null);
  }, []);

  return { state, profile, provider, errorCode, enrich, reset };
}
