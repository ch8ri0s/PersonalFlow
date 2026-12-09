// SPDX-License-Identifier: EUPL-1.2
/**
 * useHiddenSources — the renderer's view of AD-31's hidden-sources list
 * (Story 89.2, FR-L7/FR-L9).
 *
 * One module store for the whole renderer, so no screen keeps a list of its
 * own. It is seeded from the shared build-time constant, so nothing hidden
 * flashes before the answer arrives, then replaced once per session by the
 * typed channel `kg:settings:getHiddenSources` (the contract the renderer
 * depends on). A failed read or a malformed answer keeps the seed: the hook
 * fails closed.
 *
 * Callers never call a hook conditionally on the answer: a surface that
 * serves only a hidden source is rendered (or mounted) only when visible.
 */
import { useMemo, useSyncExternalStore } from 'react';
import { HIDDEN_SOURCES } from '../../../../shared/hiddenSources';
import { settingsClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';

const SEED: readonly string[] = Object.freeze([...HIDDEN_SOURCES]);

const store: { list: readonly string[]; readStarted: boolean } = {
  list: SEED,
  readStarted: false,
};
const listeners = new Set<() => void>();

const normalize = (name: string): string => String(name).trim().toLowerCase();

function setList(next: readonly string[]): void {
  const normalized = next.map(normalize);
  // The same answer keeps the same snapshot, so consumers keyed on the hook
  // (status loaders, effects) do not re-run when the read confirms the seed.
  if (
    normalized.length === store.list.length &&
    normalized.every((name, index) => name === store.list[index])
  ) {
    return;
  }
  store.list = Object.freeze(normalized);
  listeners.forEach((listener) => listener());
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** One read per session; any failure leaves the seed in place. */
async function readHiddenSourcesOnce(): Promise<void> {
  if (store.readStarted) return;
  store.readStarted = true;
  try {
    const result = await settingsClient.getHiddenSources();
    if (result?.success && isStringArray(result.data)) {
      setList(result.data);
      return;
    }
    logger.debug('Hidden sources read returned no list; keeping the seed', {
      error: result?.error,
    });
  } catch (error) {
    logger.debug('Hidden sources read failed; keeping the seed', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  void readHiddenSourcesOnce();
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = (): readonly string[] => store.list;

export interface HiddenSourcesApi {
  /** The current list (plugin names, lower case). */
  hiddenSources: readonly string[];
  /** True when `source` (a plugin name) is hidden. */
  isHidden: (source: string) => boolean;
  /** True when every one of `sources` is hidden. */
  areAllHidden: (sources: readonly string[]) => boolean;
}

export function useHiddenSources(): HiddenSourcesApi {
  const list = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return useMemo(() => {
    const isHidden = (source: string): boolean =>
      list.includes(normalize(source));
    return {
      hiddenSources: list,
      isHidden,
      areAllHidden: (sources) => sources.every(isHidden),
    };
  }, [list]);
}

/**
 * Tests only: set the list and skip the IPC read (`[]` = list inactive,
 * today's behaviour on every surface).
 */
export function setHiddenSourcesForTests(list: readonly string[]): void {
  store.readStarted = true;
  setList(list);
}

/** Tests only: back to the seed, with the IPC read not yet started. */
export function resetHiddenSourcesForTests(): void {
  store.readStarted = false;
  setList(SEED);
}
