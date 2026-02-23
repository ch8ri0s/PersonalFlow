// SPDX-License-Identifier: EUPL-1.2
/* Centralized feature flags for gating legacy compatibility paths. */

export const NO_LEGACY_ENCRYPTION =
  process.env.NO_LEGACY_ENCRYPTION === '1' ||
  process.env.NO_LEGACY_ENCRYPTION === 'true';
export const NO_LEGACY_TABLES =
  process.env.NO_LEGACY_TABLES === '1' ||
  process.env.NO_LEGACY_TABLES === 'true';
export const NO_LEGACY_COMPAT =
  process.env.NO_LEGACY_COMPAT === '1' ||
  process.env.NO_LEGACY_COMPAT === 'true';

// Helper to parse generic flags: NO_LEGACY_* -> boolean
export function readNoLegacyFlag(name: string): boolean {
  const val = process.env[name];
  return val === '1' || val === 'true';
}
