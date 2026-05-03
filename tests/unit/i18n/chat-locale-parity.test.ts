// SPDX-License-Identifier: EUPL-1.2
/**
 * Locale parity for the chat.* namespace.
 *
 * Guardrail against silent drift between en.json and fr.json. Every
 * translation key under chat.* must exist in both locales so French
 * users never see raw key strings in the UI. i18next plural variants
 * (`_one`, `_other`, `_zero`, …) are normalised to their base key so
 * "foo_one" in English and "foo_one" / "foo_few" in French still
 * count as the same conceptual key.
 *
 * Fires on any PR that touches chat.* keys without keeping the two
 * locales in sync.
 */
import { describe, it, expect } from 'vitest';
import en from '../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../src/renderer/src/i18n/locales/fr.json';

const PLURAL_SUFFIXES = ['_zero', '_one', '_two', '_few', '_many', '_other'];

function stripPluralSuffix(key: string): string {
  for (const suffix of PLURAL_SUFFIXES) {
    if (key.endsWith(suffix)) return key.slice(0, -suffix.length);
  }
  return key;
}

/**
 * Collect every leaf key under a nested object, flattened as dot paths
 * and with plural suffixes stripped. Returns a Set so callers can do
 * cheap membership diffs.
 */
function collectLeafKeys(root: unknown, prefix = ''): Set<string> {
  const out = new Set<string>();
  if (root === null || typeof root !== 'object') return out;
  for (const [rawKey, value] of Object.entries(
    root as Record<string, unknown>
  )) {
    const key = stripPluralSuffix(rawKey);
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      for (const child of collectLeafKeys(value, path)) out.add(child);
    } else {
      out.add(path);
    }
  }
  return out;
}

describe('i18n locale parity (chat.*)', () => {
  const enChat = (en as Record<string, unknown>).chat;
  const frChat = (fr as Record<string, unknown>).chat;

  it('both locales declare a chat namespace', () => {
    expect(enChat).toBeDefined();
    expect(frChat).toBeDefined();
  });

  it('en and fr expose the same chat.* leaf keys', () => {
    const enKeys = collectLeafKeys(enChat);
    const frKeys = collectLeafKeys(frChat);

    const missingInFr = [...enKeys]
      .filter((k) => !frKeys.has(k))
      .sort((a, b) => a.localeCompare(b));
    const missingInEn = [...frKeys]
      .filter((k) => !enKeys.has(k))
      .sort((a, b) => a.localeCompare(b));

    expect({ missingInFr, missingInEn }).toEqual({
      missingInFr: [],
      missingInEn: [],
    });
  });

  it('plural keys that exist in one locale also exist in the other', () => {
    // Only cares about keys that actually *have* a plural variant —
    // not all keys need one. We flag a drift only when one locale has
    // `foo_other` and the other has no plural variant at all for foo.
    function collectPluralBases(root: unknown, prefix = ''): Set<string> {
      const out = new Set<string>();
      if (root === null || typeof root !== 'object') return out;
      for (const [rawKey, value] of Object.entries(
        root as Record<string, unknown>
      )) {
        const hasSuffix = PLURAL_SUFFIXES.some((s) => rawKey.endsWith(s));
        const base = stripPluralSuffix(rawKey);
        const path = prefix ? `${prefix}.${base}` : base;
        if (hasSuffix) {
          out.add(path);
        } else if (
          value !== null &&
          typeof value === 'object' &&
          !Array.isArray(value)
        ) {
          for (const child of collectPluralBases(value, path)) out.add(child);
        }
      }
      return out;
    }
    const enPlural = collectPluralBases(enChat);
    const frPlural = collectPluralBases(frChat);
    const onlyInEn = [...enPlural]
      .filter((k) => !frPlural.has(k))
      .sort((a, b) => a.localeCompare(b));
    const onlyInFr = [...frPlural]
      .filter((k) => !enPlural.has(k))
      .sort((a, b) => a.localeCompare(b));
    expect({ onlyInEn, onlyInFr }).toEqual({ onlyInEn: [], onlyInFr: [] });
  });
});
