// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Calendar, Loader2 } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { Card, CardHeader, CardTitle, CardContent } from '../../ui';

export interface CalendarEventPreview {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
}

interface UpcomingEventsCardProps {
  events: CalendarEventPreview[];
  loading: boolean;
  error: string | null;
}

/**
 * Format a calendar event time for display.
 */
function formatEventTime(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const isTomorrow = d.toDateString() === tomorrow.toDateString();

    const time = d.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    if (isToday) return `Today ${time}`;
    if (isTomorrow) return `Tomorrow ${time}`;
    return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${time}`;
  } catch {
    return dateStr;
  }
}

const UpcomingEventsCard: React.FC<UpcomingEventsCardProps> = ({
  events,
  loading,
  error,
}) => {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Calendar className="h-4 w-4" aria-hidden="true" />
          {t('aiPanel.upcomingEvents', { count: events.length })}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-4">
            <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden="true" />
            <span className="text-sm text-muted-foreground">
              {t('aiPanel.loadingEvents')}
            </span>
          </div>
        ) : error ? (
          <div className="text-center py-3">
            <p className="text-sm text-warning-600 dark:text-warning-400">
              {error}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {t('aiPanel.calendarReconnectHint')}
            </p>
          </div>
        ) : events.length > 0 ? (
          <div className="space-y-1">
            {events.map((event) => (
              <div
                key={event.id}
                className="py-2 border-b border-border last:border-b-0"
              >
                <p className="text-sm font-medium text-foreground truncate">
                  {event.summary}
                </p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-[11px] text-muted-foreground">
                    {formatEventTime(event.start)}
                  </span>
                  {event.location && (
                    <span className="text-[11px] text-muted-foreground truncate">
                      · {event.location}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-4">
            <Calendar
              className="h-6 w-6 text-muted-foreground mx-auto mb-2"
              aria-hidden="true"
            />
            <p className="text-sm text-muted-foreground">
              {t('aiPanel.noUpcomingEvents')}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default UpcomingEventsCard;
