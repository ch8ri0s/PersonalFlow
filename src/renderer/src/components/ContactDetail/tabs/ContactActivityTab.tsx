// SPDX-License-Identifier: EUPL-1.2
/**
 * Activity tab on the contact page (Story 11-3, replica S14).
 *
 * One newest-first timeline of emails/calendar interactions, meetings, notes,
 * field changes and merges, grouped under month markers, with a toggle per
 * kind and "Load more" paging over `kg:timeline:get`.
 */
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../../ui';
import { cn } from '../../../utils/cn';
import {
  TIMELINE_KINDS,
  type TimelineEvent,
  type TimelineKind,
} from '../../../ipc/operations/timelineOperations';
import { useRecordTimeline } from '../../../hooks/domain/useRecordTimeline';
import { TimelineEventItem, type TimelineNote } from './TimelineEventItem';

export interface ContactActivityTabProps {
  contactId: string;
  /** Fetch only once the tab is opened. */
  isActive: boolean;
  /** Notes the page already loaded; note events expand to their content. */
  notes: readonly TimelineNote[];
}

interface MonthGroup {
  key: string;
  label: string;
  events: TimelineEvent[];
}

function groupByMonth(events: TimelineEvent[], locale: string): MonthGroup[] {
  const format = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
  });
  const groups: MonthGroup[] = [];
  for (const event of events) {
    const date = new Date(event.occurredAt);
    const key = `${date.getFullYear()}-${date.getMonth()}`;
    const last = groups.at(-1);
    if (last?.key === key) last.events.push(event);
    else groups.push({ key, label: format.format(date), events: [event] });
  }
  return groups;
}

export const ContactActivityTab: React.FC<ContactActivityTabProps> = ({
  contactId,
  isActive,
  notes,
}) => {
  const { t, i18n } = useTranslation();
  const [selected, setSelected] = useState<ReadonlySet<TimelineKind>>(
    () => new Set(TIMELINE_KINDS)
  );
  const kinds = useMemo(
    () => TIMELINE_KINDS.filter((kind) => selected.has(kind)),
    [selected]
  );
  const timeline = useRecordTimeline({
    entityId: contactId,
    kinds,
    enabled: isActive,
  });
  const notesById = useMemo(
    () => new Map(notes.map((note) => [note.id, note])),
    [notes]
  );
  const groups = useMemo(
    () => groupByMonth(timeline.events, i18n.language),
    [timeline.events, i18n.language]
  );

  const toggle = (kind: TimelineKind) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });

  let body: React.ReactNode;
  if (kinds.length === 0) {
    body = (
      <p className="text-sm text-muted-foreground">
        {t('contacts.activity.noKindsSelected')}
      </p>
    );
  } else if (timeline.status === 'error') {
    body = (
      <p role="alert" className="text-sm text-destructive">
        {t('contacts.activity.loadError')}
      </p>
    );
  } else if (timeline.status !== 'ready') {
    body = (
      <p className="text-sm text-muted-foreground">
        {t('contacts.activity.loading')}
      </p>
    );
  } else if (groups.length === 0) {
    body = (
      <p className="text-sm text-muted-foreground">
        {t('contacts.activity.empty')}
      </p>
    );
  } else {
    body = (
      <ol className="space-y-4" data-testid="contact-activity-timeline">
        {groups.map((group) => (
          <li key={group.key}>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {group.label}
            </h3>
            <ul className="divide-y divide-border">
              {group.events.map((event) => (
                <TimelineEventItem
                  key={`${event.kind}:${event.id}`}
                  event={event}
                  notesById={notesById}
                />
              ))}
            </ul>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <div className="space-y-4" data-testid="contact-activity">
      <fieldset
        aria-label={t('contacts.activity.filterLabel')}
        className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0"
      >
        {TIMELINE_KINDS.map((kind) => (
          <Button
            key={kind}
            type="button"
            size="sm"
            variant="outline"
            aria-pressed={selected.has(kind)}
            className={cn(selected.has(kind) && 'border-primary text-primary')}
            onClick={() => toggle(kind)}
          >
            {t(`contacts.activity.kinds.${kind}`)}
          </Button>
        ))}
      </fieldset>
      {body}
      {kinds.length > 0 &&
        timeline.status === 'ready' &&
        timeline.nextCursor && (
          <Button
            type="button"
            variant="outline"
            onClick={timeline.loadMore}
            disabled={timeline.isLoadingMore}
          >
            {timeline.isLoadingMore
              ? t('contacts.activity.loadingMore')
              : t('contacts.activity.loadMore')}
          </Button>
        )}
    </div>
  );
};
