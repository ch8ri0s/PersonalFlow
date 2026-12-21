// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * `<html lang>` follows the i18n language, app-wide and live (Story 93.1).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import i18next from 'i18next';
import { bindHtmlLang } from '../htmlLang';

const createInstance = async (lng: string) => {
  const instance = i18next.createInstance();
  await instance.init({
    lng,
    fallbackLng: 'en',
    resources: { en: { translation: {} }, fr: { translation: {} } },
  });
  return instance;
};

describe('bindHtmlLang', () => {
  beforeEach(() => {
    document.documentElement.lang = 'en';
  });

  it('sets <html lang> from the current language on bind', async () => {
    const instance = await createInstance('fr');
    bindHtmlLang(instance);
    expect(document.documentElement.lang).toBe('fr');
  });

  it('uses the base language code (fr-CH → fr)', async () => {
    const instance = await createInstance('fr-CH');
    bindHtmlLang(instance);
    expect(document.documentElement.lang).toBe('fr');
  });

  it('follows every language change, live', async () => {
    const instance = await createInstance('en');
    bindHtmlLang(instance);
    expect(document.documentElement.lang).toBe('en');

    await instance.changeLanguage('fr');
    expect(document.documentElement.lang).toBe('fr');

    await instance.changeLanguage('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('names the language the UI renders, not an unsupported one', async () => {
    const instance = i18next.createInstance();
    await instance.init({
      lng: 'en',
      fallbackLng: 'en',
      supportedLngs: ['en', 'fr'],
      resources: { en: { translation: {} }, fr: { translation: {} } },
    });
    bindHtmlLang(instance);

    await instance.changeLanguage('de');
    expect(document.documentElement.lang).toBe('en');
  });

  it('stops following once unbound', async () => {
    const instance = await createInstance('en');
    const unbind = bindHtmlLang(instance);
    unbind();

    await instance.changeLanguage('fr');
    expect(document.documentElement.lang).toBe('en');
  });
});
