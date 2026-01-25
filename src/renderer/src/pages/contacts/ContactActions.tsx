/**
 * ContactActions - Action buttons for the Contacts page
 * Handles add, import, export actions
 */

import React from 'react';
import { Plus, Download, Upload, ChevronDown } from 'lucide-react';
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
  onAddContact: () => void;
  onExport: () => void;
  onImport?: (file: File) => void; // Made optional since we're using navigate
  disabled?: boolean;
}

export const ContactActions: React.FC<ContactActionsProps> = ({
  onAddContact,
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
      <Button
        onClick={onAddContact}
        disabled={disabled}
        variant="default"
        size="sm"
        className="flex items-center gap-2"
        data-testid="contact-actions-add-button"
      >
        <Plus className="h-4 w-4" />
        {tContacts('addContact')}
      </Button>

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
