// SPDX-License-Identifier: EUPL-1.2
/**
 * TaskComposerDialog (M9) — the `t` quick-create dialog, mounted once by the
 * shell. Content, a due date with a live parse preview, and linked contacts /
 * companies. Open state and preselected records live in the UI store so the
 * shortcut, the Tasks page and a record's Tasks tab share one dialog.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '../../ui';
import { taskClient } from '../../ipc/clients';
import { useToast } from '../../hooks/app/useToast';
import {
  useRecordLabels,
  type RecordLabel,
} from '../../hooks/domain/useRecordLabels';
import { useUIStore } from '../../stores/uiStore';
import { formatDueLabel } from '../../utils/taskDue';
import { RecordPicker } from './RecordPicker';
import { useDueParse } from './useDueParse';

const ComposerForm: React.FC<{
  initialRecordIds: string[];
  onClose: () => void;
}> = ({ initialRecordIds, onClose }) => {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [content, setContent] = useState('');
  const [dueText, setDueText] = useState('');
  const [recordIds, setRecordIds] = useState(initialRecordIds);
  const [picked, setPicked] = useState<Map<string, RecordLabel>>(new Map());
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);

  const fetched = useRecordLabels(recordIds);
  const due = useDueParse(dueText);

  const selected = useMemo(
    () =>
      recordIds.map(
        (id) =>
          picked.get(id) ??
          fetched.get(id) ?? { id, name: '', kind: 'contact' as const }
      ),
    [recordIds, picked, fetched]
  );

  const canSubmit =
    content.trim().length > 0 &&
    !submitting &&
    (due.status === 'empty' || due.status === 'ok');

  const handleAdd = useCallback((label: RecordLabel) => {
    setPicked((prev) => new Map(prev).set(label.id, label));
    setRecordIds((prev) =>
      prev.includes(label.id) ? prev : [...prev, label.id]
    );
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setFailed(false);
    try {
      const result = await taskClient.create({
        content: content.trim(),
        ...(due.status === 'ok'
          ? { dueAt: due.parsed.dueAt, dueHasTime: due.parsed.dueHasTime }
          : {}),
        recordIds,
      });
      if (result.success) {
        toast.success(t('tasks.composer.created'));
        onClose();
        return;
      }
      setFailed(true);
    } catch {
      setFailed(true);
    }
    setSubmitting(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="task-content">{t('tasks.composer.content')}</Label>
        <Input
          id="task-content"
          value={content}
          onChange={(event) => setContent(event.target.value)}
          placeholder={t('tasks.composer.contentPlaceholder')}
          maxLength={2000}
          autoComplete="off"
          autoFocus
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="task-due">{t('tasks.composer.due')}</Label>
        <Input
          id="task-due"
          value={dueText}
          onChange={(event) => setDueText(event.target.value)}
          placeholder={t('tasks.composer.duePlaceholder')}
          aria-describedby="task-due-hint"
          autoComplete="off"
        />
        <p id="task-due-hint" className="text-xs text-muted-foreground">
          {due.status === 'ok'
            ? t('tasks.composer.duePreview', {
                date: formatDueLabel(
                  {
                    dueAt: due.parsed.dueAt,
                    dueHasTime: due.parsed.dueHasTime,
                  },
                  {
                    now: Date.now(),
                    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    locale: i18n.language,
                    t,
                  }
                ),
              })
            : due.status === 'invalid'
              ? t('tasks.composer.dueUnrecognized')
              : t('tasks.composer.dueHint')}
        </p>
      </div>

      <RecordPicker
        selected={selected}
        onAdd={handleAdd}
        onRemove={(id) => setRecordIds((prev) => prev.filter((r) => r !== id))}
      />

      {failed && (
        <p role="alert" className="text-sm text-error-600">
          {t('tasks.composer.createFailed')}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t('tasks.composer.cancel')}
        </Button>
        <Button type="submit" disabled={!canSubmit}>
          {submitting
            ? t('tasks.composer.creating')
            : t('tasks.composer.create')}
        </Button>
      </DialogFooter>
    </form>
  );
};

export const TaskComposerDialog: React.FC = () => {
  const { t } = useTranslation();
  const open = useUIStore((state) => state.taskComposer.open);
  const recordIds = useUIStore((state) => state.taskComposer.recordIds);
  const close = useUIStore((state) => state.closeTaskComposer);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent data-testid="task-composer">
        <DialogHeader>
          <DialogTitle>{t('tasks.composer.title')}</DialogTitle>
          <DialogDescription>
            {t('tasks.composer.description')}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted per opening, so a closed draft is never shown again. */}
        <ComposerForm initialRecordIds={recordIds} onClose={close} />
      </DialogContent>
    </Dialog>
  );
};

export default TaskComposerDialog;
