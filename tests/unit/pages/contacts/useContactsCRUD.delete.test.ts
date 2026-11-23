// SPDX-License-Identifier: EUPL-1.2
/**
 * A failed contact delete is a mutation error: it is reported with a toast
 * and rejects, and never lands in the table's load-error state.
 *
 * @vitest-environment happy-dom
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('../../../../src/renderer/src/hooks/domain/useUnifiedData', () => ({
  useUnifiedMutation: () => ({ mutate: mocks.mutate }),
}));
vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mocks.toast,
}));
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({ tContacts: (key: string) => key }),
}));

import { useContactsCRUD } from '../../../../src/renderer/src/pages/contacts/useContactsCRUD';

const props = () => ({
  refetch: vi.fn(),
  clearCache: vi.fn(),
  trackFeatureUsage: vi.fn(),
  setShowAddModal: vi.fn(),
  setShowEditModal: vi.fn(),
  setEditingContact: vi.fn(),
});

describe('useContactsCRUD — delete failure', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('toasts, rejects, and leaves the load error empty', async () => {
    mocks.mutate.mockRejectedValue(new Error('constraint failed'));
    const { result } = renderHook(() => useContactsCRUD(props()));

    let rejected = false;
    await act(async () => {
      await result.current.handleDeleteContact('c1').catch(() => {
        rejected = true;
      });
    });

    expect(rejected).toBe(true);
    expect(mocks.toast.error).toHaveBeenCalledWith('deleteFailed');
    expect(result.current.localError).toBeNull();
  });
});
