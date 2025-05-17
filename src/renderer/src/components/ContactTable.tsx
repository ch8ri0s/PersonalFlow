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
  Plus
} from 'lucide-react';
import { createColumnHelper, ColumnDef } from '@tanstack/react-table';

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
}) => {
  const [searchValue, setSearchValue] = useState('');
  const [sortField, setSortField] = useState<string>('last_name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  
  // State for column calculations
  const [columnCalculations, setColumnCalculations] = useState<{
    [key: string]: 'none' | 'countEmpty' | 'countFilled'
  }>({
    last_name: 'none',
    first_name: 'none',
    email: 'countEmpty', // Default to show "empty" count for email
    phone: 'none',
    company: 'none'
  });
  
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

  // Filter contacts based on search query
  const filteredContacts = useMemo(() => {
    if (!searchValue.trim()) return contacts;
    
    const normalizedSearch = searchValue.toLowerCase().trim();
    return contacts.filter(contact => {
      const fullName = `${contact.first_name || ''} ${contact.last_name || ''}`.toLowerCase();
      const firstName = (contact.first_name || '').toLowerCase();
      const lastName = (contact.last_name || '').toLowerCase();
      const email = (contact.email || '').toLowerCase();
      const company = (contact.company || '').toLowerCase();
      const phone = (contact.phone || '').toLowerCase();
      
      return fullName.includes(normalizedSearch) || 
             firstName.includes(normalizedSearch) ||
             lastName.includes(normalizedSearch) ||
             email.includes(normalizedSearch) || 
             company.includes(normalizedSearch) ||
             phone.includes(normalizedSearch);
    });
  }, [contacts, searchValue]);

  // Sort contacts based on sort field and direction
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
      
      // Fallback for non-string values (shouldn't happen for last_name/first_name)
      return 0;
    });
  }, [filteredContacts, sortField, sortDirection]);
  
  // Handle header click for sorting
  const handleSort = (field: string) => {
    if (sortField === field) {
      // Toggle direction if same field
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      // New field, default to ascending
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
  
  // Handle calculation type change
  const handleCalculationChange = (column: string, type: 'none' | 'countEmpty' | 'countFilled') => {
    setColumnCalculations(prev => ({
      ...prev,
      [column]: type
    }));
  };
  
  // Calculate values based on column and calculation type
  const getCalculationValue = (column: string): string | null => {
    const calculationType = columnCalculations[column];
    
    if (calculationType === 'none') {
      return null;
    }
    
    if (calculationType === 'countEmpty') {
      const count = contacts.filter(contact => !contact[column as keyof Contact]).length;
      return `${count} empty`;
    }
    
    if (calculationType === 'countFilled') {
      const count = contacts.filter(contact => Boolean(contact[column as keyof Contact])).length;
      return `${count} filled`;
    }
    
    return null;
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
                onClick={() => handleSort('last_name')}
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
                onClick={() => handleSort('first_name')}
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
                onClick={() => handleSort('email')}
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
                onClick={() => handleSort('phone')}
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
                onClick={() => handleSort('company')}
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
            {sortedContacts.map((contact, idx) => (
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
                      <EditableCell 
                        value={contact.description || ''}
                        row={{ index: idx, original: contact }}
                        column={{ id: 'description' }}
                        updateData={handleUpdateData}
                      />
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
                  {contact.company ? (
                    <Badge variant="outline" className="font-normal border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300">
                      {contact.company}
                    </Badge>
                  ) : (
                    <EditableCell 
                      value={''}
                      row={{ index: idx, original: contact }}
                      column={{ id: 'company' }}
                      updateData={handleUpdateData}
                    />
                  )}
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
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{contacts.length} count</span>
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
                  <DropdownMenuContent align="start" className="w-40 dark:bg-gray-800 dark:border-gray-700">
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('last_name', 'none')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                      {columnCalculations['last_name'] === 'none' && <Check className="h-3 w-3 mr-1" />}
                      None
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('last_name', 'countEmpty')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                      {columnCalculations['last_name'] === 'countEmpty' && <Check className="h-3 w-3 mr-1" />}
                      Count empty
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('last_name', 'countFilled')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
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
                  <DropdownMenuContent align="start" className="w-40 dark:bg-gray-800 dark:border-gray-700">
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('first_name', 'none')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                      {columnCalculations['first_name'] === 'none' && <Check className="h-3 w-3 mr-1" />}
                      None
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('first_name', 'countEmpty')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                      {columnCalculations['first_name'] === 'countEmpty' && <Check className="h-3 w-3 mr-1" />}
                      Count empty
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('first_name', 'countFilled')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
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
                  <DropdownMenuContent align="start" className="w-40 dark:bg-gray-800 dark:border-gray-700">
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('email', 'none')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                      {columnCalculations['email'] === 'none' && <Check className="h-3 w-3 mr-1" />}
                      None
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('email', 'countEmpty')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                      {columnCalculations['email'] === 'countEmpty' && <Check className="h-3 w-3 mr-1" />}
                      Count empty
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('email', 'countFilled')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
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
                  <DropdownMenuContent align="start" className="w-40 dark:bg-gray-800 dark:border-gray-700">
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('phone', 'none')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                      {columnCalculations['phone'] === 'none' && <Check className="h-3 w-3 mr-1" />}
                      None
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('phone', 'countEmpty')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                      {columnCalculations['phone'] === 'countEmpty' && <Check className="h-3 w-3 mr-1" />}
                      Count empty
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('phone', 'countFilled')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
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
                  <DropdownMenuContent align="start" className="w-40 dark:bg-gray-800 dark:border-gray-700">
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('company', 'none')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                      {columnCalculations['company'] === 'none' && <Check className="h-3 w-3 mr-1" />}
                      None
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('company', 'countEmpty')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                      {columnCalculations['company'] === 'countEmpty' && <Check className="h-3 w-3 mr-1" />}
                      Count empty
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => handleCalculationChange('company', 'countFilled')}
                      className="text-xs dark:text-gray-300 dark:hover:bg-gray-700"
                    >
                      {columnCalculations['company'] === 'countFilled' && <Check className="h-3 w-3 mr-1" />}
                      Count filled
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </td>
              <td className="py-3 px-4"></td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  return (
    <div>
      <div className="bg-white dark:bg-gray-900 px-4 py-3 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center">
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
            <Button variant="outline" size="sm" className="text-xs border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 dark:bg-gray-800">
              Filter
              <ChevronDown className="ml-1 h-3 w-3" />
            </Button>
            <Button variant="outline" size="sm" className="text-xs border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 dark:bg-gray-800">
              Sort
              <ChevronDown className="ml-1 h-3 w-3" />
            </Button>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {sortedContacts.length} {sortedContacts.length === 1 ? 'contact' : 'contacts'}
            {searchValue && sortedContacts.length !== contacts.length && 
              ` matching "${searchValue}"`}
          </p>
        </div>
      </div>
      {renderTableContent()}
      
      {/* Selection modal that appears at the bottom */}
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
