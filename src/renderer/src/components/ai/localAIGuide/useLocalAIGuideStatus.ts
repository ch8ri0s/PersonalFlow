// SPDX-License-Identifier: EUPL-1.2
/**
 * The local AI guide's status (Story 91.9): the one AD-29 status, a live
 * recheck, "Check again", "Use this model" and what to announce.
 *
 * - Recheck every 3 s, only while the document is visible and the window
 *   has focus, through `ai:getLocalAIStatus {recheck: true}` (the main
 *   process stays the only prober). A tick is skipped while a read is in
 *   flight. The interval restarts on `visibilitychange` and window
 *   `focus` / `blur`. While checking, the last known status stays.
 * - Announcements go through the caller's `announce(text)`: an automatic
 *   check or a status event announces only a change of state, model or
 *   found model, as the one `localAiStatus` sentence. The first known
 *   status is not announced.
 * - "Check again" always answers, compared with the status at press time:
 *   a change gives the new sentence, none (or a failed read) gives
 *   "No change." plus the current sentence.
 * - "Use this model" calls `ai:adoptFoundLocalModel`; the main process
 *   writes only if a fresh read still finds that model.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { aiClient } from '../../../ipc/clients';
import type { LocalAIStatus } from '../../../ipc/events/aiEvents';
import { useLocalAIStatus } from '../../../hooks/ai/useLocalAIStatus';
import { logger } from '../../../utils/logger';
import { localAIStatusSentence } from '../LocalAIStatusNotice';
import { STATEMENT_STATES, localAIStatusKey } from './localAIGuideRows';

/** The live recheck period while the guide is visible and focused. */
export const LOCAL_AI_GUIDE_RECHECK_MS = 3000;

export interface UseLocalAIGuideStatusReturn {
  status: LocalAIStatus | null;
  checkAgain: () => Promise<void>;
  adoptFoundModel: () => Promise<void>;
  isAdopting: boolean;
}

const canRecheckNow = (): boolean =>
  document.visibilityState === 'visible' && document.hasFocus();

/** Runs `tick` every 3 s while visible and focused; `enabled` false stops it. */
function useGatedInterval(enabled: boolean, tick: () => void): void {
  const tickRef = useRef(tick);
  tickRef.current = tick;

  useEffect(() => {
    if (!enabled) return;
    let id: ReturnType<typeof setInterval> | null = null;
    const sync = () => {
      const should = canRecheckNow();
      if (should && id === null) {
        id = setInterval(() => {
          if (canRecheckNow()) tickRef.current();
        }, LOCAL_AI_GUIDE_RECHECK_MS);
      } else if (!should && id !== null) {
        clearInterval(id);
        id = null;
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    window.addEventListener('blur', sync);
    return () => {
      if (id !== null) clearInterval(id);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('focus', sync);
      window.removeEventListener('blur', sync);
    };
  }, [enabled]);
}

export function useLocalAIGuideStatus(
  announce: (text: string) => void
): UseLocalAIGuideStatusReturn {
  const { t } = useTranslation();
  const { status, recheck, applyStatus } = useLocalAIStatus();
  const [isAdopting, setIsAdopting] = useState(false);
  const statusRef = useRef(status);
  statusRef.current = status;
  /** The status last announced or taken as known (null before the first). */
  const knownKeyRef = useRef<string | null>(null);
  /** "Check again" reads in flight: the automatic path stays quiet meanwhile. */
  const manualChecksRef = useRef(0);
  /** Every read in flight (ticks and "Check again"): a tick skips while > 0. */
  const readsInFlightRef = useRef(0);
  const adoptingRef = useRef(false);

  const sentenceOf = useCallback(
    (next: LocalAIStatus) => {
      const sentence = localAIStatusSentence(next);
      return t(sentence.key, sentence.values);
    },
    [t]
  );

  // Automatic path: status events, interval reads, the adopt result.
  useEffect(() => {
    if (!status || manualChecksRef.current > 0) return;
    const key = localAIStatusKey(status);
    if (knownKeyRef.current === null) {
      knownKeyRef.current = key;
      return;
    }
    if (key === knownKeyRef.current) return;
    knownKeyRef.current = key;
    announce(sentenceOf(status));
  }, [status, announce, sentenceOf]);

  useGatedInterval(!status || !STATEMENT_STATES.has(status.state), () => {
    if (readsInFlightRef.current > 0) return;
    readsInFlightRef.current += 1;
    void recheck().finally(() => {
      readsInFlightRef.current -= 1;
    });
  });

  const checkAgain = useCallback(async () => {
    const beforeKey = localAIStatusKey(statusRef.current);
    manualChecksRef.current += 1;
    readsInFlightRef.current += 1;
    let next: LocalAIStatus | null;
    try {
      next = (await recheck()) ?? statusRef.current;
    } finally {
      manualChecksRef.current -= 1;
      readsInFlightRef.current -= 1;
    }
    if (!next) {
      announce(t('onboarding.localAi.noChange'));
      return;
    }
    const nextKey = localAIStatusKey(next);
    knownKeyRef.current = nextKey;
    announce(
      nextKey === beforeKey
        ? t('onboarding.localAi.noChangeWith', { sentence: sentenceOf(next) })
        : sentenceOf(next)
    );
  }, [announce, recheck, sentenceOf, t]);

  const adoptFoundModel = useCallback(async () => {
    const foundModel = statusRef.current?.foundModel;
    if (adoptingRef.current || !foundModel) return;
    adoptingRef.current = true;
    setIsAdopting(true);
    try {
      const result = await aiClient.adoptFoundLocalModel({ model: foundModel });
      if (result.success && result.data) applyStatus(result.data);
      else {
        logger.debug('[LocalAIGuide] adopt failed', { error: result.error });
      }
    } catch (error: unknown) {
      logger.debug('[LocalAIGuide] adopt threw', {
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      adoptingRef.current = false;
      setIsAdopting(false);
    }
  }, [applyStatus]);

  return { status, checkAgain, adoptFoundModel, isAdopting };
}
