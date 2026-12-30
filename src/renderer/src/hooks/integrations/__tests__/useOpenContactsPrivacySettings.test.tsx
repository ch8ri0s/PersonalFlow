// @vitest-environment happy-dom
/**
 * DW-1326: the shared "Open System Settings" action behind the onboarding
 * Apple Contacts row and the Settings › Apple Contacts panel.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import en from '../../../i18n/locales/en.json';

const openPrivacySettings = vi.hoisted(() => vi.fn());
const openExternal = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());

vi.mock('../../../ipc/clients', () => ({
  appleSyncClient: { openPrivacySettings },
  systemClient: { openExternal },
}));
vi.mock('../../app/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: toastError, info: vi.fn() }),
}));

import { useOpenContactsPrivacySettings } from '../useOpenContactsPrivacySettings';

const pane = en.settings.integrations.macContacts.privacyPane;

async function press(): Promise<boolean> {
  const { result } = renderHook(() => useOpenContactsPrivacySettings());
  let opened!: boolean;
  await act(async () => {
    opened = await result.current();
  });
  return opened;
}

describe('useOpenContactsPrivacySettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('asks main for the pane with no URL and stays quiet when it opens', async () => {
    openPrivacySettings.mockResolvedValue({ success: true });
    expect(await press()).toBe(true);
    expect(openPrivacySettings).toHaveBeenCalledTimes(1);
    expect(openPrivacySettings).toHaveBeenCalledWith();
    expect(openExternal).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it('OPEN_FAILED: tells the user where to go by hand', async () => {
    openPrivacySettings.mockResolvedValue({
      success: false,
      error: 'Could not open System Settings',
      code: 'OPEN_FAILED',
    });
    expect(await press()).toBe(false);
    expect(toastError).toHaveBeenCalledWith(pane.failedTitle, {
      description: pane.failedDescription,
    });
  });

  it('UNSUPPORTED_PLATFORM: says Contacts access is a Mac setting', async () => {
    openPrivacySettings.mockResolvedValue({
      success: false,
      code: 'UNSUPPORTED_PLATFORM',
    });
    expect(await press()).toBe(false);
    expect(toastError).toHaveBeenCalledWith(pane.failedTitle, {
      description: pane.unsupportedDescription,
    });
  });

  it('a rejected invoke (channel not registered) still surfaces the failure', async () => {
    openPrivacySettings.mockRejectedValue(
      new Error("No handler registered for 'macContacts:openPrivacySettings'")
    );
    expect(await press()).toBe(false);
    expect(toastError).toHaveBeenCalledWith(pane.failedTitle, {
      description: pane.failedDescription,
    });
  });
});
