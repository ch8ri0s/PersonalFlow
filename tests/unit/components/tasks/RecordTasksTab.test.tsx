// SPDX-License-Identifier: EUPL-1.2
/**
 * RecordTasksTab (M9): a contact's or company's own tasks, with an add button
 * that opens the shared composer preselecting this record.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '../../../../src/utils/test-utils';
import userEvent from '@testing-library/user-event';
import type { Task } from '../../../../src/renderer/src/ipc/operations/taskOperations';

const { useTasksMock } = vi.hoisted(() => ({ useTasksMock: vi.fn() }));

vi.mock('../../../../src/renderer/src/hooks/domain/useTasks', () => ({
  useTasks: (opts: unknown) => useTasksMock(opts),
}));
vi.mock('../../../../src/renderer/src/hooks/domain/useRecordLabels', () => ({
  useRecordLabels: () => new Map(),
}));

import { RecordTasksTab } from '../../../../src/renderer/src/components/tasks/RecordTasksTab';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id,
  content: `Task ${id}`,
  dueAt: null,
  dueHasTime: false,
  completedAt: null,
  reminderAt: null,
  recordIds: ['c1'],
  bucket: 'none',
  ...over,
});

const hookState = (over: Record<string, unknown> = {}) => ({
  tasks: [],
  loading: false,
  error: null,
  mutationError: null,
  reload: vi.fn(),
  toggleComplete: vi.fn(),
  remove: vi.fn(),
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  useUIStore.setState({ taskComposer: { open: false, recordIds: [] } });
});

describe('RecordTasksTab', () => {
  it("loads this record's tasks including completed ones", () => {
    useTasksMock.mockReturnValue(hookState());
    render(<RecordTasksTab recordId="c1" />);
    expect(useTasksMock).toHaveBeenCalledWith({
      recordId: 'c1',
      includeCompleted: true,
    });
  });

  it('shows the empty message', () => {
    useTasksMock.mockReturnValue(hookState());
    render(<RecordTasksTab recordId="c1" />);
    expect(
      screen.getByText('No tasks for this record yet.')
    ).toBeInTheDocument();
  });

  it('lists tasks without repeating the record link', () => {
    useTasksMock.mockReturnValue(
      hookState({ tasks: [task('a'), task('b', { completedAt: 5 })] })
    );
    render(<RecordTasksTab recordId="c1" />);
    expect(screen.getByText('Task a')).toBeInTheDocument();
    expect(screen.getByText('Task b')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('the add button opens the composer preselecting this record', async () => {
    useTasksMock.mockReturnValue(hookState());
    render(<RecordTasksTab recordId="c1" />);
    await userEvent.click(screen.getByRole('button', { name: 'Add task' }));
    expect(useUIStore.getState().taskComposer).toEqual({
      open: true,
      recordIds: ['c1'],
    });
  });

  it('shows a loading state', () => {
    useTasksMock.mockReturnValue(hookState({ loading: true }));
    render(<RecordTasksTab recordId="c1" />);
    expect(screen.getByText('Loading tasks...')).toBeInTheDocument();
  });

  it('shows a load error as an alert', () => {
    useTasksMock.mockReturnValue(hookState({ error: 'boom' }));
    render(<RecordTasksTab recordId="c1" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load tasks');
  });

  it('toggling and deleting go through the hook', async () => {
    const toggleComplete = vi.fn();
    const remove = vi.fn();
    const t1 = task('a');
    useTasksMock.mockReturnValue(
      hookState({ tasks: [t1], toggleComplete, remove })
    );
    render(<RecordTasksTab recordId="c1" />);
    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Mark "Task a" as done' })
    );
    expect(toggleComplete).toHaveBeenCalledWith(t1);
    await userEvent.click(
      screen.getByRole('button', { name: 'Delete "Task a"' })
    );
    // Deleting asks first: nothing is removed until the dialog is confirmed.
    expect(remove).not.toHaveBeenCalled();
    const confirmation = useUIStore.getState().confirmationOptions;
    expect(confirmation?.message).toContain('Task a');
    await confirmation?.onConfirm();
    expect(remove).toHaveBeenCalledWith('a');
  });

  it('a failed mutation shows an alert', () => {
    useTasksMock.mockReturnValue(hookState({ mutationError: 'locked' }));
    render(<RecordTasksTab recordId="c1" />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not update the task'
    );
  });
});
