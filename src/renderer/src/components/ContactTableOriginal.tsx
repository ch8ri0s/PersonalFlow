/* eslint-disable @typescript-eslint/no-unused-vars */

/**
 * ContactTable component - Main contact list display
 */
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router';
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
  Filter,
  Mail,
  Phone,
  Trash2,
  Sparkles,
} from 'lucide-react';
import { createColumnHelper, ColumnDef } from '@tanstack/react-table';
import { cn } from '../utils/cn';

import { Contact, ContactUpdateResponse } from '../types/contacts';
import { ContactEmail, ContactPhone } from '../../../types/database';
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
  DropdownMenuLabel,
} from './ui/DropdownMenu';

// Import shared table components
import {
  TableContainer,
  FilterTag,
  TableFooter,
  TableColumn,
  Table,
  TableHeader,
  TableSearchBar,
  TablePagination,
  TableLoadingState,
  TableErrorState,
  TableEmptyState,
} from './ui/TableShared';

// Import analytics hooks
import { useContactTableAnalytics } from './ContactTable.analytics';
import { logger } from '../utils/logger';
import ConfirmationModal from './ui/ConfirmationModal';

// Storage key for persisting column calculations (moved to TableShared for consistency)
const CALCULATIONS_STORAGE_KEY = 'personalflow-contacts-calculations';

// Define table columns following design system pattern
const tableColumns: TableColumn[] = [
  { id: 'person', label: 'Person', sortable: false },
  { id: 'last_name', label: 'Name › Last', sortable: true },
  { id: 'first_name', label: 'Name › First', sortable: true },
  { id: 'email', label: 'Email', sortable: true },
  { id: 'phone', label: 'Phone', sortable: true },
  { id: 'company', label: 'Company', sortable: true },
  { id: 'actions', label: 'Actions', sortable: false, width: '24' },
];

/**
 * Helper functions for modern contact schema
 */
function getPrimaryEmail(contact: Contact): string {
  if (contact.emails && contact.emails.length > 0) {
    const primary = contact.emails.find((e) => e.is_primary);
    return primary?.email || contact.emails[0].email || '';
  }
  return '';
}

function getPrimaryPhone(contact: Contact): string {
  if (contact.phones && contact.phones.length > 0) {
    const primary = contact.phones.find((p) => p.is_primary);
    return primary?.phone || contact.phones[0].phone || '';
  }
  return '';
}

/**
 * Get stored calculation preferences
 */
function getStoredCalculations(): { [key: string]: string } {
  try {
    const calculationsJson = localStorage.getItem(CALCULATIONS_STORAGE_KEY);
    if (!calculationsJson) {
      return {
        first_name: 'none',
        last_name: 'none',
        email: 'none',
        phone: 'none',
        company: 'none',
      };
    }

    const calculations = JSON.parse(calculationsJson);
    return (
      calculations || {
        first_name: 'none',
        last_name: 'none',
        email: 'none',
        phone: 'none',
        company: 'none',
      }
    );
  } catch (e) {
    logger.error('Error reading calculation preferences', e as Error);
    return {
      first_name: 'none',
      last_name: 'none',
      email: 'none',
      phone: 'none',
      company: 'none',
    };
  }
}

/**
 * Store calculation preferences
 */
function storeCalculations(calculations: { [key: string]: string }): void {
  try {
    localStorage.setItem(
      CALCULATIONS_STORAGE_KEY,
      JSON.stringify(calculations)
    );
  } catch (e) {
    logger.error('Error storing calculation preferences', e as Error);
  }
}

interface ContactTableProps {
  contacts: Contact[];
  isLoading: boolean;
  error?: string | null;
  settings?: any;
  onSettingsChange?: (newSettings: any) => void;
  onUpdateContact?: (
    id: string,
    data: Partial<Contact>
  ) => Promise<ContactUpdateResponse>;
  onDeleteContact?: (contactId: string) => Promise<void>;
  onRetry?: () => void;
  onEnhanceContact?: (contactId: string) => void;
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
  updateData,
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
      // Updating ${id} for contact ${original.id} to "${value}"

      await updateData(original.id, id, value);
      setIsEditing(false);
      // Successfully updated ${id}
    } catch (error) {
      // Error updating field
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
  onDeleteContact,
  onRetry,
  onEnhanceContact,
}) => {
  const [searchValue, setSearchValue] = useState('');
  const [sortField, setSortField] = useState<string>('last_name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);
  const [tagSearchValue] = useState('');
  const [companySearchValue] = useState('');
  const [columnCalculations, setColumnCalculations] = useState<{
    [key: string]: string;
  }>(() => getStoredCalculations());
  const [currentPage, setCurrentPage] = useState(1);
  const [contactsPerPage, setContactsPerPage] = useState(
    settings?.contactsPerPage || 20
  );

  // Delete confirmation modal state
  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    contact: Contact | null;
    isDeleting: boolean;
  }>({
    isOpen: false,
    contact: null,
    isDeleting: false,
  });

  // Initialize analytics hooks
  const analytics = useContactTableAnalytics({
    contacts,
    currentPage,
    itemsPerPage: contactsPerPage,
    searchQuery: searchValue,
    appliedFilters: { tags: selectedTags, companies: selectedCompanies },
    sortField,
    sortDirection,
  });

  // Analytics initialization - log once when analytics becomes available
  useEffect(() => {
    if (analytics) {
      logger.debug('[ContactTable] Analytics hooks initialized', {
        analyticsKeys: Object.keys(analytics),
      });
    }
  }, [!!analytics]); // Only log when analytics availability changes

  // Update local state when settings change (excluding calculations - now handled by localStorage)
  useEffect(() => {
    if (settings) {
      if (settings.contactsPerPage) {
        setContactsPerPage(settings.contactsPerPage);
      }
      if (settings.contactTableSort) {
        setSortField(settings.contactTableSort.field || 'last_name');
        setSortDirection(settings.contactTableSort.direction || 'asc');
      }
    }
  }, [settings]);

  // Save preferences when they change (excluding calculations - now handled by localStorage)
  useEffect(() => {
    if (settings && onSettingsChange) {
      onSettingsChange({
        ...settings,
        contactTableSort: {
          field: sortField,
          direction: sortDirection,
        },
        contactsPerPage,
      });
    }
  }, [sortField, sortDirection, contactsPerPage, settings, onSettingsChange]);

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchValue, selectedTags, selectedCompanies, contactsPerPage]);

  // Get unique tags with counts for filters
  const uniqueTags = useMemo(() => {
    const tagCounts = new Map<string, number>();
    contacts?.forEach((contact) => {
      if (contact.tags && Array.isArray(contact.tags)) {
        contact.tags.forEach((tag) => {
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

    contacts?.forEach((contact) => {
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
      if (company === '__NO_COMPANY__')
        return 'no company'.includes(searchLower);
      return company.toLowerCase().includes(searchLower);
    });
  }, [uniqueCompanies, companySearchValue]);

  // Filter contacts based on search query and filters
  const filteredContacts = useMemo(() => {
    return (contacts || []).filter((contact) => {
      // Text search
      const normalizedSearch = searchValue.toLowerCase().trim();
      const fullName =
        `${contact.first_name || ''} ${contact.last_name || ''}`.toLowerCase();
      const firstName = (contact.first_name || '').toLowerCase();
      const lastName = (contact.last_name || '').toLowerCase();
      const email = getPrimaryEmail(contact).toLowerCase();
      const company = (contact.company || '').toLowerCase();
      const phone = getPrimaryPhone(contact).toLowerCase();

      const matchesSearch =
        !normalizedSearch ||
        fullName.includes(normalizedSearch) ||
        firstName.includes(normalizedSearch) ||
        lastName.includes(normalizedSearch) ||
        email.includes(normalizedSearch) ||
        company.includes(normalizedSearch) ||
        phone.includes(normalizedSearch);

      // Tag filter - check if tags exist and is an array
      const matchesTags =
        selectedTags.length === 0 ||
        (contact.tags &&
          Array.isArray(contact.tags) &&
          selectedTags.every((tag) => contact.tags!.includes(tag)));

      // Company filter
      const matchesCompany =
        selectedCompanies.length === 0 ||
        selectedCompanies.some((selectedCompany) => {
          if (selectedCompany === '__NO_COMPANY__') {
            return !contact.company || !contact.company.trim();
          }
          return contact.company && contact.company.trim() === selectedCompany;
        });

      return matchesSearch && matchesTags && matchesCompany;
    });
  }, [contacts, searchValue, selectedTags, selectedCompanies]);

  // Track search and filter analytics
  useEffect(() => {
    if (searchValue.trim()) {
      const timeoutId = setTimeout(() => {
        analytics.trackContactSearch(searchValue, filteredContacts.length);
      }, 500);
      return () => clearTimeout(timeoutId);
    }
  }, [searchValue, filteredContacts.length, analytics]);

  // Track filter changes
  useEffect(() => {
    if (selectedTags.length > 0) {
      analytics.trackContactFilter(
        'tags',
        selectedTags,
        filteredContacts.length
      );
    }
  }, [selectedTags, filteredContacts.length, analytics]);

  useEffect(() => {
    if (selectedCompanies.length > 0) {
      analytics.trackContactFilter(
        'companies',
        selectedCompanies,
        filteredContacts.length
      );
    }
  }, [selectedCompanies, filteredContacts.length, analytics]);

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
    const newDirection =
      sortField === field && sortDirection === 'asc' ? 'desc' : 'asc';

    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }

    // Track sort analytics
    analytics.trackContactSort(field, newDirection);
  };

  // Handle selection toggling for a single row
  const toggleRowSelection = (contactId: string) => {
    setSelectedContactIds((prev) => {
      // If already selected, remove it
      if (prev.includes(contactId)) {
        return prev.filter((id) => id !== contactId);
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
      setSelectedContactIds(sortedContacts.map((contact) => contact.id));
    }
  };

  // Handle bulk delete
  const handleBulkDelete = () => {
    // TODO: Implement bulk delete functionality
    // Bulk delete requested for selectedContactIds.length contacts
    // Clear selection after action
    setSelectedContactIds([]);
  };

  // Handle update data - modern schema only
  const handleUpdateData = async (
    contactId: string,
    columnId: string,
    value: string
  ) => {
    const contact = (contacts || []).find((c) => c.id === contactId);
    if (!contact) throw new Error('Contact not found');

    let oldValue = '';
    let updateData: any = { updated_at: new Date().toISOString() };

    try {
      // Only update if we have an update handler
      if (!onUpdateContact) {
        throw new Error('No update handler available');
      }

      // Handle modern schema updates
      if (columnId === 'email') {
        oldValue = getPrimaryEmail(contact);
        // Update emails array - replace primary or add new
        const emails = contact.emails ? [...contact.emails] : [];
        const primaryIndex = emails.findIndex((e) => e.is_primary);

        if (primaryIndex >= 0) {
          emails[primaryIndex] = { ...emails[primaryIndex], email: value };
        } else {
          emails.push({
            id: `email-${Date.now()}`,
            contact_id: contactId,
            email: value,
            type: 'work' as const,
            is_primary: true,
            created_at: new Date().toISOString(),
          });
        }
        updateData.emails = emails;
      } else if (columnId === 'phone') {
        oldValue = getPrimaryPhone(contact);
        // Update phones array - replace primary or add new
        const phones = contact.phones ? [...contact.phones] : [];
        const primaryIndex = phones.findIndex((p) => p.is_primary);

        if (primaryIndex >= 0) {
          phones[primaryIndex] = { ...phones[primaryIndex], phone: value };
        } else {
          phones.push({
            id: `phone-${Date.now()}`,
            contact_id: contactId,
            phone: value,
            type: 'work' as const,
            is_whatsapp: false,
            is_primary: true,
            created_at: new Date().toISOString(),
          });
        }
        updateData.phones = phones;
      } else {
        // For other fields (first_name, last_name, company, etc.)
        oldValue = (contact[columnId as keyof Contact] as string) || '';
        updateData[columnId] = value;
      }

      // Attempt the update
      const result = await onUpdateContact(contactId, updateData);

      if (!result.success) {
        throw new Error(result.error || 'Update failed');
      }

      // Track the field edit
      analytics.trackContactFieldEdit(contactId, columnId, oldValue, value);

      // Update successful
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      logger.error('Error updating contact field', {
        columnId,
        contactId,
        error: errorMessage,
      });
      throw error;
    }
  };

  // Get paginated contacts
  const paginatedContacts = useMemo(() => {
    const startIndex = (currentPage - 1) * contactsPerPage;
    const endIndex = startIndex + contactsPerPage;
    return sortedContacts.slice(startIndex, endIndex);
  }, [sortedContacts, currentPage, contactsPerPage]);

  const totalPages = Math.ceil(sortedContacts.length / contactsPerPage);

  // Calculate pagination variables for the footer
  const startIndex = (currentPage - 1) * contactsPerPage;
  const endIndex = Math.min(
    startIndex + contactsPerPage,
    sortedContacts.length
  );

  const handlePageChange = (page: number) => {
    const newPage = Math.min(Math.max(1, page), totalPages);
    setCurrentPage(newPage);

    // Track pagination analytics
    analytics.trackContactPagination(newPage, contactsPerPage);
  };

  const handleCalculationChange = (
    columnId: string,
    calculationType: string
  ) => {
    const newCalculations = {
      ...columnCalculations,
      [columnId]: calculationType,
    };

    setColumnCalculations(newCalculations);

    // Persist to localStorage
    storeCalculations(newCalculations);
  };

  // Delete handlers
  const handleDeleteClick = (contact: Contact) => {
    setDeleteModal({
      isOpen: true,
      contact,
      isDeleting: false,
    });
  };

  const handleDeleteCancel = () => {
    setDeleteModal({
      isOpen: false,
      contact: null,
      isDeleting: false,
    });
  };

  const handleDeleteConfirm = async () => {
    if (!deleteModal.contact || !onDeleteContact) {
      return;
    }

    setDeleteModal((prev) => ({ ...prev, isDeleting: true }));

    try {
      await onDeleteContact(deleteModal.contact.id);

      // Track analytics
      analytics.trackContactAction('delete', deleteModal.contact.id, {
        contactName: `${deleteModal.contact.first_name} ${deleteModal.contact.last_name}`,
        source: 'contact_table',
      });

      logger.info('Contact deleted successfully', {
        contactId: deleteModal.contact.id,
        contactName: `${deleteModal.contact.first_name} ${deleteModal.contact.last_name}`,
      });

      // Close modal
      setDeleteModal({
        isOpen: false,
        contact: null,
        isDeleting: false,
      });
    } catch (error) {
      logger.error('Failed to delete contact', {
        error: error instanceof Error ? error.message : 'Unknown error',
        contactId: deleteModal.contact.id,
      });

      // Keep modal open but stop loading state
      setDeleteModal((prev) => ({ ...prev, isDeleting: false }));
    }
  };

  // Render loading, error or empty states
  const renderTableContent = () => {
    if (isLoading) {
      return <TableLoadingState message="Loading contacts..." />;
    }

    if (error) {
      return <TableErrorState error={error} onRetry={onRetry} />;
    }

    if (filteredContacts.length === 0) {
      return (
        <TableEmptyState
          icon={User}
          title={
            searchValue ||
            selectedTags.length > 0 ||
            selectedCompanies.length > 0
              ? 'No contacts match your search filters'
              : 'No contacts found'
          }
          description={
            searchValue ||
            selectedTags.length > 0 ||
            selectedCompanies.length > 0
              ? 'Try adjusting your search or filters'
              : 'Start by adding your first contact'
          }
          action={
            selectedTags.length === 0 &&
            selectedCompanies.length === 0 &&
            !searchValue
              ? {
                  label: 'Add Contact',
                  onClick: () => {
                    // This would be handled by parent component
                    // Add contact clicked
                  },
                }
              : undefined
          }
        />
      );
    }

    return (
      <TableContainer>
        <Table>
          <TableHeader
            columns={tableColumns}
            sortField={sortField}
            sortDirection={sortDirection}
            onSort={toggleSort}
            showCheckbox={true}
            allSelected={
              selectedContactIds.length === sortedContacts.length &&
              sortedContacts.length > 0
            }
            onSelectAll={toggleSelectAll}
          />
          <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-700">
            {paginatedContacts.map((contact, idx) => (
              <tr
                key={contact.id}
                className={cn(
                  'hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors',
                  selectedContactIds.includes(contact.id) &&
                    'bg-blue-50 dark:bg-blue-900/20'
                )}
              >
                <td className="py-3 px-4">
                  <div className="flex items-center">
                    <input
                      type="checkbox"
                      className="h-4 w-4 text-brand-600 dark:text-brand-500 rounded border-gray-300 dark:border-gray-700 focus:ring-brand-500 dark:focus:ring-brand-400"
                      checked={selectedContactIds.includes(contact.id)}
                      onChange={() => toggleRowSelection(contact.id)}
                      aria-label={`Select ${contact.first_name} ${contact.last_name}`}
                    />
                  </div>
                </td>
                <td className="py-3 px-4">
                  <div className="flex items-center">
                    <Avatar className="h-8 w-8 rounded-full mr-3 bg-brand-50 dark:bg-brand-900/30">
                      <AvatarFallback className="bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-brand-400 font-medium">
                        {(contact.first_name?.[0] || '') +
                          (contact.last_name?.[0] || '')}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex flex-col">
                      <Link
                        to={`/contacts/${contact.id}`}
                        className="text-sm font-medium text-gray-900 dark:text-white hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
                        onClick={() => analytics.trackContactView(contact.id)}
                      >
                        {contact.first_name} {contact.last_name}
                      </Link>
                      {contact.tags && contact.tags.length > 0 && (
                        <div className="flex gap-1 mt-1">
                          {contact.tags?.map((tag) => (
                            <Badge
                              key={tag}
                              variant="outline"
                              className="text-xs"
                            >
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
                    value={getPrimaryEmail(contact)}
                    row={{ index: idx, original: contact }}
                    column={{ id: 'email' }}
                    updateData={handleUpdateData}
                  />
                </td>
                <td className="py-3 px-4">
                  <EditableCell
                    value={getPrimaryPhone(contact)}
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
                      <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                        <span className="sr-only">
                          Open menu for {contact.first_name} {contact.last_name}
                        </span>
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLabel>Actions</DropdownMenuLabel>
                      <DropdownMenuItem asChild>
                        <Link
                          to={`/contacts/${contact.id}`}
                          className="flex items-center"
                          onClick={() => analytics.trackContactView(contact.id)}
                        >
                          <User className="mr-2 h-4 w-4" />
                          View contact
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem>
                        <Mail className="mr-2 h-4 w-4" />
                        Send email
                      </DropdownMenuItem>
                      <DropdownMenuItem>
                        <Phone className="mr-2 h-4 w-4" />
                        Call contact
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => {
                          analytics.trackContactEnhancement(contact.id);
                          onEnhanceContact?.(contact.id);
                        }}
                        className="text-blue-600 dark:text-blue-400"
                      >
                        <Sparkles className="mr-2 h-4 w-4" />
                        Enhance with AI
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-red-600 dark:text-red-400"
                        onClick={() => handleDeleteClick(contact)}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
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
        </Table>

        <TablePagination
          currentPage={currentPage}
          totalPages={totalPages}
          itemsPerPage={contactsPerPage}
          totalItems={sortedContacts.length}
          startIndex={startIndex}
          endIndex={endIndex}
          onPageChange={handlePageChange}
          onItemsPerPageChange={(newItemsPerPage) => {
            setContactsPerPage(newItemsPerPage);
            setCurrentPage(1);
            // Save to settings if available
            if (onSettingsChange) {
              onSettingsChange({
                ...settings,
                contactsPerPage: newItemsPerPage,
              });
            }
          }}
          showItemsPerPageSelector={true}
        />
      </TableContainer>
    );
  };

  return (
    <div className="flex flex-col h-full">
      {/* Search and Filter Controls */}
      <div className="bg-white dark:bg-gray-900 px-4 py-3 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between mb-4">
          <div className="relative flex-grow max-w-md">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-4 w-4 text-gray-400 dark:text-gray-500" />
            </div>
            <input
              type="text"
              placeholder="Search contacts..."
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              className="block w-full pl-10 pr-3 py-2 border border-gray-300 dark:border-gray-700 rounded-md leading-5 bg-white dark:bg-gray-800 placeholder-gray-500 dark:placeholder-gray-400 text-gray-900 dark:text-white focus:outline-none focus:placeholder-gray-400 dark:focus:placeholder-gray-500 focus:ring-1 focus:ring-brand-500 focus:border-brand-500 sm:text-sm"
            />
          </div>
          <div className="ml-4 flex items-center gap-2">
            {/* Tag filter */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="text-xs">
                  <Tag className="h-3 w-3 mr-1" />
                  Tags {selectedTags.length > 0 && `(${selectedTags.length})`}
                  <ChevronDown className="ml-1 h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>Filter by tags</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {uniqueTags.map(({ tag, count }) => (
                  <DropdownMenuItem
                    key={tag}
                    onClick={() => {
                      setSelectedTags((prev) =>
                        prev.includes(tag)
                          ? prev.filter((t) => t !== tag)
                          : [...prev, tag]
                      );
                    }}
                  >
                    <div className="flex items-center">
                      <input
                        type="checkbox"
                        checked={selectedTags.includes(tag)}
                        onChange={() => {}}
                        className="mr-2"
                      />
                      {tag} ({count})
                    </div>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Company filter */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="text-xs">
                  <Building className="h-3 w-3 mr-1" />
                  Companies{' '}
                  {selectedCompanies.length > 0 &&
                    `(${selectedCompanies.length})`}
                  <ChevronDown className="ml-1 h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>Filter by company</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {uniqueCompanies.map(({ company, count }) => (
                  <DropdownMenuItem
                    key={company}
                    onClick={() => {
                      setSelectedCompanies((prev) =>
                        prev.includes(company)
                          ? prev.filter((c) => c !== company)
                          : [...prev, company]
                      );
                    }}
                  >
                    <div className="flex items-center">
                      <input
                        type="checkbox"
                        checked={selectedCompanies.includes(company)}
                        onChange={() => {}}
                        className="mr-2"
                      />
                      {company === '__NO_COMPANY__' ? 'No company' : company} (
                      {count})
                    </div>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Results count and applied filters */}
        <div className="flex items-center justify-between">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {sortedContacts.length}{' '}
            {sortedContacts.length === 1 ? 'contact' : 'contacts'}
          </p>
        </div>
      </div>

      {/* Main table content */}
      <div className="flex-1 overflow-hidden">{renderTableContent()}</div>

      {/* Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={deleteModal.isOpen}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Contact"
        message={
          deleteModal.contact
            ? `Are you sure you want to delete ${deleteModal.contact.first_name} ${deleteModal.contact.last_name}? This action cannot be undone.`
            : 'Are you sure you want to delete this contact? This action cannot be undone.'
        }
        confirmText="Delete Contact"
        cancelText="Cancel"
        variant="danger"
        isLoading={deleteModal.isDeleting}
      />
    </div>
  );
};

export default ContactTable;
