// SPDX-License-Identifier: EUPL-1.2
/**
 * RecordTasksTab (M9) — the Tasks tab of a contact or company: this record's
 * own tasks (open first), with an add button that opens the shared composer
 * preselecting the record.
 */
import React from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../ui';
import { useTasks } from '../../hooks/domain/useTasks';
import { useUIStore } from '../../stores/uiStore';
import { TaskList } from './TaskList';
import { useTaskDisplay } from './useTaskDisplay';
import { useConfirmTaskDelete } from './useConfirmTaskDelete';

export interface RecordTasksTabProps {
  recordId: string;
}

export const RecordTasksTab: React.FC<RecordTasksTabProps> = ({ recordId }) => {
  const { t } = useTranslation();
  const { tasks, loading, error, mutationError, toggleComplete, remove } =
    useTasks({ recordId, includeCompleted: true });
  const confirmRemove = useConfirmTaskDelete(remove);
  const openTaskComposer = useUIStore((state) => state.openTaskComposer);
  const display = useTaskDisplay(tasks);

  const ordered = [
    ...tasks.filter((task) => task.completedAt === null),
    ...tasks.filter((task) => task.completedAt !== null),
  ];

  return (
    <div className="space-y-4" data-testid="record-tasks-tab">
      <div className="flex justify-end">
        <Button
          type="button"
          size="sm"
          onClick={() => openTaskComposer([recordId])}
        >
          <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
          {t('tasks.tab.add')}
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-error-600">
          {t('tasks.errors.load')}
        </p>
      )}
      {mutationError && (
        <p role="alert" className="text-sm text-error-600">
          {t('tasks.errors.update')}
        </p>
      )}

      {loading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {t('tasks.loading')}
        </p>
      ) : (
        <TaskList
          tasks={ordered}
          {...display}
          showRecords={false}
          onToggle={(task) => void toggleComplete(task)}
          onDelete={confirmRemove}
          emptyMessage={t('tasks.empty.record')}
        />
      )}
    </div>
  );
};

export default RecordTasksTab;
