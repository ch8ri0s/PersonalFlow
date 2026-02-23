// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactActions - Action buttons for the Contacts page
 * Handles add, import, export actions
 */

import React from 'react';
import { Download, Upload, ChevronDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../ui';
import { useTranslation } from '../../hooks';

interface ContactActionsProps {
  onExport: () => void;
  onImport?: (file: File) => void;
  disabled?: boolean;
}

export const ContactActions: React.FC<ContactActionsProps> = ({
  onExport,
  disabled = false,
}) => {
  const { tContacts, tCommon } = useTranslation();
  const navigate = useNavigate();

  const handleImportClick = () => {
    navigate('/import-contacts');
  };

  return (
    <div
      className="flex items-center gap-2"
      data-testid="contact-actions-container"
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            className="flex items-center gap-2"
            data-testid="contact-actions-menu-button"
          >
            {tCommon('actions')}
            <ChevronDown className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={handleImportClick}
            data-testid="contact-actions-import-item"
          >
            <Upload className="mr-2 h-4 w-4" />
            {tContacts('importContacts')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={onExport}
            data-testid="contact-actions-export-item"
          >
            <Download className="mr-2 h-4 w-4" />
            {tContacts('exportContacts')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
