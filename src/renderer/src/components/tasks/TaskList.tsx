// SPDX-License-Identifier: EUPL-1.2
/**
 * TaskList (M9) — rows with a completion checkbox, the due label, the linked
 * records and a delete button. Presentational: the page owns the data
 * (`useTasks`) and the record names (`useRecordLabels`).
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox } from '../../ui';
import { cn } from '../../utils/cn';
import { formatDueLabel } from '../../utils/taskDue';
import type { Task } from '../../ipc/operations/taskOperations';
import type { RecordLabel } from '../../hooks/domain/useRecordLabels';

export interface TaskListProps {
  tasks: Task[];
  labels: Map<string, RecordLabel>;
  onToggle: (task: Task) => void;
  onDelete: (task: Task) => void;
  now: number;
  tz: string;
  locale: string;
  emptyMessage: string;
  /** Show the linked records (off on a record's own Tasks tab). */
  showRecords?: boolean;
}

const recordPath = (label: RecordLabel): string =>
  label.kind === 'contact' ? `/contacts/${label.id}` : `/companies/${label.id}`;

const TaskRow: React.FC<
  Omit<TaskListProps, 'tasks' | 'emptyMessage'> & { task: Task }
> = ({ task, labels, onToggle, onDelete, now, tz, locale, showRecords }) => {
  const { t } = useTranslation();
  const done = task.completedAt !== null;
  const overdue = task.bucket === 'overdue' && !done;
  const dueLabel = formatDueLabel(task, { now, tz, locale, t });
  const records = showRecords
    ? task.recordIds
        .map((id) => labels.get(id))
        .filter((label): label is RecordLabel => label !== undefined)
    : [];

  return (
    <li
      className="flex items-start gap-3 rounded-md border bg-card px-3 py-2"
      data-testid={`task-row-${task.id}`}
    >
      <Checkbox
        className="mt-1"
        checked={done}
        onCheckedChange={() => onToggle(task)}
        aria-label={t(
          done ? 'tasks.item.markIncomplete' : 'tasks.item.markComplete',
          { content: task.content }
        )}
      />
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'text-sm text-foreground break-words',
            done && 'line-through text-muted-foreground'
          )}
        >
          {task.content}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {dueLabel && (
            <span
              className={cn(
                'inline-flex items-center gap-1',
                overdue ? 'font-medium text-error-600' : 'text-muted-foreground'
              )}
            >
              {overdue && (
                <span className="font-semibold">
                  {t('tasks.buckets.overdue')}
                </span>
              )}
              <span>{dueLabel}</span>
            </span>
          )}
          {records.map((label) => (
            <Link
              key={label.id}
              to={recordPath(label)}
              className="text-primary underline-offset-2 hover:underline"
              aria-label={t('tasks.item.linkedRecord', { name: label.name })}
            >
              {label.name}
            </Link>
          ))}
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => onDelete(task)}
        aria-label={t('tasks.item.delete', { content: task.content })}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </Button>
    </li>
  );
};

export const TaskList: React.FC<TaskListProps> = ({
  tasks,
  emptyMessage,
  showRecords = true,
  ...rest
}) => {
  if (tasks.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {emptyMessage}
      </p>
    );
  }
  return (
    <ul className="space-y-2" data-testid="task-list">
      {tasks.map((task) => (
        <TaskRow
          key={task.id}
          task={task}
          showRecords={showRecords}
          {...rest}
        />
      ))}
    </ul>
  );
};

export default TaskList;
