// SPDX-License-Identifier: EUPL-1.2
/**
 * initializeLanguageFromSettings must not call `changeLanguage` for the
 * language already active: the call emits `languageChanged`, react-i18next
 * then gives every subscriber a new `t`, and effects keyed on `t` re-run
 * (useSettings' loadSettings swaps the settings page for a spinner, which
 * unmounted open dialogs in e2e).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { getAll } = vi.hoisted(() => ({ getAll: vi.fn() }));
vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  settingsClient: { getAll: (...args: unknown[]) => getAll(...args) },
}));
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import i18n from 'i18next';
import { initializeLanguageFromSettings } from '../../../../src/renderer/src/i18n';

beforeEach(async () => {
  vi.restoreAllMocks();
  getAll.mockReset();
  window.localStorage.clear();
  Object.defineProperty(window, 'kg', {
    value: {},
    writable: true,
    configurable: true,
  });
  await i18n.changeLanguage('en');
});

describe('initializeLanguageFromSettings', () => {
  it('does not re-apply the language that is already active', async () => {
    window.localStorage.setItem('personalflow-language', 'en');
    getAll.mockResolvedValue({ success: true, data: { 'app.language': 'en' } });
    const change = vi.spyOn(i18n, 'changeLanguage');

    await initializeLanguageFromSettings();

    expect(change).not.toHaveBeenCalled();
    expect(i18n.language).toBe('en');
  });

  it('switches once when the stored setting differs', async () => {
    getAll.mockResolvedValue({ success: true, data: { 'app.language': 'fr' } });
    const change = vi.spyOn(i18n, 'changeLanguage');

    await initializeLanguageFromSettings();

    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith('fr');
    expect(window.localStorage.getItem('personalflow-language')).toBe('fr');
  });

  it('applies a differing localStorage language before the settings read', async () => {
    window.localStorage.setItem('personalflow-language', 'fr');
    getAll.mockResolvedValue({ success: false });
    const change = vi.spyOn(i18n, 'changeLanguage');

    await initializeLanguageFromSettings();

    expect(change).toHaveBeenCalledWith('fr');
    expect(i18n.language).toBe('fr');
  });

  it('ignores an unsupported stored language', async () => {
    getAll.mockResolvedValue({ success: true, data: { 'app.language': 'xx' } });
    const change = vi.spyOn(i18n, 'changeLanguage');

    await initializeLanguageFromSettings();

    expect(change).not.toHaveBeenCalled();
  });
});
