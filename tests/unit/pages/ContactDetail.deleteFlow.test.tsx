// @vitest-environment happy-dom
/**
 * ContactDetail.handleDeleteConfirm — real useContactDelete over a mocked
 * entityDirectClient. ContactDetail.test.tsx mocks the whole hook, so the
 * undo toast, navigation and restore-failure wiring were never asserted.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({
  entityDirectClient: {
    delete: vi.fn(),
    restore: vi.fn(),
    getCascadeImpact: vi.fn(),
  },
  navigate: vi.fn(),
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    loading: vi.fn(),
    promise: vi.fn(),
    successWithUndo: vi.fn(),
    dismiss: vi.fn(),
    dismissAll: vi.fn(),
  },
  model: {
    current: null as null | { handleDeleteConfirm: () => Promise<void> },
  },
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  entityDirectClient: h.entityDirectClient,
  contactClient: { getDetail: vi.fn() },
  intelligenceDirectClient: { gapAnalysis: vi.fn() },
}));

vi.mock('react-router-dom', async () => ({
  ...(await vi.importActual<object>('react-router-dom')),
  useNavigate: () => h.navigate,
  useParams: () => ({ id: 'c-1' }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

// Everything except useContactDelete is stubbed; useContactDelete stays real.
vi.mock('../../../src/renderer/src/hooks', async () => {
  const real = await vi.importActual<
    typeof import('../../../src/renderer/src/hooks/domain/useContactDelete')
  >('../../../src/renderer/src/hooks/domain/useContactDelete');
  return {
    useContactDelete: real.useContactDelete,
    useToast: () => h.toast,
    useEntityNavigation: () => ({
      navigateToPrevious: vi.fn(),
      navigateToNext: vi.fn(),
      hasPrevious: false,
      hasNext: false,
      currentPosition: 1,
      totalItems: 1,
    }),
    useEntityNotes: () => ({
      notes: [],
      isLoadingNotes: false,
      refreshNotes: vi.fn(),
      isNoteDialogOpen: false,
      editingNote: null,
      openNoteDialog: vi.fn(),
      openEditNoteDialog: vi.fn(),
      closeNoteDialog: vi.fn(),
      handleNoteAdded: vi.fn(),
      handleNoteDeleted: vi.fn(),
      handleNoteUpdated: vi.fn(),
    }),
    useContactInlineEdit: () => ({
      updateField: vi.fn(),
      undo: vi.fn(),
      canUndo: false,
      getLastChange: vi.fn(),
      clearUndoStack: vi.fn(),
    }),
    useContactUndoKeyboard: vi.fn(),
    useTrackNavigation: () => ({ trackVisit: vi.fn() }),
  };
});

vi.mock(
  '../../../src/renderer/src/hooks/domain/useContactDetailPageData',
  () => ({
    useContactDetailPageData: () => ({
      contact: { id: 'c-1', firstName: 'Ada', lastName: 'Lovelace' },
      setContact: vi.fn(),
      company: null,
      employment: null,
      employmentHistory: [],
      lastInteraction: null,
      isLoading: false,
      error: null,
      refetchContactDetails: vi.fn().mockResolvedValue(undefined),
    }),
  })
);

vi.mock(
  '../../../src/renderer/src/components/ContactDetail/useProfileGapHost',
  () => ({
    useProfileGapHost: () => ({
      editFocusField: undefined,
      clearEditFocusField: vi.fn(),
      isLinkCompanyDialogOpen: false,
      setIsLinkCompanyDialogOpen: vi.fn(),
      profileGapActions: {},
      handleDialogCloseAutoFocus: vi.fn(),
      handleCompanyLinked: vi.fn(),
      handleNoteDialogCloseAutoFocus: vi.fn(),
    }),
  })
);

// The loaded view is heavy and irrelevant here: capture the page's model.
vi.mock(
  '../../../src/renderer/src/components/ContactDetail/ContactDetailLoadedView',
  () => ({
    ContactDetailLoadedView: ({
      model,
    }: {
      model: { handleDeleteConfirm: () => Promise<void> };
    }) => {
      h.model.current = model;
      return (
        <button
          data-testid="confirm"
          onClick={() => void model.handleDeleteConfirm()}
        >
          confirm
        </button>
      );
    },
  })
);

import { ContactDetail } from '../../../src/renderer/src/pages/ContactDetail';

const renderPage = () =>
  render(
    <MemoryRouter>
      <ContactDetail />
    </MemoryRouter>
  );

const confirmDelete = async () => {
  await act(async () => {
    screen.getByTestId('confirm').click();
  });
};

type UndoFn = () => Promise<void>;
const undoCallback = (): UndoFn => {
  const call = h.toast.successWithUndo.mock.calls[0];
  return call[1] as UndoFn;
};

describe('ContactDetail handleDeleteConfirm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.entityDirectClient.delete.mockResolvedValue({
      success: true,
      data: {
        deletedAt: '2026-12-08T10:00:00Z',
        cascadeCounts: { relations: 2, observations: 1 },
      },
    });
    h.entityDirectClient.restore.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('deletes the contact by id, navigates to the list and offers undo', async () => {
    renderPage();
    await confirmDelete();

    expect(h.entityDirectClient.delete).toHaveBeenCalledWith({ id: 'c-1' });
    expect(h.navigate).toHaveBeenCalledWith('/contacts');
    expect(h.toast.successWithUndo).toHaveBeenCalledTimes(1);
    const [message, , options] = h.toast.successWithUndo.mock.calls[0];
    expect(message).toBe('contacts.contactDeleted');
    expect(options).toEqual({ duration: 10000, undoLabel: 'common.undo' });
    expect(h.toast.error).not.toHaveBeenCalled();
  });

  it('undo restores with the deletedAt stamp, toasts and navigates back', async () => {
    renderPage();
    await confirmDelete();
    h.navigate.mockClear();

    await act(async () => {
      await undoCallback()();
    });

    expect(h.entityDirectClient.restore).toHaveBeenCalledWith({
      id: 'c-1',
      deletedAt: '2026-12-08T10:00:00Z',
    });
    expect(h.toast.success).toHaveBeenCalledWith('contacts.contactRestored');
    expect(h.navigate).toHaveBeenCalledWith('/contacts/c-1');
    expect(h.toast.error).not.toHaveBeenCalled();
  });

  it('shows the restore-failed message when the backend refuses restore', async () => {
    h.entityDirectClient.restore.mockResolvedValue({ success: false });
    renderPage();
    await confirmDelete();
    h.navigate.mockClear();

    await act(async () => {
      await undoCallback()();
    });

    expect(h.toast.error).toHaveBeenCalledWith('contacts.errors.restoreFailed');
    expect(h.toast.success).not.toHaveBeenCalled();
    expect(h.navigate).not.toHaveBeenCalled();
  });

  it('shows the undo-expired message when undo is used after the window', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();
    await confirmDelete();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_001);
    });
    await act(async () => {
      await undoCallback()();
    });

    expect(h.entityDirectClient.restore).not.toHaveBeenCalled();
    expect(h.toast.error).toHaveBeenCalledWith('contacts.errors.undoExpired');
  });

  it('shows the unknown-error message when restore throws', async () => {
    h.entityDirectClient.restore.mockRejectedValue(new Error('boom'));
    renderPage();
    await confirmDelete();

    await act(async () => {
      await undoCallback()();
    });

    expect(h.toast.error).toHaveBeenCalledWith('contacts.errors.unknown');
  });

  it('on a failed delete: error toast, no navigation, no undo offer', async () => {
    h.entityDirectClient.delete.mockResolvedValue({
      success: false,
      error: 'nope',
    });
    renderPage();
    await confirmDelete();

    await waitFor(() =>
      expect(h.toast.error).toHaveBeenCalledWith('contacts.errors.deleteFailed')
    );
    expect(h.navigate).not.toHaveBeenCalled();
    expect(h.toast.successWithUndo).not.toHaveBeenCalled();
  });

  it('on a thrown delete: unknown-error toast and no navigation', async () => {
    h.entityDirectClient.delete.mockRejectedValue(new Error('ipc down'));
    renderPage();
    await confirmDelete();

    await waitFor(() =>
      expect(h.toast.error).toHaveBeenCalledWith('contacts.errors.unknown')
    );
    expect(h.navigate).not.toHaveBeenCalled();
    expect(h.toast.successWithUndo).not.toHaveBeenCalled();
  });
});
