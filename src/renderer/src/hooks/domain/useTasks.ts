// SPDX-License-Identifier: EUPL-1.2
/**
 * useTasks (M9) — the tasks a view shows, with the mutations it needs.
 *
 * Reads through the typed `taskClient` (the one snake_case -> camelCase point)
 * and refetches on every task `kg:change` (AD-16), so a task created from the
 * `t` shortcut shows up on the Tasks page, a record's Tasks tab and the
 * Dashboard card at once. Refetches are latest-wins: a slow older response
 * never overwrites a newer one. A failed refetch keeps the last known list.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { taskClient } from '../../ipc/clients';
import type { Task } from '../../ipc/operations/taskOperations';
import { dataService } from '../../services/UnifiedDataService';

export interface UseTasksOptions {
  /** Only tasks linked to this contact or company. */
  recordId?: string;
  includeCompleted?: boolean;
}

export interface UseTasksResult {
  tasks: Task[];
  loading: boolean;
  /** Last load failure; the previous list is kept. */
  error: string | null;
  /** Last mutation failure (cleared by the next successful mutation). */
  mutationError: string | null;
  reload: () => Promise<void>;
  toggleComplete: (task: Task) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
}

const localTimeZone = (): string =>
  Intl.DateTimeFormat().resolvedOptions().timeZone;

export function useTasks(options: UseTasksOptions = {}): UseTasksResult {
  const { recordId, includeCompleted } = options;
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const mounted = useRef(true);

  const reload = useCallback(async () => {
    const seq = ++requestSeq.current;
    let nextTasks: Task[] | null = null;
    let nextError: string | null = null;
    try {
      const result = await taskClient.list({
        ...(recordId === undefined ? {} : { recordId }),
        ...(includeCompleted === undefined ? {} : { includeCompleted }),
        tz: localTimeZone(),
      });
      if (result.success && result.data) nextTasks = result.data;
      else nextError = result.error ?? 'Could not load tasks';
    } catch (err) {
      nextError = err instanceof Error ? err.message : String(err);
    }
    if (!mounted.current || seq !== requestSeq.current) return;
    if (nextTasks) setTasks(nextTasks);
    setError(nextError);
    setLoading(false);
  }, [recordId, includeCompleted]);

  useEffect(() => {
    mounted.current = true;
    void reload();
    const unsubscribe = dataService.subscribe('task', () => {
      void reload();
    });
    return () => {
      mounted.current = false;
      unsubscribe();
    };
  }, [reload]);

  const runMutation = useCallback(
    async (call: () => Promise<{ success: boolean; error?: string }>) => {
      try {
        const result = await call();
        if (!result.success) {
          setMutationError(result.error ?? 'Task update failed');
          return false;
        }
        setMutationError(null);
        await reload();
        return true;
      } catch (err) {
        setMutationError(err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [reload]
  );

  const toggleComplete = useCallback(
    (task: Task) =>
      runMutation(() =>
        taskClient.update({
          id: task.id,
          patch: { completed: task.completedAt === null },
        })
      ),
    [runMutation]
  );

  const remove = useCallback(
    (id: string) => runMutation(() => taskClient.delete({ id })),
    [runMutation]
  );

  return {
    tasks,
    loading,
    error,
    mutationError,
    reload,
    toggleComplete,
    remove,
  };
}
