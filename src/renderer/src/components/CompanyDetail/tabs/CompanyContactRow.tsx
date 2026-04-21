// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Mail, Phone } from 'lucide-react';
import { Badge } from '../../../ui';
import { cn } from '../../../utils/cn';
import {
  getContactDisplayName,
  getContactInitials,
} from '../../../utils/contactUtils';
import type { ContactWithEmployment } from '../../../hooks/domain/useCompanyDetail';

interface CompanyContactRowProps {
  contact: ContactWithEmployment;
  variant: 'current' | 'former';
  onContactClick: (contactId: string) => void;
}

const buildAriaLabel = (
  name: string,
  title: string,
  isCurrent: boolean,
  hasEmail: boolean,
  hasPhone: boolean
): string => {
  const role = isCurrent ? 'current employee' : 'former employee';
  const channels = [hasEmail && 'has email', hasPhone && 'has phone']
    .filter(Boolean)
    .join(', ');
  const parts = [name, title, role];
  if (channels) {
    parts.push(channels);
  }
  return parts.join(', ');
};

export const CompanyContactRow: React.FC<CompanyContactRowProps> = ({
  contact,
  variant,
  onContactClick,
}) => {
  const { t } = useTranslation();
  const isCurrent = variant === 'current';
  const contactName = getContactDisplayName(contact);
  const positionTitle = contact.position || contact.employment?.title;
  const contactTitle = positionTitle || t('contacts.noTitle');
  const ariaLabel = buildAriaLabel(
    contactName,
    contactTitle,
    isCurrent,
    Boolean(contact.email),
    Boolean(contact.phone)
  );

  return (
    <li>
      <button
        type="button"
        aria-label={ariaLabel}
        className={cn(
          'flex items-center justify-between w-full p-3 rounded-lg border bg-transparent text-left hover:bg-accent cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
          !isCurrent && 'opacity-70'
        )}
        onClick={() => onContactClick(contact.id)}
        data-testid={`company-contact-${variant}-${contact.id}`}
      >
        <div className="flex items-center space-x-3">
          <div
            className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center"
            aria-hidden="true"
          >
            <span className="text-sm font-semibold">
              {getContactInitials(contact)}
            </span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="font-medium">{contactName}</p>
              <Badge
                variant={isCurrent ? 'default' : 'secondary'}
                className="text-xs"
              >
                {isCurrent
                  ? t('companies.current', 'Current')
                  : t('companies.former', 'Former')}
              </Badge>
            </div>
            {positionTitle && (
              <p className="text-sm text-muted-foreground">{positionTitle}</p>
            )}
          </div>
        </div>
        <div
          className="flex items-center space-x-2 text-muted-foreground"
          aria-hidden="true"
        >
          {contact.email && <Mail className="h-4 w-4" />}
          {contact.phone && <Phone className="h-4 w-4" />}
        </div>
      </button>
    </li>
  );
};
