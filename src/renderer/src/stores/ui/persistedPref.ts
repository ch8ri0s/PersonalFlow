// SPDX-License-Identifier: EUPL-1.2
/**
 * Persisted UI preferences — the one renderer-local `localStorage` path for
 * shell and new per-device UI preferences (AD-106).
 *
 * - `name` is the camelCase part; the helper adds the `personalflow:` prefix.
 * - Reads are synchronous (slice initialisation) and validated by the owning
 *   slice's Zod schema; a missing or invalid value yields the fallback.
 * - Values are stored as raw strings, never JSON: enums as their literal
 *   (`rail`, `pinned`), booleans as `true` / `false`.
 * - Storage errors — including `localStorage` access itself throwing — are
 *   swallowed: a preference is never worth breaking the app for.
 */

import type { z } from 'zod';

export const PREF_KEY_PREFIX = 'personalflow:';

const prefKey = (name: string): string => `${PREF_KEY_PREFIX}${name}`;

/**
 * Read `localStorage["personalflow:" + name]`, validated with `schema`.
 *
 * @param fallback Returned when the value is missing, invalid, or storage is
 *   unavailable. When it is a function it is called (lazily) to compute it.
 */
export function readPref<T>(
  name: string,
  schema: z.ZodType<T>,
  fallback: T | (() => T)
): T {
  const resolveFallback = (): T =>
    typeof fallback === 'function' ? (fallback as () => T)() : fallback;

  let raw: string | null;
  try {
    raw = localStorage.getItem(prefKey(name));
  } catch {
    return resolveFallback();
  }
  if (raw === null) return resolveFallback();

  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : resolveFallback();
}

/**
 * Write `value` as a raw string to `localStorage["personalflow:" + name]`.
 *
 * @returns `true` when the value was stored, `false` when storage failed
 *   (the error is swallowed).
 */
export function writePref(name: string, value: string | boolean): boolean {
  try {
    localStorage.setItem(prefKey(name), String(value));
    return true;
  } catch {
    return false;
  }
}

/** Remove `localStorage["personalflow:" + name]`; storage errors are swallowed. */
export function removePref(name: string): void {
  try {
    localStorage.removeItem(prefKey(name));
  } catch {
    // localStorage may be unavailable
  }
}
