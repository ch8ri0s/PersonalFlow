// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Users } from 'lucide-react';

import { Button, SimpleTooltip } from '../../../ui';
import type { DisplayCompany } from '../normalizeCompany';

interface ContactCountCellProps {
  company: DisplayCompany;
  onViewContacts: (company: { id: string; name: string }) => void;
}

export const ContactCountCell: React.FC<ContactCountCellProps> = ({
  company,
  onViewContacts,
}) => {
  const count = company.contact_count || 0;
  return (
    <div className="py-2">
      <SimpleTooltip
        content={`${count} contact${count !== 1 ? 's' : ''} from this company`}
      >
        <Button
          variant="ghost"
          size="sm"
          className="h-8 px-3 text-action-primary hover:text-action-primary/80 hover:bg-action-accent/50 dark:hover:bg-action-primary/20"
          onClick={() => onViewContacts({ id: company.id, name: company.name })}
          data-testid={`virtualized-companies-table-contacts-${company.id}`}
          aria-label={`View ${count} contact${count !== 1 ? 's' : ''} from ${company.name}`}
        >
          <Users className="h-4 w-4 mr-1" aria-hidden="true" />
          <span>{count}</span>
          <span className="sr-only">{` contact${count !== 1 ? 's' : ''}`}</span>
        </Button>
      </SimpleTooltip>
    </div>
  );
};
