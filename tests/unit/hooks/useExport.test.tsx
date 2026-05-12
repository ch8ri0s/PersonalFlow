/**
 * Tests for useExport hook (Story 6-7 / Story 10.2 regression).
 *
 * Locks in the CSV export IPC contract: the renderer hook MUST send camelCase
 * keys (`contactIds`, `selectedFields`) so the IPC client's deep camel→snake
 * transform produces the snake_case payload the backend Zod schema requires
 * (`contact_ids`, `selected_fields`). Sending `fields` (no camelCase letters)
 * left it un-transformed and the backend rejected the request with
 * "selected_fields: Invalid input: expected array, received undefined".
 */
import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const toCsvMock = vi.fn();
const toVCardMock = vi.fn();
const getFieldsMock = vi.fn();

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  exportClient: {
    toCsv: (...args: unknown[]) => toCsvMock(...args),
    toVCard: (...args: unknown[]) => toVCardMock(...args),
    getFields: (...args: unknown[]) => getFieldsMock(...args),
  },
  exportEvents: { on: vi.fn(), off: vi.fn() },
}));

vi.mock('../../../src/renderer/src/ipc/hooks/useIPCEvent', () => ({
  useIPCEvent: vi.fn(),
}));

import { useExport } from '../../../src/renderer/src/hooks/export/useExport';
import { deepTransformKeysToSnake } from '../../../src/renderer/src/ipc/transforms';

describe('useExport — CSV IPC contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getFieldsMock.mockResolvedValue({
      success: true,
      data: [
        { key: 'first_name', label: 'First Name', category: 'basic' },
        { key: 'last_name', label: 'Last Name', category: 'basic' },
      ],
    });
    toCsvMock.mockResolvedValue({
      success: true,
      data: { path: '/tmp/x.csv', count: 1 },
    });
    toVCardMock.mockResolvedValue({
      success: true,
      data: { path: '/tmp/x.vcf', count: 1 },
    });
  });

  it('sends camelCase `selectedFields` (not `fields`) when exporting CSV', async () => {
    const { result } = renderHook(() => useExport());

    // Wait for the on-mount field fetch to populate selectedFields.
    await waitFor(() =>
      expect(result.current.availableFields.length).toBeGreaterThan(0)
    );

    act(() => result.current.setFormat('csv'));
    act(() => result.current.setSelectedFields(['first_name', 'last_name']));

    await act(async () => {
      await result.current.exportContacts(['c1', 'c2']);
    });

    expect(toCsvMock).toHaveBeenCalledTimes(1);
    const payload = toCsvMock.mock.calls[0][0];

    // The payload MUST use camelCase keys so the IPC client transforms them.
    expect(payload).toHaveProperty('contactIds', ['c1', 'c2']);
    expect(payload).toHaveProperty('selectedFields', [
      'first_name',
      'last_name',
    ]);

    // Regression guard: legacy un-transformable key must not be present.
    expect(payload).not.toHaveProperty('fields');
  });

  it('after deep camel→snake transform, payload satisfies the backend schema', async () => {
    const { result } = renderHook(() => useExport());
    await waitFor(() =>
      expect(result.current.availableFields.length).toBeGreaterThan(0)
    );

    act(() => result.current.setFormat('csv'));
    act(() => result.current.setSelectedFields(['first_name']));

    await act(async () => {
      await result.current.exportContacts(['c1']);
    });

    const wirePayload = deepTransformKeysToSnake(toCsvMock.mock.calls[0][0]);
    expect(wirePayload).toEqual({
      contact_ids: ['c1'],
      selected_fields: ['first_name'],
    });
  });
});
