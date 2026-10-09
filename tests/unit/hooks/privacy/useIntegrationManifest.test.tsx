// SPDX-License-Identifier: EUPL-1.2
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useIntegrationManifest } from '../../../../src/renderer/src/hooks/privacy/useIntegrationManifest';

const { getIntegrationManifest } = vi.hoisted(() => ({
  getIntegrationManifest: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  privacyClient: { getIntegrationManifest },
}));

const manifest = (integrationType: string) => ({
  integrationType,
  displayNameKey: `manifest.${integrationType}.displayName`,
  summaryKey: `manifest.${integrationType}.summary`,
  syncDirection: 'read_only',
  syncDirectionKey: 'manifest.syncDirection.readOnly',
  accessedData: [
    {
      labelKey: `manifest.${integrationType}.accessed`,
      descriptionKey: `manifest.${integrationType}.accessedDesc`,
    },
  ],
  notAccessedData: [
    {
      labelKey: `manifest.${integrationType}.notAccessed`,
      descriptionKey: `manifest.${integrationType}.notAccessedDesc`,
    },
  ],
  dataFlowDescriptionKey: `manifest.${integrationType}.dataFlow`,
  learnMoreContentKey: `manifest.${integrationType}.learnMore`,
});

describe('useIntegrationManifest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('consumes the typed IPC client camelCase payload directly', async () => {
    getIntegrationManifest.mockResolvedValue({
      success: true,
      data: manifest('gmail'),
    });

    const { result } = renderHook(() => useIntegrationManifest('gmail'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.manifest).toEqual(manifest('gmail'));
    expect(result.current.error).toBeNull();
  });

  it('rejects a manifest for a different integration', async () => {
    getIntegrationManifest.mockResolvedValue({
      success: true,
      data: manifest('gmail'),
    });

    const { result } = renderHook(() => useIntegrationManifest('macContacts'));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.manifest).toBeNull();
    expect(result.current.error).toBeTruthy();
  });

  // `[].every(...)` is true, so an empty list used to pass the guard and let
  // Allow enable on a disclosure that listed nothing.
  it.each(['accessedData', 'notAccessedData'] as const)(
    'treats an empty %s list as malformed',
    async (list) => {
      getIntegrationManifest.mockResolvedValue({
        success: true,
        data: { ...manifest('gmail'), [list]: [] },
      });

      const { result } = renderHook(() => useIntegrationManifest('gmail'));

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.manifest).toBeNull();
      expect(result.current.error).toBeTruthy();
    }
  );

  it('ignores an older response after the integration changes', async () => {
    let resolveGmail!: (value: unknown) => void;
    getIntegrationManifest
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveGmail = resolve;
        })
      )
      .mockResolvedValueOnce({
        success: true,
        data: manifest('macContacts'),
      });
    const { result, rerender } = renderHook(
      ({ integrationType }) => useIntegrationManifest(integrationType),
      { initialProps: { integrationType: 'gmail' } }
    );

    rerender({ integrationType: 'macContacts' });
    await waitFor(() =>
      expect(result.current.manifest?.integrationType).toBe('macContacts')
    );
    await act(async () => {
      resolveGmail({ success: true, data: manifest('gmail') });
    });

    expect(result.current.manifest?.integrationType).toBe('macContacts');
  });
});
