// SPDX-License-Identifier: EUPL-1.2
/**
 * Tasks page (M9) — every task, open ones grouped by due bucket (overdue,
 * today, upcoming, no due date) and completed ones last.
 */
import React, { useEffect } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../ui';
import { PageHeader } from '../components/molecules/PageHeader';
import { TaskList } from '../components/tasks/TaskList';
import { useTaskDisplay } from '../components/tasks/useTaskDisplay';
import { useTasks } from '../hooks/domain/useTasks';
import { useConfirmTaskDelete } from '../components/tasks/useConfirmTaskDelete';
import { analyticsService } from '../services/AnalyticsService';
import { useUIStore } from '../stores/uiStore';
import type { Task, TaskBucket } from '../ipc/operations/taskOperations';

const OPEN_BUCKETS: TaskBucket[] = ['overdue', 'today', 'upcoming', 'none'];

const Tasks: React.FC = () => {
  const { t } = useTranslation();
  const { tasks, loading, error, mutationError, toggleComplete, remove } =
    useTasks({ includeCompleted: true });
  const openTaskComposer = useUIStore((state) => state.openTaskComposer);
  const display = useTaskDisplay(tasks);
  const confirmRemove = useConfirmTaskDelete(remove);

  useEffect(() => {
    void analyticsService.trackPageView('tasks');
  }, []);

  const open = tasks.filter((task) => task.completedAt === null);
  const completed = tasks.filter((task) => task.completedAt !== null);

  const groups: Array<{ key: string; title: string; tasks: Task[] }> = [
    ...OPEN_BUCKETS.map((bucket) => ({
      key: bucket,
      title: t(`tasks.buckets.${bucket}`),
      tasks: open.filter((task) => task.bucket === bucket),
    })),
    { key: 'completed', title: t('tasks.buckets.completed'), tasks: completed },
  ].filter((group) => group.tasks.length > 0);

  return (
    <div className="container mx-auto px-4 pb-8" data-testid="page-tasks">
      <PageHeader
        title={t('tasks.title')}
        description={t('tasks.description')}
        actions={
          <Button type="button" onClick={() => openTaskComposer()}>
            <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
            {t('tasks.newTask')}
          </Button>
        }
      />

      {error && (
        <p role="alert" className="mb-4 text-sm text-error-600">
          {t('tasks.errors.load')}
        </p>
      )}
      {mutationError && (
        <p role="alert" className="mb-4 text-sm text-error-600">
          {t('tasks.errors.update')}
        </p>
      )}

      {loading && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {t('tasks.loading')}
        </p>
      )}

      {!loading && groups.length === 0 && !error && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {t('tasks.empty.all')}
        </p>
      )}

      <div className="space-y-6">
        {groups.map((group) => (
          <section key={group.key} aria-labelledby={`tasks-group-${group.key}`}>
            <h2
              id={`tasks-group-${group.key}`}
              className="mb-2 text-sm font-semibold text-foreground"
            >
              {group.title}
            </h2>
            <TaskList
              tasks={group.tasks}
              {...display}
              onToggle={(task) => void toggleComplete(task)}
              onDelete={confirmRemove}
              emptyMessage=""
            />
          </section>
        ))}
      </div>
    </div>
  );
};

export default Tasks;
