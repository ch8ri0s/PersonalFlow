// SPDX-License-Identifier: EUPL-1.2
/**
 * Deleting a saved path — from the list and from its detail page — asks for
 * confirmation first; the delete only runs once the dialog is confirmed.
 *
 * @vitest-environment happy-dom
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  deletePath: vi.fn(),
  getPath: vi.fn(),
  deletePathIpc: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('../../../src/renderer/src/hooks/domain/useSavedPaths', () => ({
  useSavedPaths: () => ({
    savedPaths: [
      {
        id: 'p1',
        name: 'Intro path',
        startEntityName: 'Ada',
        endEntityName: 'Grace',
        isValid: true,
      },
    ],
    isLoading: false,
    error: null,
    deletePath: mocks.deletePath,
    refresh: vi.fn(),
  }),
}));

vi.mock('../../../src/renderer/src/components/Bookmarks', () => ({
  SavedPathsList: ({
    onDeletePath,
  }: {
    onDeletePath: (id: string) => void;
  }) => (
    <button type="button" onClick={() => onDeletePath('p1')}>
      delete-p1
    </button>
  ),
  BrokenPathIndicator: () => null,
}));

vi.mock('../../../src/renderer/src/components/shared/ConnectionPath', () => ({
  ConnectionPath: () => null,
}));

vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mocks.toast,
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  bookmarkDirectClient: {
    getPath: mocks.getPath,
    deletePath: mocks.deletePathIpc,
  },
  entityDirectClient: {
    getBatch: vi.fn().mockResolvedValue({ success: true, data: [] }),
  },
  relationDirectClient: { query: vi.fn() },
}));

import Bookmarks from '../../../src/renderer/src/pages/Bookmarks';
import BookmarkDetail from '../../../src/renderer/src/pages/BookmarkDetail';
import { useUIStore } from '../../../src/renderer/src/stores/uiStore';

const pendingConfirmation = () => {
  const options = useUIStore.getState().confirmationOptions;
  if (!options) throw new Error('no confirmation dialog was opened');
  return options;
};

describe('saved path deletion', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useUIStore.getState().closeConfirmation();
  });

  it('list: confirms before deleting, naming both ends of the path', async () => {
    mocks.deletePath.mockResolvedValue(true);
    render(
      <MemoryRouter>
        <Bookmarks />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText('delete-p1'));

    expect(mocks.deletePath).not.toHaveBeenCalled();
    const confirmation = pendingConfirmation();
    expect(confirmation.variant).toBe('danger');
    expect(confirmation.message).toContain('Ada');
    expect(confirmation.message).toContain('Grace');

    await confirmation.onConfirm();
    expect(mocks.deletePath).toHaveBeenCalledWith('p1');
  });

  it('detail page: confirms, deletes, then returns to the list', async () => {
    mocks.getPath.mockResolvedValue({
      success: true,
      data: {
        id: 'p1',
        name: 'Intro path',
        path: [],
        startEntity: { id: 'a', type: 'Contact', name: 'Ada' },
        endEntity: { id: 'g', type: 'Contact', name: 'Grace' },
        savedAt: '2026-01-01T00:00:00Z',
        isValid: true,
      },
    });
    mocks.deletePathIpc.mockResolvedValue({ success: true });
    render(
      <MemoryRouter initialEntries={['/bookmarks/p1']}>
        <Routes>
          <Route path="/bookmarks/:id" element={<BookmarkDetail />} />
          <Route path="/bookmarks" element={<div>bookmarks-list</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole('button', { name: /^Delete$/ }));

    expect(mocks.deletePathIpc).not.toHaveBeenCalled();
    await pendingConfirmation().onConfirm();

    expect(mocks.deletePathIpc).toHaveBeenCalledWith({ pathId: 'p1' });
    await waitFor(() =>
      expect(screen.getByText('bookmarks-list')).toBeInTheDocument()
    );
  });
});
