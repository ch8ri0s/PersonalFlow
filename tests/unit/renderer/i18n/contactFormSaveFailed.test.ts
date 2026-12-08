import { describe, it, expect } from 'vitest';
import en from '../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../src/renderer/src/i18n/locales/fr.json';

describe('contacts.form.saveFailed', () => {
  it('exists, non-empty and distinct, in en and fr', () => {
    const e = (en as any).contacts.form.saveFailed;
    const f = (fr as any).contacts.form.saveFailed;
    expect(e).toBe('Failed to save contact');
    expect(f).toBeTypeOf('string');
    expect(f.length).toBeGreaterThan(0);
    expect(f).not.toBe(e);
  });

  it.each(['en', 'fr'] as const)(
    'every contacts.workflow.* key used by the workflow hook exists in %s',
    (lang) => {
      const catalog = (lang === 'en' ? en : fr) as any;
      for (const key of [
        'failedToCreate',
        'failedToCreateAfterConfirmation',
        'failedToCreateMerged',
        'failedToCreateWithCompany',
        'failedToUpdate',
      ]) {
        expect(catalog.contacts.workflow[key]).toBeTypeOf('string');
      }
    }
  );
});
