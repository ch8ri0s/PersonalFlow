// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { MoreHorizontal, Users, Eye } from 'lucide-react';

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '../../../ui';
import type { DisplayCompany } from '../normalizeCompany';

interface ActionsCellProps {
  company: DisplayCompany;
  onNavigate: (companyId: string) => void;
  onViewContacts: (company: { id: string; name: string }) => void;
}

export const ActionsCell: React.FC<ActionsCellProps> = ({
  company,
  onNavigate,
  onViewContacts,
}) => (
  <div className="flex justify-end py-2">
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="h-8 w-8 p-0"
          data-testid={`virtualized-companies-table-actions-${company.id}`}
          aria-label={`Actions for ${company.name}`}
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only">Open menu</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>Actions</DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() => onNavigate(company.id)}
          className="cursor-pointer"
          data-testid={`virtualized-companies-table-view-${company.id}`}
        >
          <Eye className="h-4 w-4 mr-2" aria-hidden="true" />
          View Details
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => onViewContacts({ id: company.id, name: company.name })}
          className="cursor-pointer"
          data-testid={`virtualized-companies-table-view-contacts-${company.id}`}
        >
          <Users className="h-4 w-4 mr-2" aria-hidden="true" />
          View Contacts ({company.contact_count})
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
);
