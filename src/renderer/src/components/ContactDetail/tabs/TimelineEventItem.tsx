// SPDX-License-Identifier: EUPL-1.2
/**
 * One row of the Activity tab timeline (Story 11-3): a kind icon, a one-line
 * description and the date. Note rows expand in place to the note's full
 * text, taken from the notes the contact page already loaded.
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays,
  GitMerge,
  Mail,
  PencilLine,
  StickyNote,
  type LucideIcon,
} from 'lucide-react';

import { Badge } from '../../../ui';
import type {
  TimelineEvent,
  TimelineKind,
} from '../../../ipc/operations/timelineOperations';

type Translate = (key: string, options?: Record<string, unknown>) => string;

const KIND_ICONS: Record<TimelineKind, LucideIcon> = {
  interaction: Mail,
  meeting: CalendarDays,
  note: StickyNote,
  field_update: PencilLine,
  merge: GitMerge,
};

const KNOWN_INTERACTION_TYPES = new Set(['email', 'meeting']);

export interface TimelineNote {
  id: string;
  content: string;
}

function formatValue(value: unknown, t: Translate): string {
  if (value === null || value === undefined || value === '') {
    return t('contacts.activity.emptyValue');
  }
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

/** The one-line description of an event; exported for the tab's tests. */
export function describeEvent(event: TimelineEvent, t: Translate): string {
  switch (event.kind) {
    case 'interaction': {
      const type = event.data.interactionType;
      return KNOWN_INTERACTION_TYPES.has(type)
        ? t(`contacts.activity.interaction.${type}`)
        : t('contacts.activity.interaction.other', { type });
    }
    case 'meeting':
      return event.data.title
        ? t('contacts.activity.meeting', { title: event.data.title })
        : t('contacts.activity.meetingUntitled');
    case 'note':
      return event.data.title
        ? t('contacts.activity.note', { title: event.data.title })
        : t('contacts.activity.noteUntitled');
    case 'field_update':
      return t('contacts.activity.fieldUpdate', {
        field: event.data.field ?? t('contacts.activity.unknownField'),
        from: formatValue(event.data.oldValue, t),
        to: formatValue(event.data.newValue, t),
      });
    case 'merge':
      return event.data.sourceEntityNames.length > 0
        ? t('contacts.activity.merge', {
            count: event.data.mergedCount,
            names: event.data.sourceEntityNames.join(', '),
          })
        : t('contacts.activity.mergeUnnamed', {
            count: event.data.mergedCount,
          });
  }
}

function statusBadge(event: TimelineEvent, t: Translate): string | null {
  if (event.kind === 'meeting' && event.data.isCancelled) {
    return t('contacts.activity.cancelled');
  }
  if (event.kind === 'merge' && event.data.isUndone) {
    return t('contacts.activity.undone');
  }
  return null;
}

export const TimelineEventItem: React.FC<{
  event: TimelineEvent;
  notesById: ReadonlyMap<string, TimelineNote>;
}> = ({ event, notesById }) => {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const Icon = KIND_ICONS[event.kind];
  const description = describeEvent(event, t);
  const badge = statusBadge(event, t);
  const date = new Date(event.occurredAt).toLocaleDateString(i18n.language, {
    dateStyle: 'medium',
  });
  const note =
    event.kind === 'note' ? notesById.get(event.data.noteId) : undefined;

  return (
    <li
      className="flex gap-3 py-2"
      data-testid={`timeline-event-${event.kind}`}
    >
      <Icon
        className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {event.kind === 'note' ? (
            <button
              type="button"
              className="text-left text-sm font-medium hover:underline focus-visible:outline focus-visible:outline-2"
              aria-expanded={expanded}
              onClick={() => setExpanded((open) => !open)}
            >
              {description}
            </button>
          ) : (
            <span className="text-sm">{description}</span>
          )}
          {badge && <Badge variant="outline">{badge}</Badge>}
        </div>
        <time
          className="text-xs text-muted-foreground"
          dateTime={event.occurredAt}
        >
          {date}
        </time>
        {expanded && (
          <p className="mt-2 whitespace-pre-wrap text-sm">
            {note ? note.content : t('contacts.activity.noteUnavailable')}
          </p>
        )}
      </div>
    </li>
  );
};
