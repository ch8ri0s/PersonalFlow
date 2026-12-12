// SPDX-License-Identifier: EUPL-1.2
/**
 * Onboarding copy rules (Story 93.10, NFR-CF10, UX-DR66–UX-DR68).
 *
 * - Every `onboarding.*` string that interpolates `{{count}}` is plural-aware:
 *   it lives under a `_one`/`_other` pair, in en and fr alike.
 * - French plural rules hold through a real i18next instance on the real
 *   locale files: `_one` at 0 and 1, `_other` at 2.
 * - Voice rules on the three-step flow: "Skip", never "Skip for now"; the
 *   product is written "PersonalFLOW"; no exclamation marks (count and
 *   report, never cheer); one name per state.
 *
 * The voice lint covers the flow's namespaces only. `onboarding.gmail.*` and
 * `onboarding.linkedin.*` belong to the legacy pages of hidden sources
 * (AD-31): their routes redirect to step 1 and no screen shows them; they
 * still say "Skip for now" and cheer, and are left as they are with the
 * pages. `onboarding.tips.*` is the in-app contextual tips, not onboarding.
 */
import { describe, it, expect } from 'vitest';
import i18next, { type i18n as I18n } from 'i18next';
import en from '../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../src/renderer/src/i18n/locales/fr.json';

type Tree = { [key: string]: string | Tree };

const LOCALES = { en: en as unknown as Tree, fr: fr as unknown as Tree };

/** The namespaces the three-step flow renders (epic 93 context). */
const FLOW_NAMESPACES = [
  'steps',
  'contacts',
  'ai',
  'assistant',
  'localAi',
  'summary',
  'graph',
  'status',
] as const;

function flatten(tree: Tree, prefix: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const dotted = `${prefix}.${key}`;
    if (typeof value === 'string') out.set(dotted, value);
    else for (const [k, v] of flatten(value, dotted)) out.set(k, v);
  }
  return out;
}

const onboarding = (language: 'en' | 'fr') =>
  flatten(LOCALES[language].onboarding as Tree, 'onboarding');

const flow = (language: 'en' | 'fr') =>
  [...onboarding(language)].filter(([key]) =>
    FLOW_NAMESPACES.some((ns) => key.startsWith(`onboarding.${ns}.`))
  );

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

async function instance(language: 'en' | 'fr'): Promise<I18n> {
  const i18n = i18next.createInstance();
  await i18n.init({
    lng: language,
    fallbackLng: false,
    resources: { [language]: { translation: LOCALES[language] } },
    interpolation: { escapeValue: false },
  });
  return i18n;
}

describe('onboarding count strings are plural-aware', () => {
  it.each(['en', 'fr'] as const)(
    '%s: every {{count}} string sits under a plural suffix, with its _one/_other pair',
    (language) => {
      const strings = onboarding(language);
      const unpaired: string[] = [];
      for (const [key, value] of strings) {
        if (!/\{\{\s*count\b/.test(value)) continue;
        if (!PLURAL_SUFFIX.test(key)) {
          unpaired.push(`${key} (no plural suffix)`);
          continue;
        }
        const base = key.replace(PLURAL_SUFFIX, '');
        for (const form of ['_one', '_other']) {
          if (!strings.has(`${base}${form}`)) unpaired.push(`${base}${form}`);
        }
      }
      expect(unpaired).toEqual([]);
    }
  );

  it('en and fr hold the same plural keys', () => {
    const plural = (language: 'en' | 'fr') =>
      [...onboarding(language).keys()]
        .filter((k) => PLURAL_SUFFIX.test(k))
        .sort((a, b) => a.localeCompare(b));
    expect(plural('fr')).toEqual(plural('en'));
  });
});

describe('French plural rules', () => {
  it('0 and 1 take _one, 2 takes _other', async () => {
    const i18n = await instance('fr');
    const t = (key: string, count: number) => i18n.t(key, { count });
    expect(t('onboarding.steps.continueWithContacts', 0)).toBe(
      'Continuer avec 0 contact'
    );
    expect(t('onboarding.steps.continueWithContacts', 1)).toBe(
      'Continuer avec 1 contact'
    );
    expect(t('onboarding.steps.continueWithContacts', 2)).toBe(
      'Continuer avec 2 contacts'
    );
    expect(t('onboarding.contacts.importFile.added', 0)).toBe(
      'Terminé : 0 contact ajouté'
    );
    expect(t('onboarding.contacts.importFile.added', 2)).toBe(
      'Terminé : 2 contacts ajoutés'
    );
  });

  it('every fr count string resolves to its _one form at 0 and 1 and _other at 2', async () => {
    const i18n = await instance('fr');
    const strings = onboarding('fr');
    const bases = [...strings.keys()]
      .filter((k) => k.endsWith('_one'))
      .map((k) => k.replace(/_one$/, ''));
    for (const base of bases) {
      const params = { total: 9, name: 'X', percent: 1 };
      const one = (count: number) =>
        i18n.t(`${base}_one`, { ...params, count, lng: 'fr' });
      expect(i18n.t(base, { ...params, count: 0 }), `${base} @0`).toBe(one(0));
      expect(i18n.t(base, { ...params, count: 1 }), `${base} @1`).toBe(one(1));
      expect(i18n.t(base, { ...params, count: 2 }), `${base} @2`).toBe(
        i18n.t(`${base}_other`, { ...params, count: 2 })
      );
    }
  });

  it('en: 0 takes _other, 1 takes _one', async () => {
    const i18n = await instance('en');
    expect(i18n.t('onboarding.steps.continueWithContacts', { count: 0 })).toBe(
      'Continue with 0 contacts'
    );
    expect(i18n.t('onboarding.steps.continueWithContacts', { count: 1 })).toBe(
      'Continue with 1 contact'
    );
  });
});

describe('voice rules on the three-step flow', () => {
  it.each(['en', 'fr'] as const)(
    '%s: no "Skip for now", "PersonalFLOW" as written, no exclamation mark',
    (language) => {
      const breaks: string[] = [];
      for (const [key, value] of flow(language)) {
        if (/skip for now|passer pour l['’]instant/i.test(value)) {
          breaks.push(`${key}: "Skip for now" → "Skip"`);
        }
        // Lowercase `personalflow` is allowed only as the MCP config entry
        // the user pastes (a code identifier), in the strings about mcpServers.
        const brand = value.match(/personal\s?flow/gi) ?? [];
        const configEntry = value.includes('mcpServers');
        const wrong = brand.filter(
          (n) => n !== 'PersonalFLOW' && !(configEntry && n === 'personalflow')
        );
        if (wrong.length > 0) {
          breaks.push(`${key}: write "PersonalFLOW"`);
        }
        if (value.includes('!')) breaks.push(`${key}: exclamation mark`);
      }
      expect(breaks).toEqual([]);
    }
  );

  it('the skip control is "Skip" / "Passer"', () => {
    expect(onboarding('en').get('onboarding.steps.skip')).toBe('Skip');
    expect(onboarding('fr').get('onboarding.steps.skip')).toBe('Passer');
  });

  it('"needs your approval" has one name in each language', () => {
    const keys = [
      'onboarding.ai.needsApproval',
      'onboarding.assistant.copyable.status.needsApproval',
    ];
    for (const language of ['en', 'fr'] as const) {
      const strings = onboarding(language);
      const names = new Set(keys.map((key) => strings.get(key)));
      expect(names.size, language).toBe(1);
    }
  });
});
