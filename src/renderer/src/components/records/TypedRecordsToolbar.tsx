// SPDX-License-Identifier: EUPL-1.2
/**
 * Contacts-page toolbar for typed records (slice 1b): "New field", the
 * minimal filter builder and the save-view bar.
 *
 * The builder and the view bar sit behind a disclosure so an unfiltered list
 * keeps its height; they start open as soon as a filter or a view is active.
 */
import React, { useId, useState } from 'react';
import { ChevronDown, ChevronRight, Plus } from 'lucide-react';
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
  const panelId = useId();
  const activeCount = records.conditions.length;
  const hasActive = activeCount > 0 || records.activeViewId !== null;
  // null = follow the filter state; a click pins the user's choice.
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? hasActive;
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section
      className="mb-3 space-y-2 rounded-md border border-border px-3 py-2"
      data-testid="typed-records-toolbar"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setUserOpen(!open)}
          data-testid="typed-records-toolbar-toggle"
        >
          <Chevron className="mr-1 h-4 w-4" aria-hidden="true" />
          {t('records.toolbar.toggle')}
          {activeCount > 0 && (
            <span className="ml-2 text-xs text-muted-foreground">
              {t('records.toolbar.activeCount', { count: activeCount })}
            </span>
          )}
        </Button>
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
      <div id={panelId} hidden={!open} className="space-y-2 pb-1">
        {open && (
          <>
            <SavedViewBar records={records} />
            <RecordFilterBar records={records} />
          </>
        )}
      </div>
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
