// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 56.2 (AC5) — minimal point-in-time employment read. A date input drives
 * `employerAsOf`, proving the query round-trips to the renderer. This is the
 * minimal date-driven affordance the story scopes; a full time-scrubber is out
 * of scope.
 */
import React, { useId } from 'react';
import { Calendar } from 'lucide-react';
import { useEmployerAsOf } from './useEmployerAsOf';

interface EmploymentAsOfLookupProps {
  contactId: string;
  t: (key: string) => string;
}

export const EmploymentAsOfLookup: React.FC<EmploymentAsOfLookupProps> = ({
  contactId,
  t,
}) => {
  const { data, loading, error, asOfDate, lookup } = useEmployerAsOf(contactId);
  const inputId = useId();

  return (
    <div className="mt-4 pt-4 border-t" data-testid="employment-asof">
      <label
        htmlFor={inputId}
        className="text-xs font-medium text-muted-foreground flex items-center gap-1"
      >
        <Calendar className="h-3 w-3" aria-hidden="true" />
        {t('contacts.asOfDateLabel')}
      </label>
      <input
        id={inputId}
        type="date"
        className="mt-1 block text-sm rounded-md border bg-background px-2 py-1"
        aria-label={t('contacts.asOfDateLabel')}
        onChange={(e) => void lookup(e.target.value)}
        data-testid="employment-asof-input"
      />
      <div
        className="mt-2 text-sm"
        aria-live="polite"
        data-testid="employment-asof-result"
      >
        {loading && (
          <span className="text-muted-foreground">
            {t('contacts.asOfLoading')}
          </span>
        )}
        {!loading && error && <span className="text-destructive">{error}</span>}
        {!loading && !error && asOfDate && data?.length === 0 && (
          <span className="text-muted-foreground">
            {t('contacts.asOfNoEmployer')}
          </span>
        )}
        {!loading && !error && data && data.length > 0 && (
          <ul className="space-y-1">
            {data.map((e) => (
              <li key={e.relationId} data-testid="employment-asof-item">
                <span className="font-medium">{e.companyName}</span>
                {e.jobTitle ? (
                  <span className="text-muted-foreground"> — {e.jobTitle}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
