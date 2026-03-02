// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { User } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../../ui';
import { formatDate } from '../utils/mergeModalHelpers';

interface ContactData {
  id: string;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  created_at: string;
}

interface MergeContactOverviewProps {
  contact: ContactData;
  isPrimary: boolean;
  tIntelligence: (key: string, params?: any) => string;
  tContacts: (key: string) => string;
}

export const MergeContactOverview: React.FC<MergeContactOverviewProps> = ({
  contact,
  isPrimary,
  tIntelligence,
  tContacts,
}) => {
  const testIdPrefix = isPrimary ? 'primary' : 'duplicate';

  return (
    <Card data-testid={`modal-duplicate-merge-${testIdPrefix}-card`}>
      <CardHeader data-testid={`modal-duplicate-merge-${testIdPrefix}-header`}>
        <CardTitle
          className="text-base flex items-center gap-2"
          data-testid={`modal-duplicate-merge-${testIdPrefix}-title`}
        >
          <User className="h-4 w-4" />
          {tIntelligence(isPrimary ? 'primaryContact' : 'duplicateContact')}
        </CardTitle>
      </CardHeader>
      <CardContent
        data-testid={`modal-duplicate-merge-${testIdPrefix}-content`}
      >
        <div className="space-y-2 text-sm">
          <div data-testid={`modal-duplicate-merge-${testIdPrefix}-name`}>
            <strong>{tContacts('firstName')}:</strong> {contact.name}
          </div>
          <div data-testid={`modal-duplicate-merge-${testIdPrefix}-email`}>
            <strong>{tContacts('email')}:</strong> {contact.email}
          </div>
          {contact.phone && (
            <div data-testid={`modal-duplicate-merge-${testIdPrefix}-phone`}>
              <strong>{tContacts('phone')}:</strong> {contact.phone}
            </div>
          )}
          {contact.company && (
            <div data-testid={`modal-duplicate-merge-${testIdPrefix}-company`}>
              <strong>{tContacts('company')}:</strong> {contact.company}
            </div>
          )}
          <div
            className="text-xs text-[var(--color-gray-500)] mt-2"
            data-testid={`modal-duplicate-merge-${testIdPrefix}-date`}
          >
            {tIntelligence('createdDate', {
              date: formatDate(contact.created_at),
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
