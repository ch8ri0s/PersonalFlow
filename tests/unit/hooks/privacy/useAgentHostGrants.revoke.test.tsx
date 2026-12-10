// SPDX-License-Identifier: EUPL-1.2
/**
 * useAgentHostGrants.revoke (Story 92.8): `kg:settings:revokeAssistant`,
 * saved only when the grant is revoked; a refusal or a rejected channel is
 * not saved and keeps no result.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useAgentHostGrants } from '../../../../src/renderer/src/hooks/privacy/useAgentHostGrants';

const mockInvoke = window.kg.invoke as ReturnType<typeof vi.fn>;
let revokeAnswer: () => unknown;

beforeEach(() => {
  vi.clearAllMocks();
  mockInvoke.mockImplementation(async (channel: string) => {
    if (channel === 'kg:privacy:listAgentHostGrants') {
      return { success: true, data: [] };
    }
    if (channel === 'kg:settings:revokeAssistant') return revokeAnswer();
    return { success: true, data: null };
  });
});

async function mounted() {
  const hook = renderHook(() => useAgentHostGrants('k'));
  await waitFor(() => expect(hook.result.current.status).toBe('ready'));
  return hook;
}

describe('useAgentHostGrants.revoke', () => {
  it('a revoked grant is saved, with main’s answer; the list reloads', async () => {
    const data = {
      consent: { status: 'revoked', outcome: 'revoked' },
      removal: null,
    };
    revokeAnswer = () => ({ success: true, data });
    const { result } = await mounted();
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.revoke('codex-cli', {
        retryRemoval: true,
      });
    });
    expect(outcome).toEqual({ saved: true, result: data });
    expect(mockInvoke).toHaveBeenCalledWith('kg:settings:revokeAssistant', {
      host_id: 'codex-cli',
      retry_removal: true,
    });
    await waitFor(() =>
      expect(
        mockInvoke.mock.calls.filter(
          ([c]) => c === 'kg:privacy:listAgentHostGrants'
        )
      ).toHaveLength(2)
    );
  });

  it.each([
    [
      'a failed consent',
      () => ({
        success: true,
        data: { consent: { status: 'failed' }, removal: null },
      }),
      true,
    ],
    ['a refused channel', () => ({ success: false, code: 'X' }), false],
    [
      'a rejected channel',
      () => {
        throw new Error('down');
      },
      false,
    ],
  ])('%s is not saved', async (_label, answer, keepsResult) => {
    revokeAnswer = answer;
    const { result } = await mounted();
    let outcome: { saved: boolean; result: unknown } | undefined;
    await act(async () => {
      outcome = await result.current.revoke('codex-cli');
    });
    expect(outcome?.saved).toBe(false);
    expect(outcome?.result !== null).toBe(keepsResult);
  });

  it('an id outside the closed set never reaches the channel', async () => {
    const { result } = await mounted();
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.revoke('vscode');
    });
    expect(outcome).toEqual({ saved: false, result: null });
    expect(mockInvoke).not.toHaveBeenCalledWith(
      'kg:settings:revokeAssistant',
      expect.anything()
    );
  });
});
