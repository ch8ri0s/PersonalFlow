// SPDX-License-Identifier: EUPL-1.2
/**
 * DueTasksCard (M9): the Dashboard "due" card — overdue and due-today counts
 * and the first few tasks, linking to the Tasks page.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from '../../../../src/utils/test-utils';
import type { Task } from '../../../../src/renderer/src/ipc/operations/taskOperations';

const { useTasksMock, toastError } = vi.hoisted(() => ({
  useTasksMock: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({ error: toastError }),
}));

vi.mock('../../../../src/renderer/src/hooks/domain/useTasks', () => ({
  useTasks: (opts: unknown) => useTasksMock(opts),
}));

import { DueTasksCard } from '../../../../src/renderer/src/components/tasks/DueTasksCard';

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id,
  content: `Task ${id}`,
  dueAt: 1,
  dueHasTime: false,
  completedAt: null,
  reminderAt: null,
  recordIds: [],
  bucket: 'today',
  ...over,
});

const state = (over: Record<string, unknown> = {}) => ({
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
});

describe('DueTasksCard', () => {
  it('reads open tasks only', () => {
    useTasksMock.mockReturnValue(state());
    render(<DueTasksCard />);
    expect(useTasksMock).toHaveBeenCalledWith({});
  });

  it('counts overdue and due-today tasks and ignores later ones', () => {
    useTasksMock.mockReturnValue(
      state({
        tasks: [
          task('a', { bucket: 'overdue' }),
          task('b', { bucket: 'overdue' }),
          task('c', { bucket: 'today' }),
          task('d', { bucket: 'upcoming' }),
          task('e', { bucket: 'none', dueAt: null }),
        ],
      })
    );
    render(<DueTasksCard />);
    expect(screen.getByText('2 overdue')).toBeInTheDocument();
    expect(screen.getByText('1 due today')).toBeInTheDocument();
    expect(screen.queryByText('Task d')).toBeNull();
    expect(screen.queryByText('Task e')).toBeNull();
  });

  it('lists overdue tasks first, at most five', () => {
    useTasksMock.mockReturnValue(
      state({
        tasks: [
          task('t1'),
          task('t2'),
          task('t3'),
          task('o1', { bucket: 'overdue' }),
          task('t4'),
          task('t5'),
          task('t6'),
        ],
      })
    );
    render(<DueTasksCard />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(5);
    expect(items[0]).toHaveTextContent('Task o1');
  });

  it('shows the empty message when nothing is due', () => {
    useTasksMock.mockReturnValue(
      state({ tasks: [task('later', { bucket: 'upcoming' })] })
    );
    render(<DueTasksCard />);
    expect(
      screen.getByText('Nothing is due. Press T to add a task.')
    ).toBeInTheDocument();
  });

  it('links to the Tasks page', () => {
    useTasksMock.mockReturnValue(state());
    render(<DueTasksCard />);
    expect(
      screen.getByRole('link', { name: 'View all tasks' })
    ).toHaveAttribute('href', '/tasks');
  });

  it('states when the count is unavailable', () => {
    useTasksMock.mockReturnValue(state({ error: 'boom' }));
    render(<DueTasksCard />);
    expect(screen.getByText('Task count unavailable')).toBeInTheDocument();
  });

  it('renders a labelled region', () => {
    useTasksMock.mockReturnValue(state());
    render(<DueTasksCard />);
    expect(
      screen.getByRole('region', { name: 'Tasks due' })
    ).toBeInTheDocument();
  });

  it('ticks a listed task off from the card', async () => {
    const toggleComplete = vi.fn().mockResolvedValue(true);
    const due = task('a', { bucket: 'overdue' });
    useTasksMock.mockReturnValue(state({ tasks: [due], toggleComplete }));
    render(<DueTasksCard />);

    fireEvent.click(screen.getByRole('checkbox'));

    await waitFor(() => expect(toggleComplete).toHaveBeenCalledWith(due));
    expect(toastError).not.toHaveBeenCalled();
  });

  it('reports a failed tick with a toast', async () => {
    const toggleComplete = vi.fn().mockResolvedValue(false);
    useTasksMock.mockReturnValue(state({ tasks: [task('a')], toggleComplete }));
    render(<DueTasksCard />);

    fireEvent.click(screen.getByRole('checkbox'));

    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
  });
});
