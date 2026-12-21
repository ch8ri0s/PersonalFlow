// SPDX-License-Identifier: EUPL-1.2
/**
 * Tasks page (M9): open tasks grouped by due bucket, completed ones below,
 * and a New task button that opens the shared composer.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '../../../../src/utils/test-utils';
import userEvent from '@testing-library/user-event';
import type { Task } from '../../../../src/renderer/src/ipc/operations/taskOperations';

const { useTasksMock } = vi.hoisted(() => ({ useTasksMock: vi.fn() }));

vi.mock('../../../../src/renderer/src/hooks/domain/useTasks', () => ({
  useTasks: (opts: unknown) => useTasksMock(opts),
}));
vi.mock('../../../../src/renderer/src/hooks/domain/useRecordLabels', () => ({
  useRecordLabels: () => new Map(),
}));
vi.mock('../../../../src/renderer/src/services/AnalyticsService', () => ({
  analyticsService: { trackPageView: vi.fn() },
}));

import Tasks from '../../../../src/renderer/src/pages/Tasks';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id,
  content: `Task ${id}`,
  dueAt: null,
  dueHasTime: false,
  completedAt: null,
  reminderAt: null,
  recordIds: [],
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

describe('Tasks page', () => {
  it('asks for open and completed tasks', () => {
    useTasksMock.mockReturnValue(hookState());
    render(<Tasks />);
    expect(useTasksMock).toHaveBeenCalledWith({ includeCompleted: true });
  });

  it('has a heading and the empty message', () => {
    useTasksMock.mockReturnValue(hookState());
    render(<Tasks />);
    expect(screen.getByRole('heading', { name: 'Tasks' })).toBeInTheDocument();
    expect(
      screen.getByText('No tasks yet. Press T to add one.')
    ).toBeInTheDocument();
  });

  it('groups open tasks by bucket in a fixed order and skips empty groups', () => {
    useTasksMock.mockReturnValue(
      hookState({
        tasks: [
          task('up', { bucket: 'upcoming', dueAt: 1 }),
          task('late', { bucket: 'overdue', dueAt: 1 }),
          task('now', { bucket: 'today', dueAt: 1 }),
          task('any'),
        ],
      })
    );
    render(<Tasks />);
    const headings = screen
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent);
    expect(headings).toEqual(['Overdue', 'Today', 'Upcoming', 'No due date']);

    const overdue = screen.getByRole('region', { name: 'Overdue' });
    expect(within(overdue).getByText('Task late')).toBeInTheDocument();
  });

  it('puts completed tasks in their own group, out of their due bucket', () => {
    useTasksMock.mockReturnValue(
      hookState({
        tasks: [
          task('open', { bucket: 'overdue', dueAt: 1 }),
          task('done', { bucket: 'overdue', dueAt: 1, completedAt: 9 }),
        ],
      })
    );
    render(<Tasks />);
    const overdue = screen.getByRole('region', { name: 'Overdue' });
    expect(within(overdue).queryByText('Task done')).toBeNull();
    const completed = screen.getByRole('region', { name: 'Completed' });
    expect(within(completed).getByText('Task done')).toBeInTheDocument();
  });

  it('New task opens the composer with no preselected record', async () => {
    useTasksMock.mockReturnValue(hookState());
    render(<Tasks />);
    await userEvent.click(screen.getByRole('button', { name: 'New task' }));
    expect(useUIStore.getState().taskComposer).toEqual({
      open: true,
      recordIds: [],
    });
  });

  it('shows loading and error states', () => {
    useTasksMock.mockReturnValue(hookState({ loading: true }));
    const { unmount } = render(<Tasks />);
    expect(screen.getByText('Loading tasks...')).toBeInTheDocument();
    unmount();

    useTasksMock.mockReturnValue(hookState({ error: 'boom' }));
    render(<Tasks />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load tasks');
  });

  it('toggle and delete go through the hook', async () => {
    const toggleComplete = vi.fn();
    const remove = vi.fn();
    const t1 = task('a');
    useTasksMock.mockReturnValue(
      hookState({ tasks: [t1], toggleComplete, remove })
    );
    render(<Tasks />);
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
});
