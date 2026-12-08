// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 89.1 — switch the AD-31 hidden-sources list per test.
 *
 * Usage (the factory must be imported dynamically: vi.mock is hoisted):
 *
 *   vi.mock('<rel>/src/shared/hiddenSources', async (importOriginal) =>
 *     (await import('<rel>/tests/helpers/hiddenSourcesMock')).mockHiddenSources(
 *       importOriginal
 *     )
 *   );
 *   import { setHiddenSources } from '<rel>/tests/helpers/hiddenSourcesMock';
 *   setHiddenSources([]);           // list inactive: today's behaviour
 *   setHiddenSources(HIDDEN_LIST);  // list active (the default)
 *
 * The mocked predicates read the switchable list, so code under test sees
 * whichever list the test chose. The real list stays the default
 * (`hiddenSources.test.ts` pins DEFAULT_HIDDEN_SOURCES to HIDDEN_SOURCES).
 */
export const DEFAULT_HIDDEN_SOURCES: readonly string[] = [
  'gmail',
  'linkedin',
  'calendar',
  'outlook',
];

const state = { list: [...DEFAULT_HIDDEN_SOURCES] };

export function setHiddenSources(list: readonly string[]): void {
  state.list = [...list];
}

export function resetHiddenSources(): void {
  state.list = [...DEFAULT_HIDDEN_SOURCES];
}

export async function mockHiddenSources(
  importOriginal: () => Promise<unknown>
): Promise<Record<string, unknown>> {
  const actual = (await importOriginal()) as Record<string, unknown>;
  const isHiddenSource = (name: string): boolean =>
    state.list.includes(String(name).trim().toLowerCase());
  const areAllHidden = (sources: readonly string[]): boolean =>
    sources.every(isHiddenSource);
  return {
    ...actual,
    get HIDDEN_SOURCES(): readonly string[] {
      return Object.freeze([...state.list]);
    },
    isHiddenSource,
    areAllHidden,
  };
}
