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
  X,
  Tag,
  Building,
  Filter
} from 'lucide-react';
import { createColumnHelper, ColumnDef } from '@tanstack/react-table';
import { cn } from "../utils/Cn";

import { Contact, ContactUpdateResponse } from '../types/Contacts';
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
} from './ui/DropdownMenu';

// Import shared table components
import {
  TableContainer,
  FilterTag,
  TableFooter,
  TableColumn
} from './ui/TableShared';

interface ContactTableProps {
  contacts: Contact[];
  isLoading: boolean;
  error?: string | null;
  settings?: any;
  onSettingsChange?: (newSettings: any) => void;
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
  settings,
  onSettingsChange,
  onUpdateContact,
  onRetry,
}): JSX.Element => {
  const [searchValue, setSearchValue] = useState('');
  const [sortField, setSortField] = useState<string>('last_name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);
  const [tagSearchValue, setTagSearchValue] = useState('');
  const [companySearchValue, setCompanySearchValue] = useState('');
  const [showCreateNewTag, setShowCreateNewTag] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [columnCalculations, setColumnCalculations] = useState<{ [key: string]: string }>({
    first_name: 'none',
    last_name: 'none',
    email: 'none',
    phone: 'none',
    organization: 'none',
    job_title: 'none',
    last_contacted: 'none',
    tags: 'none',
    notes_count: 'none'
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [contactsPerPage, setContactsPerPage] = useState(settings?.contactsPerPage || 20);
  
  // Update local state when settings change
  useEffect(() => {
    if (settings) {
      if (settings.contactsPerPage) {
        setContactsPerPage(settings.contactsPerPage);
      }
      if (settings.contactTableSort) {
        setSortField(settings.contactTableSort.field || 'last_name');
        setSortDirection(settings.contactTableSort.direction || 'asc');
      }
      if (settings.contactTableCalculations) {
        setColumnCalculations(settings.contactTableCalculations);
      }
    }
  }, [settings]);

  // Save preferences when they change
  useEffect(() => {
    if (settings && onSettingsChange) {
      onSettingsChange({
        ...settings,
        contactTableSort: {
          field: sortField,
          direction: sortDirection
        },
        contactTableCalculations: columnCalculations,
        contactsPerPage
      });
    }
  }, [sortField, sortDirection, columnCalculations, contactsPerPage, settings, onSettingsChange]);

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchValue, selectedTags, selectedCompanies, contactsPerPage]);

  // Get unique tags with counts for filters
  const uniqueTags = useMemo(() => {
    const tagCounts = new Map<string, number>();
    contacts.forEach(contact => {
      if (contact.tags && Array.isArray(contact.tags)) {
        contact.tags.forEach(tag => {
          if (tag) {
            tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
          }
        });
      }
    });
    return Array.from(tagCounts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => a.tag.localeCompare(b.tag));
  }, [contacts]);

  // Get unique companies with counts for filters
  const uniqueCompanies = useMemo(() => {
    const companyCounts = new Map<string, number>();
    let noCompanyCount = 0;
    
    contacts.forEach(contact => {
      if (contact.company && contact.company.trim()) {
        const company = contact.company.trim();
        companyCounts.set(company, (companyCounts.get(company) || 0) + 1);
      } else {
        noCompanyCount++;
      }
    });
    
    const companies = Array.from(companyCounts.entries())
      .map(([company, count]) => ({ company, count }))
      .sort((a, b) => a.company.localeCompare(b.company));
    
    // Add "No company" option if there are contacts without companies
    if (noCompanyCount > 0) {
      companies.unshift({ company: '__NO_COMPANY__', count: noCompanyCount });
    }
    
    return companies;
  }, [contacts]);

  // Filtered tags based on search
  const filteredTags = useMemo(() => {
    if (!tagSearchValue.trim()) return uniqueTags;
    const searchLower = tagSearchValue.toLowerCase();
    return uniqueTags.filter(({ tag }) => 
      tag.toLowerCase().includes(searchLower)
    );
  }, [uniqueTags, tagSearchValue]);

  // Filtered companies based on search  
  const filteredCompanies = useMemo(() => {
    if (!companySearchValue.trim()) return uniqueCompanies;
    const searchLower = companySearchValue.toLowerCase();
    return uniqueCompanies.filter(({ company }) => {
      if (company === '__NO_COMPANY__') return 'no company'.includes(searchLower);
      return company.toLowerCase().includes(searchLower);
    });
  }, [uniqueCompanies, companySearchValue]);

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

      // Tag filter - check if tags exist and is an array
      const matchesTags = selectedTags.length === 0 || 
        (contact.tags && Array.isArray(contact.tags) && selectedTags.every(tag => contact.tags!.includes(tag)));

      // Company filter
      const matchesCompany = selectedCompanies.length === 0 || selectedCompanies.some(selectedCompany => {
        if (selectedCompany === '__NO_COMPANY__') {
          return !contact.company || !contact.company.trim();
        }
        return contact.company && contact.company.trim() === selectedCompany;
      });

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
      
      // Create update data object with only the field being changed
      // Explicitly type the update data to avoid including unwanted fields
      const updateData: { [key: string]: string } = {
        [columnId]: value,
        updated_at: new Date().toISOString()
      };
      
      console.log('Sending update data:', updateData);
      
      // Attempt the update
      const result = await onUpdateContact(contactId, updateData);
      
      if (!result.success) {
        throw new Error(result.error || 'Update failed');
      }
      
      console.log(`Successfully updated ${columnId} for contact ${contactId}`);
      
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
      case 'percentEmpty': {
        const emptyCount = sortedContacts.filter(contact => !contact[columnId as keyof Contact]).length;
        const emptyPercentage = sortedContacts.length > 0 ? Math.round((emptyCount / sortedContacts.length) * 100) : 0;
        return `${emptyPercentage}% empty`;
      }
      case 'percentFilled': {
        const filledCount = sortedContacts.filter(contact => !!contact[columnId as keyof Contact]).length;
        const filledPercentage = sortedContacts.length > 0 ? Math.round((filledCount / sortedContacts.length) * 100) : 0;
        return `${filledPercentage}% filled`;
      }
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
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" className="h-8 w-8 p-0">
                        <span className="sr-only">Open menu</span>
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLabel>Actions</DropdownMenuLabel>
                      <DropdownMenuItem asChild>
                        <Link to={`/contacts/${contact.id}`}>
                          View contact
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem>
                        Edit contact
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-red-600 dark:text-red-400">
                        Delete contact
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
          </tbody>
          <TableFooter
            columns={tableColumns}
            data={sortedContacts}
            columnCalculations={columnCalculations}
            onCalculationChange={handleCalculationChange}
            totalCount={sortedContacts.length}
            showCheckbox={true}
          />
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
              {[5, 10, 20, 50, 100].map(size => (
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

  // Define table columns for footer calculations
  const tableColumns: TableColumn[] = [
    { id: 'first_name', label: 'First Name', sortable: true },
    { id: 'last_name', label: 'Last Name', sortable: true },
    { id: 'email', label: 'Email', sortable: true },
    { id: 'phone', label: 'Phone', sortable: true },
    { id: 'company', label: 'Company', sortable: true },
  ];

  return (
    <div>
      {/* Quick Filters Bar */}
      {(uniqueTags.length > 0 || uniqueCompanies.length > 1) && (
        <div className="bg-gray-50 dark:bg-gray-800 px-4 py-2 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-2 overflow-x-auto">
            <Filter className="h-4 w-4 text-gray-400 flex-shrink-0" />
            <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">Quick filters:</span>
            
            {/* Quick filter for contacts without companies */}
            {uniqueCompanies.some(c => c.company === '__NO_COMPANY__') && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedCompanies(prev => 
                  prev.includes('__NO_COMPANY__') 
                    ? prev.filter(c => c !== '__NO_COMPANY__')
                    : [...prev, '__NO_COMPANY__']
                )}
                className={cn(
                  "text-xs h-6 px-2 whitespace-nowrap",
                  selectedCompanies.includes('__NO_COMPANY__') && "bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-300"
                )}
              >
                No company
              </Button>
            )}
            
            {/* Quick filter for most common tags */}
            {uniqueTags.slice(0, 3).map(({ tag, count }) => (
              <Button
                key={tag}
                variant="ghost"
                size="sm"
                onClick={() => setSelectedTags(prev => 
                  prev.includes(tag) 
                    ? prev.filter(t => t !== tag)
                    : [...prev, tag]
                )}
                className={cn(
                  "text-xs h-6 px-2 whitespace-nowrap",
                  selectedTags.includes(tag) && "bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-300"
                )}
              >
                {tag} ({count})
              </Button>
            ))}
            
            {/* Show more tags indicator */}
            {uniqueTags.length > 3 && (
              <span className="text-xs text-gray-400">+{uniqueTags.length - 3} more</span>
            )}
          </div>
        </div>
      )}
      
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
            {/* Enhanced Tags Filter */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className={cn(
                  "text-xs border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 dark:bg-gray-800",
                  selectedTags.length > 0 && "bg-brand-50 text-brand-600 border-brand-200 dark:bg-brand-900/20 dark:border-brand-800"
                )}>
                  <Tag className="h-3 w-3 mr-1" />
                  Tags {selectedTags.length > 0 && `(${selectedTags.length})`}
                  <ChevronDown className="ml-1 h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64 dark:bg-gray-800 dark:border-gray-700">
                <DropdownMenuLabel className="text-xs text-gray-500 dark:text-gray-400 flex items-center justify-between">
                  Filter by tags
                  <span className="text-xs text-gray-400">{uniqueTags.length} tags</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                
                {/* Search within tags */}
                <div className="px-2 py-1">
                  <Input
                    type="text"
                    placeholder="Search tags..."
                    value={tagSearchValue}
                    onChange={(e) => setTagSearchValue(e.target.value)}
                    className="h-7 text-xs dark:bg-gray-800 dark:border-gray-700"
                  />
                </div>
                
                {/* Tag list */}
                <div className="max-h-48 overflow-y-auto">
                  {filteredTags.map(({ tag, count }) => (
                    <DropdownMenuItem
                      key={tag}
                      onClick={() => setSelectedTags(prev => 
                        prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]
                      )}
                      className="text-xs flex items-center justify-between dark:text-gray-300 dark:hover:bg-gray-700 px-2 py-1"
                    >
                      <div className="flex items-center gap-2">
                        <span>{tag}</span>
                        <span className="text-xs text-gray-400 bg-gray-100 dark:bg-gray-700 px-1 rounded">
                          {count}
                        </span>
                      </div>
                      {selectedTags.includes(tag) && <Check className="h-3 w-3 text-brand-600" />}
                    </DropdownMenuItem>
                  ))}
                  
                  {filteredTags.length === 0 && tagSearchValue && (
                    <div className="px-2 py-2 text-xs text-gray-400 text-center">
                      No tags found matching "{tagSearchValue}"
                    </div>
                  )}
                </div>
                
                {/* Create new tag */}
                {tagSearchValue && filteredTags.length === 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => {
                        const newTag = tagSearchValue.trim();
                        if (newTag && !uniqueTags.some(({ tag }) => tag === newTag)) {
                          setSelectedTags(prev => [...prev, newTag]);
                          setTagSearchValue('');
                        }
                      }}
                      className="text-xs text-brand-600 dark:text-brand-400 px-2 py-1"
                    >
                      <Plus className="h-3 w-3 mr-1" />
                      Create tag "{tagSearchValue}"
                    </DropdownMenuItem>
                  </>
                )}
                
                {selectedTags.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => setSelectedTags([])}
                      className="text-xs text-red-600 dark:text-red-400 px-2 py-1"
                    >
                      Clear all tags ({selectedTags.length})
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Enhanced Companies Filter */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className={cn(
                  "text-xs border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 dark:bg-gray-800",
                  selectedCompanies.length > 0 && "bg-brand-50 text-brand-600 border-brand-200 dark:bg-brand-900/20 dark:border-brand-800"
                )}>
                  <Building className="h-3 w-3 mr-1" />
                  Companies {selectedCompanies.length > 0 && `(${selectedCompanies.length})`}
                  <ChevronDown className="ml-1 h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64 dark:bg-gray-800 dark:border-gray-700">
                <DropdownMenuLabel className="text-xs text-gray-500 dark:text-gray-400 flex items-center justify-between">
                  Filter by company
                  <span className="text-xs text-gray-400">{uniqueCompanies.length} companies</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                
                {/* Search within companies */}
                <div className="px-2 py-1">
                  <Input
                    type="text"
                    placeholder="Search companies..."
                    value={companySearchValue}
                    onChange={(e) => setCompanySearchValue(e.target.value)}
                    className="h-7 text-xs dark:bg-gray-800 dark:border-gray-700"
                  />
                </div>
                
                {/* Company list */}
                <div className="max-h-48 overflow-y-auto">
                  {filteredCompanies.map(({ company, count }) => (
                    <DropdownMenuItem
                      key={company}
                      onClick={() => setSelectedCompanies(prev => 
                        prev.includes(company) ? prev.filter(c => c !== company) : [...prev, company]
                      )}
                      className="text-xs flex items-center justify-between dark:text-gray-300 dark:hover:bg-gray-700 px-2 py-1"
                    >
                      <div className="flex items-center gap-2">
                        {company === '__NO_COMPANY__' ? (
                          <span className="italic text-gray-500">No company</span>
                        ) : (
                          <span>{company}</span>
                        )}
                        <span className="text-xs text-gray-400 bg-gray-100 dark:bg-gray-700 px-1 rounded">
                          {count}
                        </span>
                      </div>
                      {selectedCompanies.includes(company) && <Check className="h-3 w-3 text-brand-600" />}
                    </DropdownMenuItem>
                  ))}
                  
                  {filteredCompanies.length === 0 && companySearchValue && (
                    <div className="px-2 py-2 text-xs text-gray-400 text-center">
                      No companies found matching "{companySearchValue}"
                    </div>
                  )}
                </div>
                
                {selectedCompanies.length > 0 && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => setSelectedCompanies([])}
                      className="text-xs text-red-600 dark:text-red-400 px-2 py-1"
                    >
                      Clear all companies ({selectedCompanies.length})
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
                <FilterTag 
                  key={tag} 
                  label={tag}
                  onRemove={() => setSelectedTags(prev => prev.filter(t => t !== tag))}
                />
              ))}
              {selectedCompanies.map(company => (
                <FilterTag 
                  key={company} 
                  label={company === '__NO_COMPANY__' ? 'No company' : company}
                  onRemove={() => setSelectedCompanies(prev => prev.filter(c => c !== company))}
                />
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
      <TableContainer>
        {renderTableContent()}
      </TableContainer>
      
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
