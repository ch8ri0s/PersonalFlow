import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { 
  MoreHorizontal, 
  User, 
  Loader2, 
  AlertCircle, 
  ChevronDown, 
  Search,
  Check,
  Plus,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  X
} from 'lucide-react';
import { createColumnHelper, ColumnDef } from '@tanstack/react-table';
import { cn } from '../utils/cn';

import { Contact, ContactUpdateResponse } from '../types/contacts';
import { Avatar, AvatarFallback } from './ui/avatar';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Alert, AlertDescription } from './ui/alert';
import { Badge } from './ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel
} from './ui/dropdown-menu';

interface ContactTableProps {
  contacts: Contact[];
  isLoading: boolean;
  error?: string | null;
  onUpdateContact?: (id: string, data: Partial<Contact>) => Promise<ContactUpdateResponse>;
  onRetry?: () => void;
}

interface EditableCellProps {
  value: string;
  row: { index: number; original: Contact };
  column: { id: string };
  updateData: (id: string, field: string, value: string) => void;
}

const EditableCell: React.FC<EditableCellProps> = ({ 
  value: initialValue, 
  row: { original },
  column: { id },
  updateData
}) => {
  const [value, setValue] = useState(initialValue || '');
  const [isEditing, setIsEditing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  
  // Update value if initialValue changes from parent
  useEffect(() => {
    setValue(initialValue || '');
  }, [initialValue]);

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setValue(e.target.value);
    setSaveError(null);
  };

  const onBlur = () => {
    if (!isSubmitting && isEditing) {
      setIsEditing(false);
      if (value !== initialValue) {
        handleUpdate();
      }
    }
  };

  const handleUpdate = async () => {
    if (value.trim() === '') {
      setSaveError('Value cannot be empty');
      return;
    }

    setIsSubmitting(true);
    setSaveError(null);
    
    try {
      window.api.log('debug', `Updating ${id} for contact ${original.id} to "${value}"`);
      
      await updateData(original.id, id, value);
      setIsEditing(false);
      window.api.log('debug', `Successfully updated ${id}`);
    } catch (error) {
      console.error(`Error updating ${id}:`, error);
      window.api.log('error', `Error updating ${id}: ${error instanceof Error ? error.message : String(error)}`);
      
      // Show error and revert to original value
      setSaveError(error instanceof Error ? error.message : 'Failed to save');
      setValue(initialValue || '');
      setIsEditing(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (value !== initialValue) {
        handleUpdate();
      } else {
        setIsEditing(false);
      }
    } else if (e.key === 'Escape') {
      setIsEditing(false);
      setValue(initialValue || '');
      setSaveError(null);
    }
  };

  return (
    <div className="relative w-full">
      {isEditing ? (
        <div>
          <Input 
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
            className={`h-7 w-full py-0 text-xs dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700 ${saveError ? 'border-red-300 focus:ring-red-200 dark:border-red-800 dark:focus:ring-red-900' : 'border-brand-300 focus:ring-brand-200 dark:border-brand-700 dark:focus:ring-brand-800'}`}
            autoFocus
            disabled={isSubmitting}
          />
          {saveError && (
            <div className="absolute left-0 -bottom-6 z-10 bg-red-50 text-red-600 text-xs p-1 rounded shadow-sm border border-red-200">
              {saveError}
            </div>
          )}
          {isSubmitting && (
            <div className="absolute right-2 top-1">
              <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
            </div>
          )}
        </div>
      ) : (
        <div 
          className="py-1 px-0.5 rounded-sm hover:bg-gray-50 dark:hover:bg-gray-800 cursor-text w-full text-sm text-gray-600 dark:text-gray-400"
          onDoubleClick={() => setIsEditing(true)}
        >
          <span className="text-sm">{value || '-'}</span>
        </div>
      )}
    </div>
  );
};

const ContactTable: React.FC<ContactTableProps> = ({
  contacts,
  isLoading,
  error,
  onUpdateContact,
  onRetry,
}): JSX.Element => {
  const [searchValue, setSearchValue] = useState('');
  const [sortField, setSortField] = useState<string>('last_name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);
  const [columnCalculations, setColumnCalculations] = useState<Record<string, string>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [contactsPerPage, setContactsPerPage] = useState(20); // Default value
  
  // Load saved preferences on mount
  useEffect(() => {
    const loadPreferences = async () => {
      try {
        const settings = await window.api.getSettings();
        if (settings) {
          // Load sorting preferences
          if (settings.contactTableSort) {
            setSortField(settings.contactTableSort.field || 'last_name');
            setSortDirection(settings.contactTableSort.direction || 'asc');
          }
          // Load column calculations
          if (settings.contactTableCalculations) {
            setColumnCalculations(settings.contactTableCalculations);
          }
          // Load contacts per page setting
          if (settings.contactsPerPage) {
            setContactsPerPage(settings.contactsPerPage);
          }
        }
      } catch (error) {
        console.error('Error loading table preferences:', error);
      }
    };
    loadPreferences();
  }, []);

  // Save preferences when they change
  useEffect(() => {
    const savePreferences = async () => {
      try {
        const settings = await window.api.getSettings();
        await window.api.saveSettings({
          ...settings,
          contactTableSort: {
            field: sortField,
            direction: sortDirection
          },
          contactTableCalculations: columnCalculations,
          contactsPerPage
        });
      } catch (error) {
        console.error('Error saving table preferences:', error);
      }
    };
    savePreferences();
  }, [sortField, sortDirection, columnCalculations, contactsPerPage]);

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchValue, selectedTags, selectedCompanies, contactsPerPage]);

  // Get unique tags and companies for filters
  const uniqueTags = useMemo(() => {
    const tags = new Set<string>();
    contacts.forEach(contact => {
      if (contact.tags) {
        contact.tags.forEach(tag => {
          if (tag) tags.add(tag);
        });
      }
    });
    return Array.from(tags).sort();
  }, [contacts]);

  const uniqueCompanies = useMemo(() => {
    const companies = new Set<string>();
    contacts.forEach(contact => {
      if (contact.company) companies.add(contact.company);
    });
    return Array.from(companies).sort();
  }, [contacts]);

  // Filter contacts based on search query and filters
  const filteredContacts = useMemo(() => {
    return contacts.filter(contact => {
      // Text search
      const normalizedSearch = searchValue.toLowerCase().trim();
      const fullName = `${contact.first_name || ''} ${contact.last_name || ''}`.toLowerCase();
      const firstName = (contact.first_name || '').toLowerCase();
      const lastName = (contact.last_name || '').toLowerCase();
      const email = (contact.email || '').toLowerCase();
      const company = (contact.company || '').toLowerCase();
      const phone = (contact.phone || '').toLowerCase();
      
      const matchesSearch = !normalizedSearch || 
        fullName.includes(normalizedSearch) || 
        firstName.includes(normalizedSearch) ||
        lastName.includes(normalizedSearch) ||
        email.includes(normalizedSearch) || 
        company.includes(normalizedSearch) ||
        phone.includes(normalizedSearch);

      // Tag filter - now we know tags is always an array
      const matchesTags = selectedTags.length === 0 || 
        selectedTags.every(tag => contact.tags.includes(tag));

      // Company filter
      const matchesCompany = selectedCompanies.length === 0 ||
        (contact.company && selectedCompanies.includes(contact.company));

      return matchesSearch && matchesTags && matchesCompany;
    });
  }, [contacts, searchValue, selectedTags, selectedCompanies]);

  // Sort contacts
  const sortedContacts = useMemo(() => {
    if (!filteredContacts.length) return filteredContacts;
    
    return [...filteredContacts].sort((a, b) => {
      const aValue = a[sortField as keyof Contact] || '';
      const bValue = b[sortField as keyof Contact] || '';
      
      if (typeof aValue === 'string' && typeof bValue === 'string') {
        return sortDirection === 'asc' 
          ? aValue.localeCompare(bValue) 
          : bValue.localeCompare(aValue);
      }
      return 0;
    });
  }, [filteredContacts, sortField, sortDirection]);

  // Handle sort toggle
  const toggleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };
  
  // Handle selection toggling for a single row
  const toggleRowSelection = (contactId: string) => {
    setSelectedContactIds(prev => {
      // If already selected, remove it
      if (prev.includes(contactId)) {
        return prev.filter(id => id !== contactId);
      }
      // Otherwise add it
      return [...prev, contactId];
    });
  };
  
  // Handle "select all" checkbox
  const toggleSelectAll = () => {
    if (selectedContactIds.length === sortedContacts.length) {
      // If all are selected, deselect all
      setSelectedContactIds([]);
    } else {
      // Otherwise select all
      setSelectedContactIds(sortedContacts.map(contact => contact.id));
    }
  };
  
  // Handle bulk delete
  const handleBulkDelete = () => {
    // This would be implemented with your API
    window.api.log('info', `Bulk delete requested for ${selectedContactIds.length} contacts`);
    console.log('Delete contacts:', selectedContactIds);
    
    // Clear selection after action
    setSelectedContactIds([]);
  };

  // Handle update data
  const handleUpdateData = async (contactId: string, columnId: string, value: string) => {
    try {
      console.log(`Updating ${columnId} for contact ${contactId} to "${value}"`);
      
      // Only update if we have an update handler
      if (!onUpdateContact) {
        throw new Error('Update handler not available');
      }
      
      // Create update data object with the field being changed
      const data: Partial<Contact> = {
        [columnId]: value,
        updated_at: Date.now()
      };
      
      console.log('Sending update data:', data);
      
      // Attempt the update
      const result = await onUpdateContact(contactId, data);
      
      if (!result.success) {
        throw new Error(result.error || 'Update failed');
      }
      
      console.log(`Successfully updated ${columnId} for contact ${contactId}`);
      
      // Update local state if needed
      // This may be handled by parent component re-fetching data
      
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error(`Error updating ${columnId}:`, errorMessage);
      window.api.log('error', `Error updating contact: ${errorMessage}`);
      throw error; // Re-throw to let EditableCell handle the error state
    }
  };

  const getCalculationValue = (columnId: string): string => {
    const calculation = columnCalculations[columnId];
    if (!calculation) return '';

    switch (calculation) {
      case 'countEmpty':
        return `${sortedContacts.filter(contact => !contact[columnId as keyof Contact]).length} empty`;
      case 'countFilled':
        return `${sortedContacts.filter(contact => !!contact[columnId as keyof Contact]).length} filled`;
      case 'none':
      default:
        return '';
    }
  };

  const handleCalculationChange = (columnId: string, calculationType: string) => {
    setColumnCalculations(prev => ({
      ...prev,
      [columnId]: calculationType
    }));
  };

  // Get paginated contacts
  const paginatedContacts = useMemo(() => {
    const startIndex = (currentPage - 1) * contactsPerPage;
    const endIndex = startIndex + contactsPerPage;
    return sortedContacts.slice(startIndex, endIndex);
  }, [sortedContacts, currentPage, contactsPerPage]);

  const totalPages = Math.ceil(sortedContacts.length / contactsPerPage);

  const handlePageChange = (page: number) => {
    setCurrentPage(Math.min(Math.max(1, page), totalPages));
  };

  // Render loading, error or empty states
  const renderTableContent = () => {
    if (isLoading) {
      return (
        <div className="flex flex-col items-center justify-center py-12 space-y-4">
          <Loader2 className="h-10 w-10 animate-spin text-brand-600 dark:text-brand-400" />
          <p className="text-gray-500 dark:text-gray-400 text-sm">Loading contacts...</p>
        </div>
      );
    }

    if (error) {
      return (
        <div className="py-8 px-4">
          <Alert variant="destructive" className="mb-4 dark:bg-red-900/20 dark:text-red-200 dark:border-red-800">
            <AlertCircle className="h-4 w-4 mr-2" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
          {onRetry && (
            <div className="flex justify-center mt-4">
              <Button onClick={onRetry} variant="outline" className="border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300">
                <Loader2 className="mr-2 h-4 w-4" />
                Retry
              </Button>
            </div>
          )}
        </div>
      );
    }

    if (contacts.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-12 space-y-4">
          <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
            <User className="h-8 w-8 text-gray-400 dark:text-gray-500" />
          </div>
          <p className="text-gray-500 dark:text-gray-400 text-sm">No contacts found</p>
          <Button 
            onClick={() => window.location.reload()} 
            variant="outline"
            className="mt-2 border-gray-200 dark:border-gray-700 text-sm dark:text-gray-300 dark:hover:bg-gray-800"
          >
            Refresh
          </Button>
        </div>
      );
    }

    if (sortedContacts.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-12 space-y-4">
          <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
            <Search className="h-8 w-8 text-gray-400 dark:text-gray-500" />
          </div>
          <p className="text-gray-500 dark:text-gray-400 text-sm">No contacts match your search</p>
          <Button 
            onClick={() => setSearchValue('')} 
            variant="outline"
            className="mt-2 border-gray-200 dark:border-gray-700 text-sm dark:text-gray-300 dark:hover:bg-gray-800"
          >
            Clear search
          </Button>
        </div>
      );
    }

    return (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead className="bg-gray-50 dark:bg-gray-800">
            <tr>
              <th className="w-10 py-3 px-4 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider border-b border-gray-200 dark:border-gray-700">
                <div className="flex items-center">
                  <input 
                    type="checkbox" 
                    className="h-4 w-4 text-brand-600 dark:text-brand-500 rounded border-gray-300 dark:border-gray-700 focus:ring-brand-500 dark:focus:ring-brand-400"
                    checked={selectedContactIds.length === sortedContacts.length && sortedContacts.length > 0}
                    onChange={toggleSelectAll}
                  />
                </div>
              </th>
              <th className="py-3 px-4 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider border-b border-gray-200 dark:border-gray-700">
                Person
              </th>
              <th 
                className="py-3 px-4 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider border-b border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700"
                onClick={() => toggleSort('last_name')}
              >
                <div className="flex items-center">
                  <span>Name › Last</span>
                  {sortField === 'last_name' && (
                    <span className="ml-1">
                      {sortDirection === 'asc' ? '↑' : '↓'}
                    </span>
                  )}
                </div>
              </th>
              <th 
                className="py-3 px-4 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider border-b border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700"
                onClick={() => toggleSort('first_name')}
              >
                <div className="flex items-center">
                  <span>Name › First</span>
                  {sortField === 'first_name' && (
                    <span className="ml-1">
                      {sortDirection === 'asc' ? '↑' : '↓'}
                    </span>
                  )}
                </div>
              </th>
              <th 
                className="py-3 px-4 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider border-b border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700"
                onClick={() => toggleSort('email')}
              >
                <div className="flex items-center">
                  <span>Email</span>
                  {sortField === 'email' && (
                    <span className="ml-1">
                      {sortDirection === 'asc' ? '↑' : '↓'}
                    </span>
                  )}
                </div>
              </th>
              <th 
                className="py-3 px-4 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider border-b border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700"
                onClick={() => toggleSort('phone')}
              >
                <div className="flex items-center">
                  <span>Phone</span>
                  {sortField === 'phone' && (
                    <span className="ml-1">
                      {sortDirection === 'asc' ? '↑' : '↓'}
                    </span>
                  )}
                </div>
              </th>
              <th 
                className="py-3 px-4 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider border-b border-gray-200 dark:border-gray-700 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700"
                onClick={() => toggleSort('company')}
              >
                <div className="flex items-center">
                  <span>Company</span>
                  {sortField === 'company' && (
                    <span className="ml-1">
                      {sortDirection === 'asc' ? '↑' : '↓'}
                    </span>
                  )}
                </div>
              </th>
              <th className="py-3 px-4 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider border-b border-gray-200 dark:border-gray-700">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-700">
            {paginatedContacts.map((contact, idx) => (
              <tr 
                key={contact.id} 
                className={`hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors ${selectedContactIds.includes(contact.id) ? 'bg-blue-50 dark:bg-blue-900/20' : ''}`}
              >
                <td className="py-3 px-4">
                  <div className="flex items-center">
                    <input 
                      type="checkbox" 
                      className="h-4 w-4 text-brand-600 rounded border-gray-300 focus:ring-brand-500"
                      checked={selectedContactIds.includes(contact.id)}
                      onChange={() => toggleRowSelection(contact.id)}
                    />
                  </div>
                </td>
                <td className="py-3 px-4">
                  <div className="flex items-center">
                    <Avatar className="h-8 w-8 rounded-full mr-3 bg-brand-50 dark:bg-brand-900/30">
                      <AvatarFallback className="bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-brand-400 font-medium">
                        {(contact.first_name?.[0] || '') + (contact.last_name?.[0] || '')}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex flex-col">
                      <Link 
                        to={`/contacts/${contact.id}`} 
                        className="text-sm font-medium text-gray-900 dark:text-white hover:text-brand-600 dark:hover:text-brand-400"
                      >
                        {contact.first_name} {contact.last_name}
                      </Link>
                      {contact.tags && contact.tags.length > 0 && (
                        <div className="flex gap-1 mt-1">
                          {contact.tags?.map(tag => (
                            <Badge key={tag} variant="outline" className="text-xs">
                              {tag}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </td>
                <td className="py-3 px-4">
                  <EditableCell 
                    value={contact.last_name || ''}
                    row={{ index: idx, original: contact }}
                    column={{ id: 'last_name' }}
                    updateData={handleUpdateData}
                  />
                </td>
                <td className="py-3 px-4">
                  <EditableCell 
                    value={contact.first_name || ''}
                    row={{ index: idx, original: contact }}
                    column={{ id: 'first_name' }}
                    updateData={handleUpdateData}
                  />
                </td>
                <td className="py-3 px-4">
                  <EditableCell 
                    value={contact.email || ''}
                    row={{ index: idx, original: contact }}
                    column={{ id: 'email' }}
                    updateData={handleUpdateData}
                  />
                </td>
                <td className="py-3 px-4">
                  <EditableCell 
                    value={contact.phone || ''}
                    row={{ index: idx, original: contact }}
                    column={{ id: 'phone' }}
                    updateData={handleUpdateData}
                  />
                </td>
                <td className="py-3 px-4">
                  <EditableCell 
                    value={contact.company || ''}
                    row={{ index: idx, original: contact }}
                    column={{ id: 'company' }}
                    updateData={handleUpdateData}
                  />
                </td>
                <td className="py-3 px-4 text-right">
                  <Button variant="ghost" size="sm" asChild className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300">
                    <Link to={`/contacts/${contact.id}`}>
                      <MoreHorizontal className="h-4 w-4" />
                    </Link>
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-gray-50 dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700">
            <tr>
              <td className="py-3 px-4"></td>
              <td className="py-3 px-4">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{sortedContacts.length} total</span>
              </td>
              <td className="py-3 px-4">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      className="text-xs text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/20 p-1 w-full justify-start"
                    >
                      {getCalculationValue('last_name') ? (
                        <span>{getCalculationValue('last_name')}</span>
                      ) : (
                        <>
                          <Plus className="h-3 w-3 mr-1" />
                          <span>Add calculation</span>
                        </>
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-40">
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('last_name', 'none')}
                      className="text-xs"
                    >
                      {columnCalculations['last_name'] === 'none' && <Check className="h-3 w-3 mr-1" />}
                      None
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('last_name', 'countEmpty')}
                      className="text-xs"
                    >
                      {columnCalculations['last_name'] === 'countEmpty' && <Check className="h-3 w-3 mr-1" />}
                      Count empty
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('last_name', 'countFilled')}
                      className="text-xs"
                    >
                      {columnCalculations['last_name'] === 'countFilled' && <Check className="h-3 w-3 mr-1" />}
                      Count filled
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </td>
              <td className="py-3 px-4">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      className="text-xs text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/20 p-1 w-full justify-start"
                    >
                      {getCalculationValue('first_name') ? (
                        <span>{getCalculationValue('first_name')}</span>
                      ) : (
                        <>
                          <Plus className="h-3 w-3 mr-1" />
                          <span>Add calculation</span>
                        </>
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-40">
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('first_name', 'none')}
                      className="text-xs"
                    >
                      {columnCalculations['first_name'] === 'none' && <Check className="h-3 w-3 mr-1" />}
                      None
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('first_name', 'countEmpty')}
                      className="text-xs"
                    >
                      {columnCalculations['first_name'] === 'countEmpty' && <Check className="h-3 w-3 mr-1" />}
                      Count empty
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('first_name', 'countFilled')}
                      className="text-xs"
                    >
                      {columnCalculations['first_name'] === 'countFilled' && <Check className="h-3 w-3 mr-1" />}
                      Count filled
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </td>
              <td className="py-3 px-4">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      className="text-xs text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/20 p-1 w-full justify-start"
                    >
                      {getCalculationValue('email') ? (
                        <span>{getCalculationValue('email')}</span>
                      ) : (
                        <>
                          <Plus className="h-3 w-3 mr-1" />
                          <span>Add calculation</span>
                        </>
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-40">
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('email', 'none')}
                      className="text-xs"
                    >
                      {columnCalculations['email'] === 'none' && <Check className="h-3 w-3 mr-1" />}
                      None
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('email', 'countEmpty')}
                      className="text-xs"
                    >
                      {columnCalculations['email'] === 'countEmpty' && <Check className="h-3 w-3 mr-1" />}
                      Count empty
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('email', 'countFilled')}
                      className="text-xs"
                    >
                      {columnCalculations['email'] === 'countFilled' && <Check className="h-3 w-3 mr-1" />}
                      Count filled
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </td>
              <td className="py-3 px-4">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      className="text-xs text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/20 p-1 w-full justify-start"
                    >
                      {getCalculationValue('phone') ? (
                        <span>{getCalculationValue('phone')}</span>
                      ) : (
                        <>
                          <Plus className="h-3 w-3 mr-1" />
                          <span>Add calculation</span>
                        </>
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-40">
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('phone', 'none')}
                      className="text-xs"
                    >
                      {columnCalculations['phone'] === 'none' && <Check className="h-3 w-3 mr-1" />}
                      None
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('phone', 'countEmpty')}
                      className="text-xs"
                    >
                      {columnCalculations['phone'] === 'countEmpty' && <Check className="h-3 w-3 mr-1" />}
                      Count empty
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('phone', 'countFilled')}
                      className="text-xs"
                    >
                      {columnCalculations['phone'] === 'countFilled' && <Check className="h-3 w-3 mr-1" />}
                      Count filled
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </td>
              <td className="py-3 px-4">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      className="text-xs text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/20 p-1 w-full justify-start"
                    >
                      {getCalculationValue('company') ? (
                        <span>{getCalculationValue('company')}</span>
                      ) : (
                        <>
                          <Plus className="h-3 w-3 mr-1" />
                          <span>Add calculation</span>
                        </>
                      )}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-40">
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('company', 'none')}
                      className="text-xs"
                    >
                      {columnCalculations['company'] === 'none' && <Check className="h-3 w-3 mr-1" />}
                      None
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('company', 'countEmpty')}
                      className="text-xs"
                    >
                      {columnCalculations['company'] === 'countEmpty' && <Check className="h-3 w-3 mr-1" />}
                      Count empty
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('company', 'countFilled')}
                      className="text-xs"
                    >
                      {columnCalculations['company'] === 'countFilled' && <Check className="h-3 w-3 mr-1" />}
                      Count filled
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  // Add pagination controls after the table
  const renderPagination = () => {
    if (sortedContacts.length <= contactsPerPage) return null;

    return (
      <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700">
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-700 dark:text-gray-300">
            Showing {((currentPage - 1) * contactsPerPage) + 1} to {Math.min(currentPage * contactsPerPage, sortedContacts.length)} of {sortedContacts.length}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="text-xs">
                {contactsPerPage} per page
                <ChevronDown className="ml-1 h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {[10, 20, 50, 100].map(size => (
                <DropdownMenuItem
                  key={size}
                  onClick={() => setContactsPerPage(size)}
                  className="text-xs"
                >
                  {size} contacts
                  {contactsPerPage === size && <Check className="h-3 w-3 ml-2" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => handlePageChange(currentPage - 1)}
            disabled={currentPage === 1}
            className="text-xs"
          >
            Previous
          </Button>
          <div className="flex items-center gap-1">
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter(page => {
                // Show first page, last page, current page, and pages around current
                return page === 1 || 
                       page === totalPages || 
                       Math.abs(page - currentPage) <= 1;
              })
              .map((page, index, array) => (
                <React.Fragment key={page}>
                  {index > 0 && array[index - 1] !== page - 1 && (
                    <span className="text-gray-400 dark:text-gray-600">...</span>
                  )}
                  <Button
                    variant={currentPage === page ? "default" : "outline"}
                    size="sm"
                    onClick={() => handlePageChange(page)}
                    className="text-xs w-8 h-8 p-0"
                  >
                    {page}
                  </Button>
                </React.Fragment>
              ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => handlePageChange(currentPage + 1)}
            disabled={currentPage === totalPages}
            className="text-xs"
          >
            Next
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className="bg-white dark:bg-gray-900 px-4 py-3 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between">
          <div className="relative flex-grow max-w-md">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-4 w-4 text-gray-400 dark:text-gray-500" />
            </div>
            <Input
              type="text"
              placeholder="Search contacts..."
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              className="pl-10 h-9 text-sm border-gray-300 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />
          </div>
          <div className="ml-4 flex items-center gap-2">
            {/* Tags Filter */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className={cn(
                  "text-xs border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 dark:bg-gray-800",
                  selectedTags.length > 0 && "bg-brand-50 text-brand-600 border-brand-200 dark:bg-brand-900/20 dark:border-brand-800"
                )}>
                  Tags {selectedTags.length > 0 && `(${selectedTags.length})`}
                  <ChevronDown className="ml-1 h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 dark:bg-gray-800 dark:border-gray-700">
                <DropdownMenuLabel className="text-xs text-gray-500 dark:text-gray-400">
                  Filter by tags
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {uniqueTags.map(tag => (
                  <DropdownMenuItem
                    key={tag}
                    onClick={() => setSelectedTags(prev => 
                      prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]
                    )}
                    className="text-xs flex items-center justify-between dark:text-gray-300 dark:hover:bg-gray-700"
                  >
                    {tag}
                    {selectedTags.includes(tag) && <Check className="h-3 w-3" />}
                  </DropdownMenuItem>
                ))}
                {selectedTags.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => setSelectedTags([])}
                      className="text-xs text-red-600 dark:text-red-400"
                    >
                      Clear tags filter
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Companies Filter */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className={cn(
                  "text-xs border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 dark:bg-gray-800",
                  selectedCompanies.length > 0 && "bg-brand-50 text-brand-600 border-brand-200 dark:bg-brand-900/20 dark:border-brand-800"
                )}>
                  Companies {selectedCompanies.length > 0 && `(${selectedCompanies.length})`}
                  <ChevronDown className="ml-1 h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 dark:bg-gray-800 dark:border-gray-700">
                <DropdownMenuLabel className="text-xs text-gray-500 dark:text-gray-400">
                  Filter by company
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {uniqueCompanies.map(company => (
                  <DropdownMenuItem
                    key={company}
                    onClick={() => setSelectedCompanies(prev => 
                      prev.includes(company) ? prev.filter(c => c !== company) : [...prev, company]
                    )}
                    className="text-xs flex items-center justify-between dark:text-gray-300 dark:hover:bg-gray-700"
                  >
                    {company}
                    {selectedCompanies.includes(company) && <Check className="h-3 w-3" />}
                  </DropdownMenuItem>
                ))}
                {selectedCompanies.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => setSelectedCompanies([])}
                      className="text-xs text-red-600 dark:text-red-400"
                    >
                      Clear company filter
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {sortedContacts.length} {sortedContacts.length === 1 ? 'contact' : 'contacts'}
            {(searchValue || selectedTags.length > 0 || selectedCompanies.length > 0) && 
              ` matching filters`}
          </p>
          {(selectedTags.length > 0 || selectedCompanies.length > 0) && (
            <div className="flex items-center gap-2">
              {selectedTags.map(tag => (
                <Badge key={tag} variant="outline" className="text-xs gap-1">
                  {tag}
                  <X 
                    className="h-3 w-3 cursor-pointer" 
                    onClick={() => setSelectedTags(prev => prev.filter(t => t !== tag))}
                  />
                </Badge>
              ))}
              {selectedCompanies.map(company => (
                <Badge key={company} variant="outline" className="text-xs gap-1">
                  {company}
                  <X 
                    className="h-3 w-3 cursor-pointer" 
                    onClick={() => setSelectedCompanies(prev => prev.filter(c => c !== company))}
                  />
                </Badge>
              ))}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedTags([]);
                  setSelectedCompanies([]);
                }}
                className="text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
              >
                Clear all filters
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Table content */}
      {renderTableContent()}
      
      {/* Pagination */}
      {renderPagination()}
      
      {/* Selection modal */}
      {selectedContactIds.length > 0 && (
        <div 
          className="fixed bottom-4 left-1/2 transform -translate-x-1/2 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 z-50 p-3 flex items-center justify-between"
          style={{ width: '320px' }}
        >
          <div className="text-sm font-medium text-gray-900 dark:text-gray-100">
            {selectedContactIds.length} selected
          </div>
          <div className="flex items-center space-x-2">
            <Button 
              onClick={handleBulkDelete}
              variant="destructive"
              size="sm"
              className="h-8 text-xs dark:bg-red-800 dark:hover:bg-red-700"
            >
              <AlertCircle className="h-3.5 w-3.5 mr-1" />
              Delete
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 p-0 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-700"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ContactTable;
