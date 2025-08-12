import React, { useMemo, useState, useEffect } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import {
  MoreHorizontal,
  Mail,
  Phone,
  Building,
  User,
  Edit2,
  Trash2,
  Eye,
} from 'lucide-react';
import { Contact, ContactUpdateResponse } from '../../types/contacts';
import { logger } from '../../utils/logger';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '../ui/avatar';
import { VirtualizedDataTable } from '../ui/VirtualizedDataTable';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '../ui/dropdown-menu';
import { useContactTableActions } from './hooks/useContactTableActions';
import { useContactTableAnalytics } from '../ContactTable.analytics';
import ConfirmationModal from '../ui/ConfirmationModal';
import { useColumnPersistence } from '../../hooks/useColumnPersistence';

interface VirtualizedContactTableProps {
  contacts: Contact[];
  isLoading: boolean;
  error?: string | null;
  onUpdateContact?: (
    id: string,
    data: Partial<Contact>
  ) => Promise<ContactUpdateResponse>;
  onDeleteContact?: (contactId: string) => Promise<void>;
  onEnhanceContact?: (contactId: string) => void;
  onContactView?: (contactId: string) => void;
}

export const VirtualizedContactTable: React.FC<
  VirtualizedContactTableProps
> = ({
  contacts,
  isLoading,
  error,
  onUpdateContact,
  onDeleteContact,
  onEnhanceContact,
  onContactView,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [pageSize, setPageSize] = useState(20);
  const [columnCalculations, setColumnCalculations] = useState<{
    [key: string]: string;
  }>({});

  // Load page size from settings using IPC
  useEffect(() => {
    const loadSettings = async () => {
      try {
        const response = await window.api.invoke('settings:get');
        if (response?.success && response.data?.contactsPerPage) {
          setPageSize(response.data.contactsPerPage);
        }
      } catch (error) {
        logger.error('Failed to load settings');
      }
    };

    loadSettings();
  }, []);

  // Column persistence
  const {
    columnVisibility,
    setColumnVisibility,
    columnSizing,
    setColumnSizing,
  } = useColumnPersistence({
    key: 'contact-table',
    defaultVisibility: {
      avatar: true,
      name: true,
      email: true,
      phone: true,
      company: true,
      actions: true,
    },
  });

  // Actions management
  const actions = useContactTableActions({
    onUpdateContact,
    onDeleteContact,
    onEnhanceContact,
  });

  // Analytics
  const analytics = useContactTableAnalytics({
    contacts,
    currentPage: 1,
    itemsPerPage: contacts.length,
    searchQuery: searchTerm,
    appliedFilters: {
      tags: [],
      companies: [],
    },
    sortField: '',
    sortDirection: 'asc',
  });

  // Helper functions
  const getInitials = (contact: Contact): string => {
    const first = contact.first_name?.[0] || '';
    const last = contact.last_name?.[0] || '';
    return `${first}${last}`.toUpperCase() || '?';
  };

  const getDisplayName = (contact: Contact): string => {
    const firstName = contact.first_name || '';
    const lastName = contact.last_name || '';
    return `${firstName} ${lastName}`.trim() || 'Unnamed Contact';
  };

  const getPrimaryEmail = (contact: Contact): string => {
    return (
      contact.emails?.find((e) => e.is_primary)?.email ||
      contact.emails?.[0]?.email ||
      contact.email ||
      ''
    );
  };

  const getPrimaryPhone = (contact: Contact): string => {
    return (
      contact.phones?.find((p) => p.is_primary)?.phone ||
      contact.phones?.[0]?.phone ||
      contact.phone ||
      ''
    );
  };

  // Define table columns
  const columns = useMemo<ColumnDef<Contact>[]>(
    () => [
      {
        id: 'select',
        header: ({ table }) => (
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={table.getIsAllPageRowsSelected()}
            onChange={(e) => table.toggleAllPageRowsSelected(e.target.checked)}
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            checked={row.getIsSelected()}
            onChange={(e) => row.toggleSelected(e.target.checked)}
          />
        ),
        enableSorting: false,
        enableHiding: false,
        size: 50,
      },
      {
        id: 'avatar',
        header: '',
        cell: ({ row }) => {
          const contact = row.original;
          return (
            <Avatar className="h-8 w-8">
              <AvatarImage
                src={contact.avatar_url || undefined}
                alt={getDisplayName(contact)}
              />
              <AvatarFallback className="text-xs bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300">
                {getInitials(contact)}
              </AvatarFallback>
            </Avatar>
          );
        },
        enableSorting: false,
        size: 60,
      },
      {
        id: 'name',
        header: 'Name',
        accessorFn: (contact) => getDisplayName(contact),
        cell: ({ row }) => {
          const contact = row.original;
          const displayName = getDisplayName(contact);

          return (
            <div className="flex flex-col">
              <button
                onClick={() => onContactView?.(contact.id)}
                className="font-medium text-gray-900 dark:text-gray-100 hover:text-brand-600 dark:hover:text-brand-400 text-left transition-colors"
              >
                {displayName}
              </button>
              {contact.display_name && contact.display_name !== displayName && (
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  "{contact.display_name}"
                </span>
              )}
            </div>
          );
        },
        size: 200,
      },
      {
        id: 'email',
        header: 'Email',
        accessorFn: (contact) => getPrimaryEmail(contact),
        cell: ({ row }) => {
          const email = getPrimaryEmail(row.original);

          if (!email) {
            return (
              <span className="text-gray-400 dark:text-gray-500">No email</span>
            );
          }

          return (
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-gray-400" />
              <a
                href={`mailto:${email}`}
                className="text-blue-600 dark:text-blue-400 hover:underline text-sm"
                onClick={(e) => e.stopPropagation()}
              >
                {email}
              </a>
            </div>
          );
        },
        size: 250,
      },
      {
        id: 'phone',
        header: 'Phone',
        accessorFn: (contact) => getPrimaryPhone(contact),
        cell: ({ row }) => {
          const phone = getPrimaryPhone(row.original);

          if (!phone) {
            return (
              <span className="text-gray-400 dark:text-gray-500">No phone</span>
            );
          }

          return (
            <div className="flex items-center gap-2">
              <Phone className="h-4 w-4 text-gray-400" />
              <a
                href={`tel:${phone}`}
                className="text-gray-900 dark:text-gray-100 hover:text-blue-600 dark:hover:text-blue-400 text-sm"
                onClick={(e) => e.stopPropagation()}
              >
                {phone}
              </a>
            </div>
          );
        },
        size: 200,
      },
      {
        id: 'company',
        header: 'Company',
        accessorKey: 'company',
        cell: ({ row }) => {
          const company = row.original.company;

          if (!company) {
            return (
              <span className="text-gray-400 dark:text-gray-500">
                No company
              </span>
            );
          }

          return (
            <div className="flex items-center gap-2">
              <Building className="h-4 w-4 text-gray-400" />
              <span className="text-sm text-gray-900 dark:text-gray-100">
                {company}
              </span>
            </div>
          );
        },
        size: 200,
      },
      {
        id: 'job_title',
        header: 'Job Title',
        accessorKey: 'job_title',
        cell: ({ getValue }) => {
          const jobTitle = getValue() as string;

          if (!jobTitle) {
            return (
              <span className="text-gray-400 dark:text-gray-500">No title</span>
            );
          }

          return (
            <Badge variant="secondary" className="text-xs">
              {jobTitle}
            </Badge>
          );
        },
        size: 150,
      },
      {
        id: 'tags',
        header: 'Tags',
        accessorKey: 'tags',
        cell: ({ getValue }) => {
          const tags = getValue() as string[] | undefined;

          if (!tags || tags.length === 0) {
            return (
              <span className="text-gray-400 dark:text-gray-500">No tags</span>
            );
          }

          return (
            <div className="flex flex-wrap gap-1">
              {tags.slice(0, 2).map((tag) => (
                <Badge key={tag} variant="outline" className="text-xs">
                  {tag}
                </Badge>
              ))}
              {tags.length > 2 && (
                <Badge variant="outline" className="text-xs">
                  +{tags.length - 2}
                </Badge>
              )}
            </div>
          );
        },
        size: 150,
      },
      {
        id: 'created_at',
        header: 'Created',
        accessorKey: 'created_at',
        cell: ({ getValue }) => {
          const date = getValue() as string;

          if (!date) return null;

          return (
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {new Date(date).toLocaleDateString()}
            </span>
          );
        },
        size: 100,
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => {
          const contact = row.original;

          return (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                  <MoreHorizontal className="h-4 w-4" />
                  <span className="sr-only">Open menu</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  onClick={() => {
                    onContactView?.(contact.id);
                    analytics.trackContactView(contact.id);
                  }}
                >
                  <Eye className="mr-2 h-4 w-4" />
                  View details
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    // Handle edit action
                    analytics.trackContactAction('edit', contact.id);
                  }}
                >
                  <Edit2 className="mr-2 h-4 w-4" />
                  Edit contact
                </DropdownMenuItem>
                {onEnhanceContact && (
                  <DropdownMenuItem
                    onClick={() => {
                      onEnhanceContact(contact.id);
                      analytics.trackContactAction('enhance', contact.id);
                    }}
                  >
                    <User className="mr-2 h-4 w-4" />
                    Enhance with AI
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-red-600 dark:text-red-400"
                  onClick={() => actions.deleteContact(contact)}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete contact
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          );
        },
        enableSorting: false,
        enableHiding: false,
        size: 60,
      },
    ],
    [actions, analytics, onContactView, onEnhanceContact]
  );

  // Filter data based on search
  const filteredData = useMemo(() => {
    if (!searchTerm) return contacts;

    const searchLower = searchTerm.toLowerCase();
    return contacts.filter((contact) => {
      const name = getDisplayName(contact).toLowerCase();
      const email = getPrimaryEmail(contact).toLowerCase();
      const phone = getPrimaryPhone(contact);
      const company = (contact.company || '').toLowerCase();
      const jobTitle = (contact.job_title || '').toLowerCase();

      return (
        name.includes(searchLower) ||
        email.includes(searchLower) ||
        phone.includes(searchLower) ||
        company.includes(searchLower) ||
        jobTitle.includes(searchLower)
      );
    });
  }, [contacts, searchTerm]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        <span className="ml-2 text-gray-600 dark:text-gray-400">
          Loading contacts...
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <p className="text-red-600 dark:text-red-400 mb-2">
            Error loading contacts
          </p>
          <p className="text-gray-600 dark:text-gray-400 text-sm">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <VirtualizedDataTable
        columns={columns}
        data={filteredData}
        searchColumn="name"
        searchPlaceholder="Search contacts by name, email, company..."
        virtualized={true}
        estimatedRowHeight={64}
        overscan={5}
        pageSize={pageSize}
        showColumnStats={false}
        showFooterStats={true}
        columnCalculations={columnCalculations}
        onCalculationChange={(columnId, calculationType) => {
          setColumnCalculations((prev) => ({
            ...prev,
            [columnId]: calculationType,
          }));
        }}
        persistentSettings={{
          key: 'contact-table',
          onSettingsChange: async (settings) => {
            // Save page size changes to settings using IPC
            if (settings.pageSize && settings.pageSize !== pageSize) {
              try {
                await window.api.invoke('settings:update', {
                  contactsPerPage: settings.pageSize,
                });
                setPageSize(settings.pageSize);
              } catch (error) {
                logger.error('Failed to save page size setting');
              }
            }
          },
        }}
      />

      {/* Delete Confirmation Modal */}
      {actions.deleteModalContact && (
        <ConfirmationModal
          isOpen={!!actions.deleteModalContact}
          onClose={() => actions.setDeleteModalContact(null)}
          onConfirm={() => {
            if (actions.deleteModalContact) {
              actions.confirmDeleteContact(actions.deleteModalContact);
            }
          }}
          title="Delete Contact"
          message={`Are you sure you want to delete ${actions.deleteModalContact.first_name} ${actions.deleteModalContact.last_name}? This action cannot be undone.`}
          confirmText="Delete"
          variant="danger"
        />
      )}
    </div>
  );
};
