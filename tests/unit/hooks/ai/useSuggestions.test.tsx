// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for useSuggestions.
 *
 * Focus: the human-in-the-loop state transitions that the Suggestions Inbox
 * relies on — optimistic list mutation, error surfacing, and the external
 * change notifications that force contact/company list refreshes.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  suggestionClient: {
    list: vi.fn(),
    counts: vi.fn(),
    approve: vi.fn(),
    dismiss: vi.fn(),
    defer: vi.fn(),
    bulkApprove: vi.fn(),
    bulkDismiss: vi.fn(),
  },
}));

// Stable spies: the hook keeps the toast service in a ref.
const { toastSpy } = vi.hoisted(() => ({
  toastSpy: {
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));
vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => toastSpy,
}));

vi.mock('../../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: {
    notifyExternalChange: vi.fn(),
    subscribe: vi.fn(() => () => {}),
  },
}));

import { suggestionClient } from '../../../../src/renderer/src/ipc/clients';
import { dataService } from '../../../../src/renderer/src/services/UnifiedDataService';
import { useSuggestions } from '../../../../src/renderer/src/hooks/ai/useSuggestions';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const client = suggestionClient as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const notify = dataService.notifyExternalChange as any;

const makeSuggestion = (id: string) => ({
  id,
  suggestionType: 'contact',
  payload: {},
  confidence: 0.9,
  status: 'pending',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
});

/** Mount the hook after seeding the initial list + counts responses. */
async function mountWithList(ids: string[]) {
  client.list.mockResolvedValue({
    success: true,
    data: ids.map(makeSuggestion),
  });
  client.counts.mockResolvedValue({
    success: true,
    data: {
      pending: ids.length,
      approved: 0,
      dismissed: 0,
      deferred: 0,
      total: ids.length,
    },
  });
  const hook = renderHook(() => useSuggestions());
  await waitFor(() =>
    expect(hook.result.current.suggestions).toHaveLength(ids.length)
  );
  return hook;
}

describe('useSuggestions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches suggestions and counts on mount', async () => {
    const hook = await mountWithList(['a', 'b']);
    expect(client.list).toHaveBeenCalledTimes(1);
    expect(client.counts).toHaveBeenCalledTimes(1);
    expect(hook.result.current.suggestions.map((s) => s.id)).toEqual([
      'a',
      'b',
    ]);
    expect(hook.result.current.counts?.total).toBe(2);
    expect(hook.result.current.isLoading).toBe(false);
  });

  it('surfaces an error string when the list call fails', async () => {
    client.list.mockResolvedValue({ success: false, error: 'boom' });
    client.counts.mockResolvedValue({ success: true, data: null });
    const hook = renderHook(() => useSuggestions());
    await waitFor(() => expect(hook.result.current.error).toBe('boom'));
    expect(hook.result.current.isLoading).toBe(false);
    expect(hook.result.current.suggestions).toEqual([]);
  });

  it('surfaces a thrown error message', async () => {
    client.list.mockRejectedValue(new Error('network down'));
    client.counts.mockResolvedValue({ success: true, data: null });
    const hook = renderHook(() => useSuggestions());
    await waitFor(() => expect(hook.result.current.error).toBe('network down'));
  });

  it('approveSuggestion removes the item and notifies contact + company changes', async () => {
    const hook = await mountWithList(['a', 'b']);
    client.approve.mockResolvedValue({
      success: true,
      data: { suggestion: makeSuggestion('a'), entity: { id: 'entity-1' } },
    });

    let returned: unknown;
    await act(async () => {
      returned = await hook.result.current.approveSuggestion('a');
    });

    expect(returned).toBeTruthy();
    expect(hook.result.current.suggestions.map((s) => s.id)).toEqual(['b']);
    const entityTypes = notify.mock.calls.map(
      (c: unknown[]) => (c[0] as { entityType: string }).entityType
    );
    expect(entityTypes).toContain('contact');
    expect(entityTypes).toContain('company');
    // notification carries the created entity id, not the suggestion id
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ operation: 'created', entityId: 'entity-1' })
    );
  });

  it('approveSuggestion: a new_relation already recorded shows "Already recorded" from result.data, not the generic toast (Story 95.7)', async () => {
    const hook = await mountWithList(['a', 'b']);
    client.approve.mockResolvedValue({
      success: true,
      data: {
        suggestion: { ...makeSuggestion('a'), suggestionType: 'new_relation' },
        // camelCase, as the typed client delivers it.
        duplicate: {
          fromEntityId: 'ben',
          fromName: 'Ben Ortiz',
          toEntityId: 'ana',
          toName: 'Ana Ruiz',
          relationType: 'manages',
          isEnded: false,
        },
      },
    });

    await act(async () => {
      await hook.result.current.approveSuggestion('a');
    });

    expect(toastSpy.info).toHaveBeenCalledWith('Nothing added', {
      description: 'Already recorded: Ben Ortiz manages Ana Ruiz.',
    });
    expect(toastSpy.success).not.toHaveBeenCalled();
  });

  it('approveSuggestion returns null and does not mutate the list on failure', async () => {
    const hook = await mountWithList(['a', 'b']);
    client.approve.mockResolvedValue({ success: false, error: 'nope' });

    let returned: unknown = 'sentinel';
    await act(async () => {
      returned = await hook.result.current.approveSuggestion('a');
    });

    expect(returned).toBeNull();
    expect(hook.result.current.suggestions.map((s) => s.id)).toEqual([
      'a',
      'b',
    ]);
    expect(notify).not.toHaveBeenCalled();
  });

  it('dismissSuggestion removes the item from the list', async () => {
    const hook = await mountWithList(['a', 'b']);
    client.dismiss.mockResolvedValue({
      success: true,
      data: makeSuggestion('a'),
    });

    await act(async () => {
      await hook.result.current.dismissSuggestion('a');
    });

    expect(hook.result.current.suggestions.map((s) => s.id)).toEqual(['b']);
  });

  it('deferSuggestion keeps the item but flips its status to deferred', async () => {
    const hook = await mountWithList(['a', 'b']);
    client.defer.mockResolvedValue({
      success: true,
      data: { ...makeSuggestion('a'), status: 'deferred' },
    });

    await act(async () => {
      await hook.result.current.deferSuggestion('a');
    });

    const a = hook.result.current.suggestions.find((s) => s.id === 'a');
    expect(a?.status).toBe('deferred');
    expect(hook.result.current.suggestions).toHaveLength(2);
  });

  it('bulkApprove short-circuits on an empty id list without calling the client', async () => {
    const hook = await mountWithList(['a']);
    let returned: unknown = 'sentinel';
    await act(async () => {
      returned = await hook.result.current.bulkApprove([]);
    });
    expect(returned).toBeNull();
    expect(client.bulkApprove).not.toHaveBeenCalled();
  });

  it('bulkApprove removes approved ids and reports partial failures', async () => {
    const hook = await mountWithList(['a', 'b', 'c']);
    client.bulkApprove.mockResolvedValue({
      success: true,
      data: { processed: 2, succeeded: 1, failed: 1, errors: [] },
    });

    let returned: unknown;
    await act(async () => {
      returned = await hook.result.current.bulkApprove(['a', 'b']);
    });

    expect(returned).toEqual(
      expect.objectContaining({ succeeded: 1, failed: 1 })
    );
    expect(hook.result.current.suggestions.map((s) => s.id)).toEqual(['c']);
    expect(notify).toHaveBeenCalled();
  });
});
