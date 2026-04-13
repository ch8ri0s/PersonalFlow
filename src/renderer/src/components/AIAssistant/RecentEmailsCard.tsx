// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Mail, Loader2 } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { Card, CardHeader, CardTitle, CardContent } from '../../ui';

export interface EmailSnippet {
  id: string;
  subject: string;
  from: string;
  date: string;
}

interface RecentEmailsCardProps {
  emails: EmailSnippet[];
  loading: boolean;
  error: string | null;
}

/**
 * Format a "From" header into a display name.
 * "John Doe <john@example.com>" -> "John Doe"
 */
function formatFrom(from: string): string {
  const match = from.match(/^"?([^"<]+)"?\s*</);
  return match ? match[1].trim() : from;
}

/**
 * Format a date string for display (short relative-ish).
 */
function formatDate(dateStr: string, yesterdayLabel?: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffDays === 0) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    if (diffDays === 1)
      return yesterdayLabel ?? d.toLocaleDateString([], { weekday: 'short' });
    if (diffDays < 7) return d.toLocaleDateString([], { weekday: 'short' });
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch {
    return dateStr;
  }
}

const RecentEmailsCard: React.FC<RecentEmailsCardProps> = ({
  emails,
  loading,
  error,
}) => {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Mail className="h-4 w-4" aria-hidden="true" />
          {t('aiPanel.recentEmails', { count: emails.length })}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-4">
            <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden="true" />
            <span className="text-sm text-muted-foreground">
              {t('aiPanel.loadingEmails')}
            </span>
          </div>
        ) : error ? (
          <div className="text-center py-3">
            <p className="text-sm text-error-600 dark:text-error-300">
              {error}
            </p>
          </div>
        ) : emails.length > 0 ? (
          <div className="space-y-1">
            {emails.map((email) => (
              <div
                key={email.id}
                className="py-2 border-b border-border last:border-b-0"
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-foreground truncate flex-1 mr-2">
                    {formatFrom(email.from)}
                  </p>
                  <span className="text-[11px] text-muted-foreground shrink-0">
                    {formatDate(email.date, t('aiPanel.yesterday'))}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground truncate mt-0.5">
                  {email.subject}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-4">
            <Mail
              className="h-6 w-6 text-muted-foreground mx-auto mb-2"
              aria-hidden="true"
            />
            <p className="text-sm text-muted-foreground">
              {t('aiPanel.noRecentEmails')}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default RecentEmailsCard;
