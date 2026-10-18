// SPDX-License-Identifier: EUPL-1.2
/**
 * Save-view bar (typed records slice 1b; Attio S08-like): pick a saved
 * Contact view, save the current filter as a new named view, or save it
 * into the selected view. Views persist in `saved_views` (survive restart).
 */
import React, { useId, useState } from 'react';
import { Button, Input } from '../../ui';
import { useTranslation } from '../../hooks';
import { NATIVE_SELECT_CLASS } from './recordStyles';
import type { TypedRecordsState } from './useTypedRecords';

type SaveStatus = { kind: 'saved' } | { kind: 'failed'; error: string } | null;

export const SavedViewBar: React.FC<{ records: TypedRecordsState }> = ({
  records,
}) => {
  const { t } = useTranslation();
  const ids = useId();
  const [name, setName] = useState('');
  const [status, setStatus] = useState<SaveStatus>(null);

  const run = async (action: () => Promise<void>) => {
    setStatus(null);
    try {
      await action();
      setStatus({ kind: 'saved' });
    } catch (e) {
      setStatus({
        kind: 'failed',
        error: e instanceof Error ? e.message : String(e),
      });
    }
  };

  const saveAs = () =>
    run(async () => {
      await records.saveAs(name.trim());
      setName('');
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label={t('records.views.label')}
        className={NATIVE_SELECT_CLASS}
        value={records.activeViewId ?? ''}
        onChange={(e) => records.selectView(e.target.value)}
      >
        <option value="">{t('records.views.none')}</option>
        {records.views.map((view) => (
          <option key={view.id} value={view.id}>
            {view.name}
          </option>
        ))}
      </select>
      <label htmlFor={`${ids}-name`} className="sr-only">
        {t('records.views.name')}
      </label>
      <Input
        id={`${ids}-name`}
        className="h-9 w-40"
        placeholder={t('records.views.name')}
        maxLength={80}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={name.trim() === ''}
        onClick={() => void saveAs()}
      >
        {t('records.views.saveAs')}
      </Button>
      <Button
        type="button"
        size="sm"
        disabled={!records.activeViewId}
        onClick={() => void run(records.save)}
      >
        {t('records.views.save')}
      </Button>
      {status?.kind === 'saved' && (
        <span role="status" className="text-sm text-muted-foreground">
          {t('records.views.saved')}
        </span>
      )}
      {status?.kind === 'failed' && (
        <span role="alert" className="text-sm text-destructive">
          {t('records.views.failed', { error: status.error })}
        </span>
      )}
    </div>
  );
};
