// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { MoreHorizontal, Users, Eye, Trash2 } from 'lucide-react';

import { useTranslation } from '../../../hooks';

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
  onDelete?: (company: DisplayCompany) => void;
}

export const ActionsCell: React.FC<ActionsCellProps> = ({
  company,
  onNavigate,
  onViewContacts,
  onDelete,
}) => {
  const { tCompanies } = useTranslation();
  return (
    <div className="flex justify-end py-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className="h-8 w-8 p-0"
            data-testid={`virtualized-companies-table-actions-${company.id}`}
            aria-label={tCompanies('actionsFor', { name: company.name })}
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">{tCompanies('openMenu')}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuLabel>
            {tCompanies('actionsMenuLabel')}
          </DropdownMenuLabel>
          <DropdownMenuItem
            onClick={() => onNavigate(company.id)}
            className="cursor-pointer"
            data-testid={`virtualized-companies-table-view-${company.id}`}
          >
            <Eye className="h-4 w-4 mr-2" aria-hidden="true" />
            {tCompanies('viewDetails')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() =>
              onViewContacts({ id: company.id, name: company.name })
            }
            className="cursor-pointer"
            data-testid={`virtualized-companies-table-view-contacts-${company.id}`}
          >
            <Users className="h-4 w-4 mr-2" aria-hidden="true" />
            {tCompanies('viewContactsCount', { count: company.contact_count })}
          </DropdownMenuItem>
          {onDelete && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => onDelete(company)}
                className="cursor-pointer text-destructive focus:text-destructive"
                data-testid={`virtualized-companies-table-delete-${company.id}`}
              >
                <Trash2 className="h-4 w-4 mr-2" aria-hidden="true" />
                {tCompanies('deleteCompany')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
