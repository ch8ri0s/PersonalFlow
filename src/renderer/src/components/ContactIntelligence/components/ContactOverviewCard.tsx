// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { User } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../../ui';
import { formatDate } from '../utils/duplicateMergeHelpers';

interface Contact {
  id: string;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  linkedin?: string;
  notes?: string;
  created_at: string;
  updated_at: string;
}

interface ContactOverviewCardProps {
  contact: Contact;
  title: string;
  tContacts: (key: string) => string;
  tIntelligence: (key: string, params?: any) => string;
  testIdPrefix: string;
}

const ContactOverviewCard: React.FC<ContactOverviewCardProps> = ({
  contact,
  title,
  tContacts,
  tIntelligence,
  testIdPrefix,
}) => {
  return (
    <Card data-testid={`${testIdPrefix}-card`}>
      <CardHeader data-testid={`${testIdPrefix}-header`}>
        <CardTitle
          className="text-base flex items-center gap-2"
          data-testid={`${testIdPrefix}-title`}
        >
          <User className="h-4 w-4" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent data-testid={`${testIdPrefix}-content`}>
        <div className="space-y-2 text-sm">
          <div data-testid={`${testIdPrefix}-name`}>
            <strong>{tContacts('firstName')}:</strong> {contact.name}
          </div>
          <div data-testid={`${testIdPrefix}-email`}>
            <strong>{tContacts('email')}:</strong> {contact.email}
          </div>
          {contact.phone && (
            <div data-testid={`${testIdPrefix}-phone`}>
              <strong>{tContacts('phone')}:</strong> {contact.phone}
            </div>
          )}
          {contact.company && (
            <div data-testid={`${testIdPrefix}-company`}>
              <strong>{tContacts('company')}:</strong> {contact.company}
            </div>
          )}
          <div
            className="text-xs text-[var(--color-gray-500)] mt-2"
            data-testid={`${testIdPrefix}-date`}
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

export default ContactOverviewCard;
