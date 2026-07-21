// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Link } from 'react-router-dom';
import { Users } from 'lucide-react';
import {
  Card,
  CardContent,
  CardHeader,
  Avatar,
  AvatarFallback,
} from '../../ui';
import { useCoworkersAtCompany } from './useCoworkersAtCompany';

interface CoworkersCardProps {
  /** The contact this card is shown for — excluded from its own coworkers list. */
  contactId: string;
  /** The company to look up coworkers at. */
  companyId: string;
  companyName?: string | null;
  t: (key: string, options?: Record<string, unknown>) => string;
}

function getInitials(name: string): string {
  const parts = name.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return (name[0] || '?').toUpperCase();
}

/**
 * CoworkersCard — "who else works here" for the contact's current company.
 * Uses the Story 56.2 contactsAtCompany point-in-time query so it needs no
 * new backend work; this is the quick "select a contact → see coworkers"
 * affordance requested alongside the graph-view Work Relationships fix.
 */
export const CoworkersCard: React.FC<CoworkersCardProps> = ({
  contactId,
  companyId,
  companyName,
  t,
}) => {
  const { coworkers, loading, error } = useCoworkersAtCompany(
    companyId,
    contactId
  );

  return (
    <Card data-testid="coworkers-card">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-lg font-semibold">
            {companyName
              ? t('contacts.coworkersAt', { company: companyName })
              : t('contacts.coworkers')}
          </h2>
        </div>
      </CardHeader>
      <CardContent>
        {loading && (
          <p
            className="text-sm text-muted-foreground"
            data-testid="coworkers-loading"
          >
            {t('contacts.coworkersLoading')}
          </p>
        )}

        {!loading && error && (
          <p className="text-sm text-destructive" data-testid="coworkers-error">
            {error}
          </p>
        )}

        {!loading && !error && coworkers.length === 0 && (
          <p
            className="text-sm text-muted-foreground"
            data-testid="coworkers-empty"
          >
            {t('contacts.noCoworkers')}
          </p>
        )}

        {!loading && !error && coworkers.length > 0 && (
          <ul className="space-y-2" data-testid="coworkers-list">
            {coworkers.map((c) => (
              <li key={c.relationId}>
                <Link
                  to={`/contacts/${c.contactId}`}
                  className="flex items-center gap-3 p-2 rounded-lg hover:bg-accent/50 transition-colors"
                  data-testid={`coworker-item-${c.contactId}`}
                >
                  <Avatar className="h-9 w-9 flex-shrink-0">
                    <AvatarFallback className="bg-primary/10 text-primary text-xs">
                      {getInitials(c.contactName || '?')}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col min-w-0">
                    <span className="font-medium text-sm truncate">
                      {c.contactName || t('contacts.unnamedContact')}
                    </span>
                    {c.jobTitle && (
                      <span className="text-xs text-muted-foreground truncate">
                        {c.jobTitle}
                      </span>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
};

export default CoworkersCard;
