import { describe, it, expect, vi } from 'vitest';
import { applyStoredProviderPreference } from '../../../../src/electron/initialization/applyStoredProviderPreference';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

function settingsReturning(result: unknown) {
  return { getSetting: vi.fn().mockResolvedValue(result) };
}

function manager() {
  return { setActiveProvider: vi.fn().mockResolvedValue(undefined) };
}

describe('applyStoredProviderPreference (DW-823)', () => {
  it.each(['ollama', 'auto', 'transformers'] as const)(
    'applies a stored %s preference',
    async (pref) => {
      const settings = settingsReturning({ success: true, data: pref });
      const ai = manager();

      await applyStoredProviderPreference(settings, ai);

      expect(settings.getSetting).toHaveBeenCalledWith(
        'ai_provider_preference'
      );
      expect(ai.setActiveProvider).toHaveBeenCalledWith(pref);
    }
  );

  it('leaves the default when no preference is stored', async () => {
    const ai = manager();

    await applyStoredProviderPreference(
      settingsReturning({ success: true, data: null }),
      ai
    );

    expect(ai.setActiveProvider).not.toHaveBeenCalled();
  });

  it('ignores an unknown stored value', async () => {
    const ai = manager();

    await applyStoredProviderPreference(
      settingsReturning({ success: true, data: 'openai' }),
      ai
    );

    expect(ai.setActiveProvider).not.toHaveBeenCalled();
  });

  it('ignores a failed settings read', async () => {
    const ai = manager();

    await applyStoredProviderPreference(
      settingsReturning({ success: false, error: 'boom', code: 'DB_ERROR' }),
      ai
    );

    expect(ai.setActiveProvider).not.toHaveBeenCalled();
  });

  it('survives a settings read that rejects', async () => {
    const ai = manager();
    const settings = {
      getSetting: vi.fn().mockRejectedValue(new Error('closed')),
    };

    await expect(
      applyStoredProviderPreference(settings, ai)
    ).resolves.toBeUndefined();
    expect(ai.setActiveProvider).not.toHaveBeenCalled();
  });

  it('skips when the settings service is unavailable', async () => {
    const ai = manager();

    await applyStoredProviderPreference(null, ai);

    expect(ai.setActiveProvider).not.toHaveBeenCalled();
  });

  it('keeps startup going when the provider cannot be set', async () => {
    const ai = {
      setActiveProvider: vi.fn().mockRejectedValue(new Error('no ollama')),
    };

    await expect(
      applyStoredProviderPreference(
        settingsReturning({ success: true, data: 'ollama' }),
        ai
      )
    ).resolves.toBeUndefined();
    expect(ai.setActiveProvider).toHaveBeenCalledWith('ollama');
  });
});
