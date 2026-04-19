// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { UserPlus, Users } from 'lucide-react';
import { Button, Card, CardContent, CardHeader } from '../../../ui';
import { EmptyState } from '../../ui/EmptyState';
import { CompanyContactRow } from './CompanyContactRow';
import type { ContactWithEmployment } from '../../../hooks/domain/useCompanyDetail';

interface CompanyContactsTabProps {
  contacts: ContactWithEmployment[];
  currentContacts: ContactWithEmployment[];
  formerContacts: ContactWithEmployment[];
  totalCurrent: number;
  totalFormer: number;
  onAddContact: () => void;
  onContactClick: (contactId: string) => void;
}

export const CompanyContactsTab: React.FC<CompanyContactsTabProps> = ({
  contacts,
  currentContacts,
  formerContacts,
  totalCurrent,
  totalFormer,
  onAddContact,
  onContactClick,
}) => {
  const { t } = useTranslation();

  return (
    <Card data-testid="company-contacts-card">
      <CardHeader className="flex flex-row items-center justify-between">
        <h2 className="text-lg font-semibold" id="contacts-heading">
          {t('companies.contactsTab')}
        </h2>
        <Button
          size="sm"
          onClick={onAddContact}
          aria-label={t('accessibility.addNewContact')}
          data-testid="company-add-contact-button"
        >
          <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('contacts.addContact')}
        </Button>
      </CardHeader>
      <CardContent>
        {contacts.length > 0 ? (
          <div
            className="space-y-4"
            aria-labelledby="contacts-heading"
            data-testid="company-contacts-list"
          >
            {currentContacts.length > 0 && (
              <div>
                <h3
                  className="text-sm font-medium text-muted-foreground mb-2"
                  data-testid="current-employees-heading"
                >
                  {t('companies.currentEmployees', 'Current Employees')} -{' '}
                  {totalCurrent}
                </h3>
                <ul className="space-y-2 list-none p-0 m-0">
                  {currentContacts.map((contact) => (
                    <CompanyContactRow
                      key={contact.id}
                      contact={contact}
                      variant="current"
                      onContactClick={onContactClick}
                    />
                  ))}
                </ul>
              </div>
            )}

            {formerContacts.length > 0 && (
              <div className={currentContacts.length > 0 ? 'mt-4' : ''}>
                <h3
                  className="text-sm font-medium text-muted-foreground mb-2"
                  data-testid="former-employees-heading"
                >
                  {t('companies.formerEmployees', 'Former Employees')} -{' '}
                  {totalFormer}
                </h3>
                <ul className="space-y-2 list-none p-0 m-0">
                  {formerContacts.map((contact) => (
                    <CompanyContactRow
                      key={contact.id}
                      contact={contact}
                      variant="former"
                      onContactClick={onContactClick}
                    />
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <EmptyState
            icon={Users}
            title={t('companies.noContactsYet')}
            description={t('companies.noContactsDescription')}
            action={{
              label: t('companies.addFirstContact'),
              onClick: onAddContact,
              icon: UserPlus,
            }}
            size="md"
            data-testid="company-no-contacts-empty-state"
          />
        )}
      </CardContent>
    </Card>
  );
};
