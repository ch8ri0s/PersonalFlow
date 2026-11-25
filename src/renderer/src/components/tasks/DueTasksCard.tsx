// SPDX-License-Identifier: EUPL-1.2
/**
 * DueTasksCard (M9) — the Dashboard "due" card: how many open tasks are
 * overdue or due today, the first few of them, and a link to the Tasks page.
 * The listed tasks are the same rows as the Tasks page: they can be ticked
 * off, deleted, and link to their records.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { CheckSquare } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../ui';
import { useTasks } from '../../hooks/domain/useTasks';
import { useToast } from '../../hooks/app/useToast';
import { cn } from '../../utils/cn';
import type { Task } from '../../ipc/operations/taskOperations';
import { TaskList } from './TaskList';
import { useConfirmTaskDelete } from './useConfirmTaskDelete';
import { useTaskDisplay } from './useTaskDisplay';

const MAX_LISTED = 5;

export const DueTasksCard: React.FC = () => {
  const { t } = useTranslation();
  const toast = useToast();
  const { tasks, loading, error, toggleComplete, remove } = useTasks({});

  const overdue = tasks.filter((task) => task.bucket === 'overdue');
  const today = tasks.filter((task) => task.bucket === 'today');
  const listed = [...overdue, ...today].slice(0, MAX_LISTED);
  const display = useTaskDisplay(listed);
  const confirmRemove = useConfirmTaskDelete(remove);

  const handleToggle = async (task: Task) => {
    if (!(await toggleComplete(task))) toast.error(t('tasks.errors.update'));
  };

  return (
    <section
      aria-labelledby="dashboard-due-tasks-title"
      data-testid="dashboard-due-tasks"
    >
      <Card className="p-4">
        <div className="flex items-center justify-between">
          <h3
            id="dashboard-due-tasks-title"
            className="flex items-center gap-2 text-[15px] font-medium text-foreground"
          >
            <CheckSquare className="h-4 w-4" aria-hidden="true" />
            {t('tasks.dashboard.cardTitle')}
          </h3>
          <Link
            to="/tasks"
            className="text-xs text-primary underline transition-colors hover:text-primary/80"
          >
            {t('tasks.dashboard.viewAll')}
          </Link>
        </div>

        {error && (
          <p className="mt-3 text-sm text-muted-foreground">
            {t('tasks.dashboard.statUnavailable')}
          </p>
        )}
        {!error && loading && (
          <p className="mt-3 text-sm text-muted-foreground">
            {t('tasks.loading')}
          </p>
        )}
        {!error && !loading && (
          <>
            <p className="mt-3 flex gap-4 text-sm">
              <span
                className={cn(
                  overdue.length > 0
                    ? 'font-medium text-error-600'
                    : 'text-muted-foreground'
                )}
              >
                {t('tasks.dashboard.overdue', { count: overdue.length })}
              </span>
              <span className="text-foreground">
                {t('tasks.dashboard.today', { count: today.length })}
              </span>
            </p>
            <div className="mt-3">
              <TaskList
                tasks={listed}
                {...display}
                onToggle={(task) => void handleToggle(task)}
                onDelete={confirmRemove}
                emptyMessage={t('tasks.dashboard.none')}
              />
            </div>
          </>
        )}
      </Card>
    </section>
  );
};

export default DueTasksCard;
