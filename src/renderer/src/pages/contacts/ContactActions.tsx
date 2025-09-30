/**
 * ContactActions - Action buttons for the Contacts page
 * Handles add, import, export actions
 */

import React from 'react';
import { Plus, Download, Upload, ChevronDown } from 'lucide-react';
import { Button } from '../../ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../ui';
import { useTranslation } from '../../hooks/useTranslation';

interface ContactActionsProps {
  onAddContact: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
  disabled?: boolean;
}

export const ContactActions: React.FC<ContactActionsProps> = ({
  onAddContact,
  onExport,
  onImport,
  disabled = false,
}) => {
  const { tContacts, tCommon } = useTranslation();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onImport(file);
      // Reset input
      event.target.value = '';
    }
  };

  return (
    <div className="flex items-center gap-2">
      <Button
        onClick={onAddContact}
        disabled={disabled}
        variant="default"
        size="sm"
        className="flex items-center gap-2"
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
          >
            {tCommon('actions')}
            <ChevronDown className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={handleImportClick}>
            <Upload className="mr-2 h-4 w-4" />
            {tContacts('importContacts')}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onExport}>
            <Download className="mr-2 h-4 w-4" />
            {tContacts('exportContacts')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.json"
        onChange={handleFileChange}
        style={{ display: 'none' }}
        aria-label="Import contacts file"
      />
    </div>
  );
};
