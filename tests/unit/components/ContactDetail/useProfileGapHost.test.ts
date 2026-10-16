// SPDX-License-Identifier: EUPL-1.2
/**
 * useProfileGapHost — Story 49.3 (AC4). Each panel action opens the matching
 * existing control through page-level state.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useProfileGapHost } from '../../../../src/renderer/src/components/ContactDetail/useProfileGapHost';

function setup() {
  const options = {
    refreshKey: 2,
    onActionCompleted: vi.fn(),
    setActiveTab: vi.fn(),
    openNoteDialog: vi.fn(),
    openEditModal: vi.fn(),
  };
  const hook = renderHook(() => useProfileGapHost(options));
  return { ...hook, options };
}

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

  it("remembers one contact's last gap set for a panel remount", () => {
    const { result } = setup();
    const { gapMemory } = result.current.profileGapActions;

    gapMemory.write('c1', ['missing_email']);
    expect(gapMemory.read('c1')).toEqual(['missing_email']);

    gapMemory.write('c2', ['orphan']);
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

    it('leaves Radix focus restoration alone when the trigger is still there', () => {
      const trigger = makeButton();
      const { result, fallback } = openFrom(trigger);

      const event = new Event('focusOutside', { cancelable: true });
      result.current.handleDialogCloseAutoFocus(event);

      expect(event.defaultPrevented).toBe(false);
      expect(fallback).not.toHaveBeenCalled();
    });
  });
});
