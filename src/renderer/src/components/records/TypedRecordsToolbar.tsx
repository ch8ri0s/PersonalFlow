// SPDX-License-Identifier: EUPL-1.2
/**
 * Contacts-page toolbar for typed records (slice 1b): "New field", the
 * minimal filter builder and the save-view bar.
 */
import React from 'react';
import { Plus } from 'lucide-react';
import { Button } from '../../ui';
import { useTranslation } from '../../hooks';
import { CreateAttributeModal } from './CreateAttributeModal';
import { RecordFilterBar } from './RecordFilterBar';
import { SavedViewBar } from './SavedViewBar';
import type { TypedRecordsState } from './useTypedRecords';

export const TypedRecordsToolbar: React.FC<{ records: TypedRecordsState }> = ({
  records,
}) => {
  const { t } = useTranslation();
  return (
    <section
      className="mb-3 space-y-2 rounded-md border border-border p-3"
      data-testid="typed-records-toolbar"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SavedViewBar records={records} />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => records.setCreateOpen(true)}
        >
          <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
          {t('records.newField')}
        </Button>
      </div>
      <RecordFilterBar records={records} />
      {records.attributesError && (
        <p role="alert" className="text-sm text-destructive">
          {t('records.loadFailed', { error: records.attributesError })}
        </p>
      )}
      <CreateAttributeModal
        open={records.createOpen}
        onOpenChange={records.setCreateOpen}
        onCreated={() => void records.reloadAttributes()}
      />
    </section>
  );
};
