// SPDX-License-Identifier: EUPL-1.2
/**
 * Whole-tree locale parity between en.json and fr.json.
 *
 * Generalizes the chat.*-scoped guardrail in chat-locale-parity.test.ts
 * to every top-level namespace. A key missing from one locale is exactly
 * the failure mode tests/e2e/i18n/translation-coverage.spec.ts used to
 * catch at the DOM level (i18next falls back to rendering the raw key
 * string when a translation is missing) — this is the static,
 * no-Electron-launch-required equivalent for that class of bug, run on
 * every `npm test` instead of only in the (now-removed) e2e suite.
 *
 * tests/e2e/i18n/locale-switching.spec.ts remains the end-to-end proof
 * that switching locale actually re-renders the live UI in French.
 *
 * Note: this only proves en/fr have the same key set — it does not
 * prove every t()/tXxx() call in source code references a key that
 * exists in en.json at all (a source-vs-key-usage scan). That broader
 * check exists as `node scripts/validate-i18n.cjs --scan-source` but is
 * not wired into CI and currently has pre-existing unrelated failures;
 * fixing it is out of scope here.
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

describe('i18n locale parity (whole tree)', () => {
  it('en and fr declare the same top-level namespaces', () => {
    const enNamespaces = Object.keys(en as Record<string, unknown>).sort();
    const frNamespaces = Object.keys(fr as Record<string, unknown>).sort();
    expect(frNamespaces).toEqual(enNamespaces);
  });

  it('en and fr expose the same leaf keys across every namespace', () => {
    const enKeys = collectLeafKeys(en);
    const frKeys = collectLeafKeys(fr);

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

  // The specific namespaces the removed translation-coverage.spec.ts
  // e2e test exercised (contacts/companies/settings/duplicates/
  // dashboard pages + the contact-creation modal, which renders
  // contacts.* and forms.* keys). Kept as separate assertions so a
  // failure names the exact page namespace affected, mirroring the
  // per-page e2e test names they replace.
  const exercisedNamespaces = [
    'contacts',
    'companies',
    'settings',
    'duplicates',
    'dashboard',
    'forms',
  ] as const;

  it.each(exercisedNamespaces)(
    'namespace "%s" has matching en/fr leaf keys',
    (namespace) => {
      const enNs = (en as Record<string, unknown>)[namespace];
      const frNs = (fr as Record<string, unknown>)[namespace];
      expect(enNs).toBeDefined();
      expect(frNs).toBeDefined();

      const enKeys = collectLeafKeys(enNs);
      const frKeys = collectLeafKeys(frNs);
      const missingInFr = [...enKeys].filter((k) => !frKeys.has(k));
      const missingInEn = [...frKeys].filter((k) => !enKeys.has(k));
      expect({ missingInFr, missingInEn }).toEqual({
        missingInFr: [],
        missingInEn: [],
      });
    }
  );

  it('plural keys that exist in one locale also exist in the other', () => {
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
    const enPlural = collectPluralBases(en);
    const frPlural = collectPluralBases(fr);
    const onlyInEn = [...enPlural]
      .filter((k) => !frPlural.has(k))
      .sort((a, b) => a.localeCompare(b));
    const onlyInFr = [...frPlural]
      .filter((k) => !enPlural.has(k))
      .sort((a, b) => a.localeCompare(b));
    expect({ onlyInEn, onlyInFr }).toEqual({ onlyInEn: [], onlyInFr: [] });
  });
});
