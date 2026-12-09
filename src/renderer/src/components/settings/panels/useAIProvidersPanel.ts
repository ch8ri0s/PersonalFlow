// SPDX-License-Identifier: EUPL-1.2
/**
 * useAIProvidersPanel — Ollama status for AIProvidersPanel.
 *
 * Story 91.3 (AD-29): generation runs only on Ollama, so the hook keeps only
 * the Ollama reachability read. It no longer reads or writes `ai.mode`,
 * cloud keys, consent or usage, and never triggers a bundled-model download.
 */

import { useCallback, useEffect, useState } from 'react';
import { aiClient } from '../../../ipc/clients';

export function useAIProvidersPanel() {
  const [ollamaRunning, setOllamaRunning] = useState(false);
  const [ollamaChecking, setOllamaChecking] = useState(false);

  const loadOllamaStatus = useCallback(async () => {
    setOllamaChecking(true);
    try {
      const result = (await aiClient.getOllamaStatus()) as any;
      setOllamaRunning(!!result?.data?.running);
    } catch {
      setOllamaRunning(false);
    } finally {
      setOllamaChecking(false);
    }
  }, []);

  useEffect(() => {
    loadOllamaStatus();
  }, [loadOllamaStatus]);

  return { ollamaRunning, ollamaChecking, loadOllamaStatus };
}

export type UseAIProvidersPanelReturn = ReturnType<typeof useAIProvidersPanel>;
