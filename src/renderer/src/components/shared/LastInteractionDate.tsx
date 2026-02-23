// SPDX-License-Identifier: EUPL-1.2
/**
 * LastInteractionDate Component (Story 3-4)
 *
 * Displays when the user last interacted with a contact.
 * Shows relative time (e.g., "2 days ago") with a tooltip showing the full date.
 * Also shows the type of interaction (Note, Meeting, Call) with an appropriate icon.
 */

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Calendar, MessageSquare, Phone, Video } from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../../ui/Tooltip';
import { formatRelativeTime, formatShortDate } from '../../utils/dateFormatters';
import type { LastInteraction } from '../../hooks/domain/useLastInteraction';

export interface LastInteractionDateProps {
  /** Last interaction data from useLastInteraction hook or contact detail */
  lastInteraction: LastInteraction | null | undefined;
  /** Show interaction type icon */
  showIcon?: boolean;
  /** Show interaction type label */
  showType?: boolean;
  /** Compact mode for table cells */
  compact?: boolean;
  /** Additional CSS classes */
  className?: string;
}

/**
 * Get icon component for interaction type
 */
function getInteractionIcon(type: LastInteraction['type']) {
  switch (type) {
    case 'Note':
      return MessageSquare;
    case 'Meeting':
      return Video;
    case 'Call':
      return Phone;
    default:
      return Calendar;
  }
}

/**
 * Get i18n key for interaction type
 */
function getInteractionTypeKey(type: LastInteraction['type']): string {
  switch (type) {
    case 'Note':
      return 'common.note';
    case 'Meeting':
      return 'contacts.meeting';
    case 'Call':
      return 'contacts.call';
    default:
      return 'contacts.interaction';
  }
}

/**
 * LastInteractionDate - Shows relative time of last interaction with contact
 *
 * @example
 * ```tsx
 * // Basic usage
 * <LastInteractionDate lastInteraction={contact.lastInteraction} />
 *
 * // With icon and type
 * <LastInteractionDate
 *   lastInteraction={lastInteraction}
 *   showIcon
 *   showType
 * />
 *
 * // Compact mode for tables
 * <LastInteractionDate lastInteraction={data} compact />
 * ```
 */
export const LastInteractionDate = ({
  lastInteraction,
  showIcon = true,
  showType = false,
  compact = false,
  className,
}: LastInteractionDateProps) => {
  const { t } = useTranslation();

  const { relativeTime, fullDate, interactionLabel } = useMemo(() => {
    if (!lastInteraction?.date) {
      return {
        relativeTime: null,
        fullDate: null,
        interactionLabel: null,
      };
    }

    return {
      relativeTime: formatRelativeTime(lastInteraction.date),
      fullDate: formatShortDate(lastInteraction.date),
      interactionLabel: lastInteraction.type
        ? t(getInteractionTypeKey(lastInteraction.type))
        : null,
    };
  }, [lastInteraction, t]);

  // No interaction recorded
  if (!lastInteraction?.date) {
    return (
      <span
        className={cn(
          'text-muted-foreground',
          compact ? 'text-xs' : 'text-sm',
          className
        )}
      >
        {t('contacts.noInteractions')}
      </span>
    );
  }

  const Icon = getInteractionIcon(lastInteraction.type);

  // Build tooltip content
  const tooltipContent = (
    <div className="space-y-1">
      <div className="font-medium">{fullDate}</div>
      {interactionLabel && (
        <div className="text-xs text-muted-foreground">
          {t('companies.lastInteraction')}: {interactionLabel}
        </div>
      )}
      {lastInteraction.summary && (
        <div className="text-xs text-muted-foreground truncate max-w-[200px]">
          {lastInteraction.summary}
        </div>
      )}
    </div>
  );

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className={cn(
              'inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors cursor-default',
              compact ? 'text-xs' : 'text-sm',
              className
            )}
            aria-label={t('contacts.lastInteractionTooltip')}
          >
            {showIcon && (
              <Icon
                className={cn(
                  'flex-shrink-0',
                  compact ? 'h-3 w-3' : 'h-4 w-4'
                )}
                aria-hidden="true"
              />
            )}
            <span>{relativeTime}</span>
            {showType && interactionLabel && (
              <span className="text-muted-foreground/70">
                ({interactionLabel})
              </span>
            )}
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" align="start">
          {tooltipContent}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

export default LastInteractionDate;
