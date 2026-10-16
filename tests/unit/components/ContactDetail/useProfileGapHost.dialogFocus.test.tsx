// SPDX-License-Identifier: EUPL-1.2
/**
 * useProfileGapHost against real Radix dialogs — Story 49.3 review fixes.
 *
 * D1: after the role gap links a company, an empty inline job title (the real
 *     `InlineEditField`) is in edit mode with focus.
 * D2: the real `NoteEditorDialog` opened from the stale gap returns focus to
 *     the real `EntityNotesTab` "Add note" button, never <body>.
 * Radix only restores focus to a `DialogTrigger`; these dialogs have none, so
 * the host restores focus to the opening control itself.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
// NoteEditorDialog's collaborators; the dialog itself is real.
vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  entityInvokeClient: { updateNote: vi.fn() },
  contactClient: { addNote: vi.fn() },
}));
vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock('../../../../src/renderer/src/components/Notes/NoteEditor', () => ({
  NoteEditor: () => <textarea aria-label="note content" />,
}));

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../../../src/renderer/src/ui';
import { InlineEditField } from '../../../../src/renderer/src/components/shared/InlineEditField';
import { EntityNotesTab } from '../../../../src/renderer/src/components/Notes';
import { NoteEditorDialog } from '../../../../src/renderer/src/components/CompanyDetail/AddNoteDialog';
import { useProfileGapHost } from '../../../../src/renderer/src/components/ContactDetail/useProfileGapHost';

type Note = React.ComponentProps<typeof EntityNotesTab>['notes'][number];

function Harness({
  jobTitle,
  notes = [],
}: {
  jobTitle: string;
  notes?: Note[];
}) {
  const [activeTab, setActiveTab] = useState('information');
  const [noteOpen, setNoteOpen] = useState(false);
  const host = useProfileGapHost({
    refreshKey: 0,
    onActionCompleted: vi.fn(),
    setActiveTab,
    openNoteDialog: () => setNoteOpen(true),
    openEditModal: vi.fn(),
    jobTitle,
    isLoadingNotes: false,
    refreshAfterLink: () => Promise.resolve(),
  });
  const actions = host.profileGapActions;

  return (
    <>
      <button type="button" data-testid="contact-tab-notes">
        notes tab
      </button>
      {activeTab === 'information' ? (
        <>
          <InlineEditField
            value={jobTitle}
            onSave={() => Promise.resolve()}
            aria-label="Job title"
            data-testid="contact-job-title-field"
          />
          <button type="button" onClick={actions.onAddRole}>
            add role
          </button>
          <button type="button" onClick={actions.onLogInteraction}>
            log interaction
          </button>
        </>
      ) : (
        <EntityNotesTab
          entityId="c1"
          entityType="Contact"
          entityName="Ada"
          notes={notes}
          isLoadingNotes={false}
          isAddNoteDialogOpen={noteOpen}
          onOpenAddNoteDialog={() => setNoteOpen(true)}
          onCloseAddNoteDialog={() => setNoteOpen(false)}
          onNoteAdded={vi.fn()}
          onNoteDeleted={vi.fn()}
          t={(key) => key}
        />
      )}

      <Dialog
        open={host.isLinkCompanyDialogOpen}
        onOpenChange={host.setIsLinkCompanyDialogOpen}
      >
        <DialogContent onCloseAutoFocus={host.handleDialogCloseAutoFocus}>
          <DialogTitle>link</DialogTitle>
          <DialogDescription>link a company</DialogDescription>
          <button
            type="button"
            onClick={() => {
              // LinkCompanyDialog's success order: close, then onLinked.
              host.setIsLinkCompanyDialogOpen(false);
              void host.handleCompanyLinked();
            }}
          >
            pick company
          </button>
        </DialogContent>
      </Dialog>

      <NoteEditorDialog
        open={noteOpen}
        onOpenChange={setNoteOpen}
        entityId="c1"
        entityType="Contact"
        onCloseAutoFocus={host.handleNoteDialogCloseAutoFocus}
      />
    </>
  );
}

describe('useProfileGapHost with real dialogs', () => {
  it('D1: an empty job title is in edit mode with focus after the role gap links a company', async () => {
    const user = userEvent.setup();
    render(<Harness jobTitle="" />);

    await user.click(screen.getByRole('button', { name: 'add role' }));
    await user.click(
      await screen.findByRole('button', { name: 'pick company' })
    );

    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Job title' })).toHaveFocus()
    );
  });

  it('D1: with a job title set, focus returns to the title field without editing', async () => {
    const user = userEvent.setup();
    render(<Harness jobTitle="CTO" />);

    await user.click(screen.getByRole('button', { name: 'add role' }));
    await user.click(
      await screen.findByRole('button', { name: 'pick company' })
    );

    await waitFor(() =>
      expect(screen.getByTestId('contact-job-title-field')).toHaveFocus()
    );
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('D2: closing the note dialog opened from the stale gap focuses "Add note"', async () => {
    const user = userEvent.setup();
    render(<Harness jobTitle="" />);

    await user.click(screen.getByRole('button', { name: 'log interaction' }));
    await user.click(
      await screen.findByRole('button', { name: 'common.cancel' })
    );

    await waitFor(() =>
      expect(screen.getByTestId('entity-notes-add-button')).toHaveFocus()
    );
    expect(document.body).not.toHaveFocus();
  });

  it('D2: with notes listed, focus lands on the header "Add note" button', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        jobTitle=""
        notes={[{ id: 'n1', content: 'met at expo', createdAt: '2026-01-01' }]}
      />
    );

    await user.click(screen.getByRole('button', { name: 'log interaction' }));
    await user.click(
      await screen.findByRole('button', { name: 'common.cancel' })
    );

    const addButton = screen.getByTestId('entity-notes-add-button');
    await waitFor(() => expect(addButton).toHaveFocus());
    expect(
      screen.getByRole('list', { name: 'contacts.notes' })
    ).toBeInTheDocument();
    expect(screen.queryByText('contacts.noNotes')).toBeNull();
  });

  it("returns focus to the job-title field (the role action's remembered control) when the dialog is dismissed", async () => {
    const user = userEvent.setup();
    render(<Harness jobTitle="CTO" />);
    const addRole = screen.getByRole('button', { name: 'add role' });

    await user.click(addRole);
    await screen.findByRole('button', { name: 'pick company' });
    await user.keyboard('{Escape}');

    // onAddRole focused the title field before opening: that is the trigger.
    await waitFor(() =>
      expect(screen.getByTestId('contact-job-title-field')).toHaveFocus()
    );
    expect(document.body).not.toHaveFocus();
  });
});
