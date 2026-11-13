// SPDX-License-Identifier: EUPL-1.2
/**
 * Clock, zone and locale a task list renders its due labels with (M9), plus
 * the record names for the tasks shown.
 */
import { useTranslation } from 'react-i18next';
import {
  useRecordLabels,
  type RecordLabel,
} from '../../hooks/domain/useRecordLabels';
import type { Task } from '../../ipc/operations/taskOperations';

export interface TaskDisplay {
  now: number;
  tz: string;
  locale: string;
  labels: Map<string, RecordLabel>;
}

export function useTaskDisplay(tasks: Task[]): TaskDisplay {
  const { i18n } = useTranslation();
  const labels = useRecordLabels(tasks.flatMap((task) => task.recordIds));
  return {
    now: Date.now(),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    locale: i18n.language,
    labels,
  };
}
