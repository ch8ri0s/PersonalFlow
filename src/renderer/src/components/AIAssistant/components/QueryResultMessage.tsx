// SPDX-License-Identifier: EUPL-1.2
/**
 * QueryResultMessage - Renders NL query results as a structured list
 *
 * Displays entity cards with name + type for each result returned by
 * NLQueryService. No confirmation needed (reads are safe).
 *
 * Part of Story 38-4: Enhanced LLM Modes + NL Queries
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Search, User, Building2, StickyNote, Tag } from 'lucide-react';
import type { QueryResultData } from '../hooks/useChatMessages';

interface QueryResultMessageProps {
  data: QueryResultData;
}

const ENTITY_ICONS: Record<string, React.ElementType> = {
  Contact: User,
  Company: Building2,
  Note: StickyNote,
  Tag: Tag,
};

export const QueryResultMessage: React.FC<QueryResultMessageProps> = ({
  data,
}) => {
  const { t } = useTranslation();

  if (!data.results || data.results.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card p-3 max-w-xs lg:max-w-md shadow-sm">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Search className="w-4 h-4" />
          <span className="text-sm">
            {t('chat.query.noResults', {
              defaultValue: 'No contacts found matching your query.',
            })}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-card p-3 max-w-xs lg:max-w-md shadow-sm">
      {/* Header */}
      <div className="flex items-center gap-2 mb-2">
        <Search className="w-4 h-4 text-action-primary" />
        <span className="text-sm font-medium text-foreground">
          {t('chat.query.title', { defaultValue: 'Query Results' })}
        </span>
        <span className="text-xs text-muted-foreground ml-auto">
          {/* P-47: i18next picks chat.query.resultCount_one or _other
              based on `count`. Both locale files provide both forms. */}
          {t('chat.query.resultCount', {
            defaultValue: '{{count}} results found',
            count: data.total,
          })}
        </span>
      </div>

      {/* Results list — P-45: items have no click handler so they must
          not be tab-focusable (previously `tabIndex={0}` trapped keyboard
          users on inert rows). Remove when/if we add a click-to-navigate
          behaviour; convert to <button> rather than re-adding tabIndex. */}
      <ul
        className="space-y-1"
        role="list"
        aria-label={t('chat.query.title', { defaultValue: 'Query Results' })}
      >
        {data.results.map((item) => {
          const IconComponent = ENTITY_ICONS[item.entityType] || User;
          return (
            <li
              key={item.entityId}
              className="flex items-center gap-2 px-2 py-1.5 rounded-md text-sm"
              role="listitem"
            >
              <IconComponent className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
              {/* P-48: dir="auto" prevents RTL-override or mixed-script
                  LLM output from re-anchoring surrounding layout. */}
              <span className="text-foreground truncate" dir="auto">
                {item.name}
              </span>
              <span className="text-xs text-muted-foreground ml-auto flex-shrink-0">
                {t(`chat.query.entityType.${item.entityType}`, {
                  defaultValue: item.entityType,
                })}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
