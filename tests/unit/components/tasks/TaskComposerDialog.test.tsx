// SPDX-License-Identifier: EUPL-1.2
/**
 * TaskComposerDialog (M9): the `t` quick-create dialog. Content, a due date
 * with a live parse preview, and linked contacts / companies.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '../../../../src/utils/test-utils';
import userEvent from '@testing-library/user-event';

const { parseDue, create, fullText, getBatch, toastSuccess } = vi.hoisted(
  () => ({
    parseDue: vi.fn(),
    create: vi.fn(),
    fullText: vi.fn(),
    getBatch: vi.fn(),
    toastSuccess: vi.fn(),
  })
);

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  taskClient: { parseDue, create },
  searchClient: { fullText },
  kgEntityClient: { getBatch },
}));

vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({ success: toastSuccess, error: vi.fn() }),
}));

import { TaskComposerDialog } from '../../../../src/renderer/src/components/tasks/TaskComposerDialog';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';

const DUE = Date.UTC(2026, 10, 3, 23, 0);

function openComposer(recordIds: string[] = []) {
  useUIStore.setState({ taskComposer: { open: true, recordIds } });
}

beforeEach(() => {
  vi.clearAllMocks();
  useUIStore.setState({ taskComposer: { open: false, recordIds: [] } });
  parseDue.mockResolvedValue({
    success: true,
    data: { dueAt: DUE, dueHasTime: false },
  });
  create.mockResolvedValue({ success: true, data: { id: 't1' } });
  fullText.mockResolvedValue({ success: true, data: [] });
  getBatch.mockResolvedValue({ success: true, data: [] });
});

describe('TaskComposerDialog', () => {
  it('renders nothing while closed', () => {
    render(<TaskComposerDialog />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens as an accessible dialog with a description', () => {
    openComposer();
    render(<TaskComposerDialog />);
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    expect(dialog).toHaveAccessibleDescription(
      'Add a follow-up and link it to contacts or companies.'
    );
    expect(
      screen.getByRole('textbox', { name: 'What needs to be done?' })
    ).toBeInTheDocument();
  });

  it('cannot be submitted without content', () => {
    openComposer();
    render(<TaskComposerDialog />);
    expect(screen.getByRole('button', { name: 'Create task' })).toBeDisabled();
  });

  it('creates a task with no due date and closes with a toast', async () => {
    openComposer();
    render(<TaskComposerDialog />);
    await userEvent.type(
      screen.getByRole('textbox', { name: 'What needs to be done?' }),
      'Call Anna'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Create task' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create).toHaveBeenCalledWith({
      content: 'Call Anna',
      recordIds: [],
    });
    await waitFor(() =>
      expect(useUIStore.getState().taskComposer.open).toBe(false)
    );
    expect(toastSuccess).toHaveBeenCalledWith('Task created');
  });

  it('parses the due text, previews it and sends the parsed due date', async () => {
    openComposer();
    render(<TaskComposerDialog />);
    await userEvent.type(
      screen.getByRole('textbox', { name: 'What needs to be done?' }),
      'Send deck'
    );
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Due' }),
      'tomorrow'
    );

    await waitFor(() => expect(parseDue).toHaveBeenCalled());
    expect(parseDue).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: 'tomorrow',
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })
    );
    expect(await screen.findByText(/^Due /)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith({
      content: 'Send deck',
      dueAt: DUE,
      dueHasTime: false,
      recordIds: [],
    });
  });

  it('flags a due text it cannot read and blocks submit', async () => {
    parseDue.mockResolvedValue({ success: true, data: null });
    openComposer();
    render(<TaskComposerDialog />);
    await userEvent.type(
      screen.getByRole('textbox', { name: 'What needs to be done?' }),
      'x'
    );
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Due' }),
      'soonish'
    );

    expect(
      await screen.findByText("Can't read this date yet")
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create task' })).toBeDisabled();
  });

  it('preselects records passed in the store and shows their names', async () => {
    getBatch.mockResolvedValue({
      success: true,
      data: [{ id: 'c1', type: 'Contact', name: 'Anna Smith' }],
    });
    openComposer(['c1']);
    render(<TaskComposerDialog />);
    expect(await screen.findByText('Anna Smith')).toBeInTheDocument();

    await userEvent.type(
      screen.getByRole('textbox', { name: 'What needs to be done?' }),
      'Call'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith({ content: 'Call', recordIds: ['c1'] });
  });

  it('removes a linked record with its accessible button', async () => {
    getBatch.mockResolvedValue({
      success: true,
      data: [{ id: 'c1', type: 'Contact', name: 'Anna Smith' }],
    });
    openComposer(['c1']);
    render(<TaskComposerDialog />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Remove Anna Smith' })
    );
    expect(screen.queryByText('Anna Smith')).toBeNull();
  });

  it('searches contacts and companies and links the picked one', async () => {
    fullText.mockResolvedValue({
      success: true,
      data: [
        { id: 'c9', type: 'Contact', name: 'Ben Jones' },
        { id: 'k9', type: 'Company', name: 'Bentley' },
      ],
    });
    openComposer();
    render(<TaskComposerDialog />);
    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Search contacts and companies' }),
      'ben'
    );

    const pick = await screen.findByRole('button', { name: 'Ben Jones' });
    expect(fullText).toHaveBeenCalledWith({
      query: 'ben',
      entityTypes: ['Contact', 'Company'],
    });
    await userEvent.click(pick);

    expect(
      await screen.findByRole('button', { name: 'Remove Ben Jones' })
    ).toBeInTheDocument();

    await userEvent.type(
      screen.getByRole('textbox', { name: 'What needs to be done?' }),
      'Intro'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith({
      content: 'Intro',
      recordIds: ['c9'],
    });
  });

  it('says so when a search finds nothing', async () => {
    openComposer();
    render(<TaskComposerDialog />);
    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Search contacts and companies' }),
      'zzz'
    );
    expect(await screen.findByText('No matching records')).toBeInTheDocument();
  });

  it('keeps the dialog open and shows an alert when creation fails', async () => {
    create.mockResolvedValue({ success: false, error: 'boom' });
    openComposer();
    render(<TaskComposerDialog />);
    await userEvent.type(
      screen.getByRole('textbox', { name: 'What needs to be done?' }),
      'x'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Create task' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not create the task'
    );
    expect(useUIStore.getState().taskComposer.open).toBe(true);
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it('cancel closes the composer', async () => {
    openComposer();
    render(<TaskComposerDialog />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(useUIStore.getState().taskComposer.open).toBe(false);
  });

  it('forgets the previous draft when reopened', async () => {
    openComposer();
    const { rerender } = render(<TaskComposerDialog />);
    await userEvent.type(
      screen.getByRole('textbox', { name: 'What needs to be done?' }),
      'draft'
    );
    useUIStore.getState().closeTaskComposer();
    rerender(<TaskComposerDialog />);
    openComposer();
    rerender(<TaskComposerDialog />);
    expect(
      await screen.findByRole('textbox', { name: 'What needs to be done?' })
    ).toHaveValue('');
  });
});
