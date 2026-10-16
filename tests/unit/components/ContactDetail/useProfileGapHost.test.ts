// SPDX-License-Identifier: EUPL-1.2
/**
 * useProfileGapHost — Story 49.3 (AC4). Each panel action opens the matching
 * existing control through page-level state.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useProfileGapHost } from '../../../../src/renderer/src/components/ContactDetail/useProfileGapHost';
import type { GapSignalView } from '../../../../src/renderer/src/ipc/operations/intelligenceOperations';

type HostOptions = Parameters<typeof useProfileGapHost>[0];

function setup(overrides: Partial<HostOptions> = {}) {
  const options = {
    refreshKey: 2,
    onActionCompleted: vi.fn(),
    setActiveTab: vi.fn(),
    openNoteDialog: vi.fn(),
    openEditModal: vi.fn(),
    jobTitle: '',
    isLoadingNotes: false,
    refreshAfterLink: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  const hook = renderHook((props: HostOptions) => useProfileGapHost(props), {
    initialProps: options,
  });
  return { ...hook, options };
}

const closeEvent = () => new Event('focusOutside', { cancelable: true });

const gapView = (gapType: GapSignalView['gapType']): GapSignalView => ({
  entityId: 'c1',
  gapType,
  severity: 'high',
  description: '',
  recommendedAction: '',
  confidence: 1,
  daysSince: null,
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('useProfileGapHost', () => {
  it('opens the edit modal focused on the requested field, then clears it', () => {
    const { result, options } = setup();

    act(() => result.current.profileGapActions.onEditContactField('phone'));

    expect(options.openEditModal).toHaveBeenCalledTimes(1);
    expect(result.current.editFocusField).toBe('phone');

    act(() => result.current.clearEditFocusField());
    expect(result.current.editFocusField).toBeUndefined();
  });

  it('opens the shared LinkCompanyDialog', () => {
    const { result } = setup();

    act(() => result.current.profileGapActions.onLinkCompany());

    expect(result.current.isLinkCompanyDialogOpen).toBe(true);
    act(() => result.current.setIsLinkCompanyDialogOpen(false));
    expect(result.current.isLinkCompanyDialogOpen).toBe(false);
  });

  it('focuses the inline job title before opening LinkCompanyDialog for a role gap', () => {
    const field = document.createElement('div');
    field.tabIndex = 0;
    field.dataset.testid = 'contact-job-title-field';
    document.body.appendChild(field);
    const { result } = setup();

    act(() => result.current.profileGapActions.onAddRole());

    expect(document.activeElement).toBe(field);
    expect(result.current.isLinkCompanyDialogOpen).toBe(true);
  });

  it('switches to the Notes tab before opening the add-note dialog', () => {
    const { result, options } = setup();

    act(() => result.current.profileGapActions.onLogInteraction());

    expect(options.setActiveTab).toHaveBeenCalledWith('notes');
    expect(options.openNoteDialog).toHaveBeenCalledTimes(1);
    expect(options.setActiveTab.mock.invocationCallOrder[0]).toBeLessThan(
      options.openNoteDialog.mock.invocationCallOrder[0]
    );
  });

  it('passes the host refresh key and completion callback through', () => {
    const { result, options } = setup();

    expect(result.current.profileGapActions.refreshKey).toBe(2);
    result.current.profileGapActions.onActionCompleted();
    expect(options.onActionCompleted).toHaveBeenCalledTimes(1);
  });

  it("remembers one contact's last gap list for a panel remount", () => {
    const { result } = setup();
    const { gapMemory } = result.current.profileGapActions;

    gapMemory.write('c1', [gapView('missing_email')]);
    expect(gapMemory.read('c1')).toEqual([gapView('missing_email')]);

    gapMemory.write('c2', [gapView('orphan')]);
    expect(gapMemory.read('c1')).toBeNull();
  });

  describe('handleDialogCloseAutoFocus', () => {
    function openFrom(trigger: HTMLElement) {
      const hook = setup();
      const fallback = vi.fn();
      act(() => {
        hook.result.current.profileGapActions.registerFocusFallback(fallback);
        trigger.focus();
        hook.result.current.profileGapActions.onLinkCompany();
      });
      return { ...hook, fallback };
    }

    function makeButton() {
      const button = document.createElement('button');
      document.body.appendChild(button);
      return button;
    }

    it('sends focus to the panel fallback when the trigger unmounted', () => {
      const trigger = makeButton();
      const { result, fallback } = openFrom(trigger);
      trigger.remove(); // its gap resolved while the dialog was open

      const event = new Event('focusOutside', { cancelable: true });
      result.current.handleDialogCloseAutoFocus(event);

      expect(event.defaultPrevented).toBe(true);
      expect(fallback).toHaveBeenCalledTimes(1);
    });

    it('returns focus to the trigger itself when it is still there (Radix only knows DialogTrigger)', () => {
      const trigger = makeButton();
      const { result, fallback } = openFrom(trigger);
      trigger.blur();

      const event = new Event('focusOutside', { cancelable: true });
      result.current.handleDialogCloseAutoFocus(event);

      expect(event.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(trigger);
      expect(fallback).not.toHaveBeenCalled();
    });

    it('uses the panel fallback when the dialog opened with nothing focused', () => {
      const { result } = setup();
      const fallback = vi.fn();
      act(() => {
        result.current.profileGapActions.registerFocusFallback(fallback);
        (document.activeElement as HTMLElement | null)?.blur();
        result.current.profileGapActions.onLinkCompany();
      });

      const event = new Event('focusOutside', { cancelable: true });
      result.current.handleDialogCloseAutoFocus(event);

      expect(event.defaultPrevented).toBe(true);
      expect(fallback).toHaveBeenCalledTimes(1);
    });

    it('leaves a dialog the panel did not open alone', () => {
      const { result } = setup();

      const event = new Event('focusOutside', { cancelable: true });
      result.current.handleDialogCloseAutoFocus(event);

      expect(event.defaultPrevented).toBe(false);
    });
  });

  describe('role gap follow-up (D1)', () => {
    function addJobTitleField() {
      const field = document.createElement('div');
      field.tabIndex = 0;
      field.dataset.testid = 'contact-job-title-field';
      const onClick = vi.fn();
      field.addEventListener('click', onClick);
      document.body.appendChild(field);
      return { field, onClick };
    }

    it('puts an empty job title into edit mode after a company links from the role gap', async () => {
      const { onClick } = addJobTitleField();
      const { result, options } = setup({ jobTitle: '' });

      act(() => result.current.profileGapActions.onAddRole());
      await act(() => result.current.handleCompanyLinked());
      const event = closeEvent();
      act(() => result.current.handleDialogCloseAutoFocus(event));

      expect(options.refreshAfterLink).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('opens nothing extra when the job title is already set', async () => {
      const { onClick } = addJobTitleField();
      const { result } = setup({ jobTitle: 'CTO' });

      act(() => result.current.profileGapActions.onAddRole());
      await act(() => result.current.handleCompanyLinked());
      const event = closeEvent();
      act(() => result.current.handleDialogCloseAutoFocus(event));

      expect(onClick).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(
        document.querySelector('[data-testid="contact-job-title-field"]')
      );
    });

    it('opens nothing when the dialog closes without a link', () => {
      const { onClick } = addJobTitleField();
      const { result } = setup();

      act(() => result.current.profileGapActions.onAddRole());
      act(() => result.current.handleDialogCloseAutoFocus(closeEvent()));
      // A later link from another entry point is not a role follow-up.
      act(() => result.current.profileGapActions.onLinkCompany());

      expect(onClick).not.toHaveBeenCalled();
    });

    it('does not follow up a company linked from the company gap', async () => {
      const { onClick } = addJobTitleField();
      const { result } = setup();

      act(() => result.current.profileGapActions.onLinkCompany());
      await act(() => result.current.handleCompanyLinked());
      act(() => result.current.handleDialogCloseAutoFocus(closeEvent()));

      expect(onClick).not.toHaveBeenCalled();
    });
  });

  describe('note dialog focus return (D2)', () => {
    function addNotesTab(withAddButton: boolean) {
      const tab = document.createElement('button');
      tab.dataset.testid = 'contact-tab-notes';
      document.body.appendChild(tab);
      let addButton: HTMLButtonElement | null = null;
      if (withAddButton) addButton = appendAddButton();
      return { tab, addButton };
    }

    function appendAddButton() {
      const button = document.createElement('button');
      button.dataset.testid = 'entity-notes-add-button';
      document.body.appendChild(button);
      return button;
    }

    it('focuses the Notes tab "Add note" button when the dialog opened from the stale gap closes', () => {
      const { addButton } = addNotesTab(true);
      const { result } = setup();

      act(() => result.current.profileGapActions.onLogInteraction());
      const event = closeEvent();
      act(() => result.current.handleNoteDialogCloseAutoFocus(event));

      expect(event.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(addButton);
    });

    it('leaves Radix focus restoration alone for a dialog opened elsewhere', () => {
      addNotesTab(true);
      const { result } = setup();

      const event = closeEvent();
      act(() => result.current.handleNoteDialogCloseAutoFocus(event));

      expect(event.defaultPrevented).toBe(false);
    });

    it('holds focus on the Notes tab while notes reload, then moves it to "Add note"', () => {
      const { tab } = addNotesTab(false);
      const { result, rerender, options } = setup({ isLoadingNotes: true });

      act(() => result.current.profileGapActions.onLogInteraction());
      act(() => result.current.handleNoteDialogCloseAutoFocus(closeEvent()));
      expect(document.activeElement).toBe(tab);
      expect(document.activeElement).not.toBe(document.body);

      const addButton = appendAddButton();
      rerender({ ...options, isLoadingNotes: false });

      expect(document.activeElement).toBe(addButton);
    });

    it('stays on the Notes tab without a pending move when no reload is running', () => {
      const { tab } = addNotesTab(false);
      const { result, rerender, options } = setup({ isLoadingNotes: false });

      act(() => result.current.profileGapActions.onLogInteraction());
      act(() => result.current.handleNoteDialogCloseAutoFocus(closeEvent()));
      expect(document.activeElement).toBe(tab);

      // A later, unrelated reload must not pull focus to "Add note".
      appendAddButton();
      rerender({ ...options, isLoadingNotes: true });
      rerender({ ...options, isLoadingNotes: false });

      expect(document.activeElement).toBe(tab);
    });

    it('does not take focus back if the user moved it during the reload', () => {
      addNotesTab(false);
      const elsewhere = document.createElement('input');
      document.body.appendChild(elsewhere);
      const { result, rerender, options } = setup({ isLoadingNotes: true });

      act(() => result.current.profileGapActions.onLogInteraction());
      act(() => result.current.handleNoteDialogCloseAutoFocus(closeEvent()));
      elsewhere.focus();
      appendAddButton();
      rerender({ ...options, isLoadingNotes: false });

      expect(document.activeElement).toBe(elsewhere);
    });
  });
});
