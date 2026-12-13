// SPDX-License-Identifier: EUPL-1.2
/**
 * `react-i18next` module replacement backed by a real i18next instance loaded
 * from `en.json`, so a missing key renders as the raw key instead of being
 * echoed back by an identity-mocked translator. Use from a `vi.mock` factory:
 *
 *   vi.mock('react-i18next', async () =>
 *     (await import('<relative>/helpers/realI18nMock')).realEnI18nModule()
 *   );
 */
export async function realEnI18nModule() {
  return realI18nModule('en');
}

/** Same, in another shipped locale (French UI checks). */
export async function realI18nModule(lng: 'en' | 'fr') {
  const i18next = (await import('i18next')).default;
  const resources =
    lng === 'fr'
      ? (await import('../../src/renderer/src/i18n/locales/fr.json')).default
      : (await import('../../src/renderer/src/i18n/locales/en.json')).default;
  const i18n = i18next.createInstance();
  await i18n.init({
    lng,
    resources: { [lng]: { translation: resources } },
    interpolation: { escapeValue: false },
  });
  const t = i18n.t.bind(i18n);
  return {
    useTranslation: () => ({ t, i18n }),
    initReactI18next: { type: '3rdParty', init: () => {} },
  };
}
