import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { MoreHorizontal, User, Loader2, AlertCircle, ChevronDown, Search } from 'lucide-react';
import { createColumnHelper, ColumnDef } from '@tanstack/react-table';

import { Contact, ContactUpdateResponse } from '../types/contacts';
import { Avatar, AvatarFallback } from './ui/avatar';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Alert, AlertDescription } from './ui/alert';
import { Badge } from './ui/badge';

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
            className={`h-7 w-full py-0 text-xs ${saveError ? 'border-red-300 focus:ring-red-200' : 'border-brand-300 focus:ring-brand-200'}`}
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
          className="py-1 px-0.5 rounded-sm hover:bg-gray-50 cursor-text w-full text-sm text-gray-600"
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
      const name = `${contact.first_name || ''} ${contact.last_name || ''}`.toLowerCase();
      const email = (contact.email || '').toLowerCase();
      const company = (contact.company || '').toLowerCase();
      const phone = (contact.phone || '').toLowerCase();
      
      return name.includes(normalizedSearch) || 
             email.includes(normalizedSearch) || 
             company.includes(normalizedSearch) ||
             phone.includes(normalizedSearch);
    });
  }, [contacts, searchValue]);

  // Render loading, error or empty states
  const renderTableContent = () => {
    if (isLoading) {
      return (
        <div className="flex flex-col items-center justify-center py-12 space-y-4">
          <Loader2 className="h-10 w-10 animate-spin text-brand-600" />
          <p className="text-gray-500 text-sm">Loading contacts...</p>
        </div>
      );
    }

    if (error) {
      return (
        <div className="py-8 px-4">
          <Alert variant="destructive" className="mb-4">
            <AlertCircle className="h-4 w-4 mr-2" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
          {onRetry && (
            <div className="flex justify-center mt-4">
              <Button onClick={onRetry} variant="outline" className="border-gray-200 hover:bg-gray-50 text-gray-600">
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
          <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center">
            <User className="h-8 w-8 text-gray-400" />
          </div>
          <p className="text-gray-500 text-sm">No contacts found</p>
          <Button 
            onClick={() => window.location.reload()} 
            variant="outline"
            className="mt-2 border-gray-200 text-sm"
          >
            Refresh
          </Button>
        </div>
      );
    }

    if (filteredContacts.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-12 space-y-4">
          <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center">
            <Search className="h-8 w-8 text-gray-400" />
          </div>
          <p className="text-gray-500 text-sm">No contacts match your search</p>
          <Button 
            onClick={() => setSearchValue('')} 
            variant="outline"
            className="mt-2 border-gray-200 text-sm"
          >
            Clear search
          </Button>
        </div>
      );
    }

    return (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead className="bg-gray-50">
            <tr>
              <th className="py-3 px-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b border-gray-200">
                Name
              </th>
              <th className="py-3 px-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b border-gray-200">
                Email
              </th>
              <th className="py-3 px-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b border-gray-200">
                Phone
              </th>
              <th className="py-3 px-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b border-gray-200">
                Company
              </th>
              <th className="py-3 px-4 text-right text-xs font-medium text-gray-500 uppercase tracking-wider border-b border-gray-200">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {filteredContacts.map((contact, idx) => (
              <tr 
                key={contact.id} 
                className="hover:bg-gray-50 transition-colors"
              >
                <td className="py-3 px-4">
                  <div className="flex items-center">
                    <Avatar className="h-8 w-8 rounded-full mr-3 bg-brand-50">
                      <AvatarFallback className="bg-brand-100 text-brand-700 font-medium">
                        {(contact.first_name?.[0] || '') + (contact.last_name?.[0] || '')}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex flex-col">
                      <Link 
                        to={`/contacts/${contact.id}`} 
                        className="text-sm font-medium text-gray-900 hover:text-brand-600"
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
                    <Badge variant="outline" className="font-normal border-gray-200 text-gray-700">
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
                  <Button variant="ghost" size="sm" asChild className="text-gray-400 hover:text-gray-600">
                    <Link to={`/contacts/${contact.id}`}>
                      <MoreHorizontal className="h-4 w-4" />
                    </Link>
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div>
      <div className="bg-white px-4 py-3 border-b border-gray-200">
        <div className="flex items-center">
          <div className="relative flex-grow max-w-md">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-4 w-4 text-gray-400" />
            </div>
            <Input
              type="text"
              placeholder="Search contacts..."
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              className="pl-10 h-9 text-sm border-gray-300"
            />
          </div>
          <div className="ml-4 flex items-center gap-2">
            <Button variant="outline" size="sm" className="text-xs border-gray-200 text-gray-600">
              Filter
              <ChevronDown className="ml-1 h-3 w-3" />
            </Button>
            <Button variant="outline" size="sm" className="text-xs border-gray-200 text-gray-600">
              Sort
              <ChevronDown className="ml-1 h-3 w-3" />
            </Button>
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between">
          <p className="text-xs text-gray-500">
            {filteredContacts.length} {filteredContacts.length === 1 ? 'contact' : 'contacts'}
            {searchValue && filteredContacts.length !== contacts.length && 
              ` matching "${searchValue}"`}
          </p>
        </div>
      </div>
      {renderTableContent()}
    </div>
  );
};

export default ContactTable;
