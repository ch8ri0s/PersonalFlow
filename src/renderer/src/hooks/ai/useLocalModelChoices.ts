// SPDX-License-Identifier: EUPL-1.2
/**
 * useLocalModelChoices — the Settings → Local AI model picker's data
 * (Story 91.10, `ai:getLocalModelChoices` / `ai:setLocalModel`).
 *
 * - Choices are read on mount, again when the status's state, model or
 *   Ollama version changes (the caller passes `useLocalAIStatus`'s status),
 *   and on `reload()` (Back from the guide). The main process is the only
 *   Ollama prober: this hook never polls.
 * - Reads are latest-wins; the previous choices stay rendered while a read
 *   is in flight, so a focused radio never unmounts.
 * - `select()` saves at once: the pick shows while it is pending, the
 *   returned status is applied, then choices are read again. A failed call
 *   reverts the selection to the model in use.
 * - D2: a current `ai.model` that is not among the choices is still listed
 *   (kind `current`), so the group always shows the truth.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { aiClient } from '../../ipc/clients';
import type { LocalAIStatus } from '../../ipc/events/aiEvents';
import type {
  LocalModelChoice,
  LocalModelChoices,
} from '../../ipc/operations/intelligenceOperations';
import { logger } from '../../utils/logger';

/** A picker entry: a main-process choice, or the unlisted model in use (D2). */
export interface LocalModelOption {
  model: string;
  kind: LocalModelChoice['kind'] | 'current';
}

export interface UseLocalModelChoicesOptions {
  status: LocalAIStatus | null;
  /** Takes the status `ai:setLocalModel` returned. */
  applyStatus: (status: LocalAIStatus) => void;
}

export interface UseLocalModelChoicesReturn {
  /** Picker entries; empty until the first read answers. */
  options: LocalModelOption[];
  /** The checked model: the pending pick, else the model in use. */
  selected: string | null;
  /** True while a pick is being saved. */
  pending: boolean;
  select: (model: string) => Promise<void>;
  reload: () => Promise<void>;
}

/** The choices plus the unlisted model in use (D2). */
export function toLocalModelOptions(
  data: LocalModelChoices
): LocalModelOption[] {
  const options: LocalModelOption[] = data.choices.map((c) => ({
    model: c.model,
    kind: c.kind,
  }));
  if (data.current && !options.some((o) => o.model === data.current)) {
    options.push({ model: data.current, kind: 'current' });
  }
  return options;
}

const statusKey = (status: LocalAIStatus | null): string | null =>
  status
    ? `${status.state}|${status.model}|${status.ollamaVersion ?? ''}`
    : null;

export function useLocalModelChoices({
  status,
  applyStatus,
}: UseLocalModelChoicesOptions): UseLocalModelChoicesReturn {
  const [data, setData] = useState<LocalModelChoices | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const requestRef = useRef(0);
  const mountedRef = useRef(true);

  const reload = useCallback(async () => {
    const request = ++requestRef.current;
    try {
      const result = await aiClient.getLocalModelChoices();
      if (!mountedRef.current || request !== requestRef.current) return;
      if (result.success && result.data) {
        setData(result.data);
      } else {
        logger.debug('[useLocalModelChoices] choices read failed', {
          error: result.error,
        });
      }
    } catch (error: unknown) {
      logger.debug('[useLocalModelChoices] choices read threw', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void reload();
    return () => {
      mountedRef.current = false;
    };
  }, [reload]);

  // Re-read on a status change; the first status after mount is not one.
  const key = statusKey(status);
  const lastKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (key === null) return;
    const previous = lastKeyRef.current;
    lastKeyRef.current = key;
    if (previous !== null && previous !== key) void reload();
  }, [key, reload]);

  const current = data?.current ?? null;
  const select = useCallback(
    async (model: string) => {
      if (pending || model === current) return;
      setPending(true);
      setPick(model);
      try {
        const result = await aiClient.setLocalModel({ model });
        if (!mountedRef.current) return;
        if (result.success && result.data) {
          const saved = result.data;
          // The re-read below covers this change: no second reload from the
          // status effect, and the saved model stays checked even if the
          // re-read fails.
          lastKeyRef.current = statusKey(saved);
          setData((d) => d && { ...d, current: saved.model });
          applyStatus(saved);
        } else {
          logger.debug('[useLocalModelChoices] save failed', {
            error: result.error,
          });
        }
      } catch (error: unknown) {
        logger.debug('[useLocalModelChoices] save threw', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
      if (!mountedRef.current) return;
      await reload();
      if (!mountedRef.current) return;
      // The re-read `current` decides; on failure that is the old model.
      setPick(null);
      setPending(false);
    },
    [pending, current, applyStatus, reload]
  );

  return {
    options: data ? toLocalModelOptions(data) : [],
    selected: pick ?? current,
    pending,
    select,
    reload,
  };
}
