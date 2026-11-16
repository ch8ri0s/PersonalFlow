// SPDX-License-Identifier: EUPL-1.2
/**
 * TaskList (M9): rows with a completion checkbox, due label, linked records
 * and delete, all with accessible names.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '../../../../src/utils/test-utils';
import userEvent from '@testing-library/user-event';
import { TaskList } from '../../../../src/renderer/src/components/tasks/TaskList';
import type { Task } from '../../../../src/renderer/src/ipc/operations/taskOperations';

const NOW = Date.UTC(2026, 2, 25, 14, 0);
const TZ = 'Europe/Zurich';
const TODAY = Date.UTC(2026, 2, 24, 23, 0);

const task = (over: Partial<Task> = {}): Task => ({
  id: 't1',
  content: 'Call Anna',
  dueAt: null,
  dueHasTime: false,
  completedAt: null,
  reminderAt: null,
  recordIds: [],
  bucket: 'none',
  ...over,
});

const labels = new Map([
  ['c1', { id: 'c1', name: 'Anna Smith', kind: 'contact' as const }],
  ['k1', { id: 'k1', name: 'Acme', kind: 'company' as const }],
]);

function renderList(
  tasks: Task[],
  props: Partial<React.ComponentProps<typeof TaskList>> = {}
) {
  const onToggle = vi.fn();
  const onDelete = vi.fn();
  render(
    <TaskList
      tasks={tasks}
      labels={labels}
      onToggle={onToggle}
      onDelete={onDelete}
      now={NOW}
      tz={TZ}
      locale="en"
      emptyMessage="Nothing here"
      {...props}
    />
  );
  return { onToggle, onDelete };
}

describe('TaskList', () => {
  it('shows the empty message', () => {
    renderList([]);
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
  });

  it('renders each task with its content and due label', () => {
    renderList([
      task({ id: 'a', content: 'Call Anna', dueAt: TODAY, bucket: 'today' }),
      task({ id: 'b', content: 'Send deck' }),
    ]);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText('Call Anna')).toBeInTheDocument();
    expect(within(items[0]).getByText('Today')).toBeInTheDocument();
    expect(within(items[1]).getByText('Send deck')).toBeInTheDocument();
  });

  it('names the checkbox after the task and reports toggles', async () => {
    const t1 = task();
    const { onToggle } = renderList([t1]);
    const box = screen.getByRole('checkbox', {
      name: 'Mark "Call Anna" as done',
    });
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    expect(onToggle).toHaveBeenCalledWith(t1);
  });

  it('shows a completed task as checked with a strikethrough', () => {
    renderList([task({ completedAt: 5 })]);
    const box = screen.getByRole('checkbox', {
      name: 'Mark "Call Anna" as not done',
    });
    expect(box).toBeChecked();
    expect(screen.getByText('Call Anna').className).toContain('line-through');
  });

  it('an overdue task says so in text, not only in color', () => {
    renderList([task({ dueAt: TODAY - 86400000, bucket: 'overdue' })]);
    expect(screen.getByText('Overdue')).toBeInTheDocument();
    expect(screen.getByText('Yesterday')).toBeInTheDocument();
  });

  it('links records to their detail pages', () => {
    renderList([task({ recordIds: ['c1', 'k1'] })]);
    expect(
      screen.getByRole('link', { name: 'Open Anna Smith' })
    ).toHaveAttribute('href', '/contacts/c1');
    expect(screen.getByRole('link', { name: 'Open Acme' })).toHaveAttribute(
      'href',
      '/companies/k1'
    );
  });

  it('does not render a link for a record whose label is not loaded yet', () => {
    renderList([task({ recordIds: ['unknown'] })]);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('hides record links when showRecords is false', () => {
    renderList([task({ recordIds: ['c1'] })], { showRecords: false });
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('delete button has an accessible name and reports the task', async () => {
    const t1 = task();
    const { onDelete } = renderList([t1]);
    await userEvent.click(
      screen.getByRole('button', { name: 'Delete "Call Anna"' })
    );
    expect(onDelete).toHaveBeenCalledWith(t1);
  });
});
