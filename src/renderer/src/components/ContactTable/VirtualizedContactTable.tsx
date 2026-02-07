import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { ColumnDef, RowSelectionState } from '@tanstack/react-table';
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
import { Button, Badge, Avatar, AvatarImage, AvatarFallback } from '../ui';
import { Link, useNavigate } from 'react-router-dom';
import { VirtualizedDataTable } from '../ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '../ui';
import { useContactTableActions } from './hooks/useContactTableActions';
import { useContactTableAnalytics } from '../ContactTable.analytics';
import { ConfirmationModal } from '../ui';
import { useColumnPersistence } from '../../hooks';
import { BulkActionsToolbar } from './BulkActionsToolbar';
import { BulkDeleteDialog } from './BulkDeleteDialog';
import { BulkAddTagsDialog, TagOperation } from './BulkAddTagsDialog';
import { BulkExportDialog, ExportFormat } from './BulkExportDialog';
import { useContactBulkOperations } from '../../hooks/domain/useContactBulkOperations';
import { useTranslation, useToast } from '../../hooks';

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
  onEditContact?: (contact: Contact) => void;
  /** Callback when user wants to create contact from search term (empty state) */
  onCreateFromSearch?: (searchTerm: string) => void;
  /** Callback when bulk operation completes (for refresh) */
  onBulkOperationComplete?: () => void;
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
  onEditContact,
  onCreateFromSearch,
  onBulkOperationComplete,
}) => {
  const navigate = useNavigate();
  const { t, tContacts } = useTranslation();
  const toast = useToast();
  const [pageSize, setPageSize] = useState(20);
  const [columnCalculations, setColumnCalculations] = useState<{
    [key: string]: string;
  }>({});

  // Row selection state
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});

  // Bulk operations state
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);
  const [bulkTagsDialogOpen, setBulkTagsDialogOpen] = useState(false);
  const [bulkExportDialogOpen, setBulkExportDialogOpen] = useState(false);
  const [availableTags, setAvailableTags] = useState<string[]>([]);

  // Bulk operations hook
  const bulkOps = useContactBulkOperations();

  // Get selected contact IDs
  const selectedContactIds = useMemo(() => {
    return Object.keys(rowSelection)
      .filter((key) => rowSelection[key])
      .map((index) => contacts[parseInt(index)]?.id)
      .filter(Boolean) as string[];
  }, [rowSelection, contacts]);

  const selectedCount = selectedContactIds.length;

  // Clear selection
  const handleClearSelection = useCallback(() => {
    setRowSelection({});
  }, []);

  // Fetch available tags when tags dialog opens
  useEffect(() => {
    if (bulkTagsDialogOpen) {
      window.kg.contact
        .getAvailableTags({ limit: 50 })
        .then((result: { success: boolean; data?: { tags: string[] } }) => {
          if (result?.success && result.data?.tags) {
            setAvailableTags(result.data.tags);
          }
        })
        .catch(() => {
          // Ignore errors, just won't show suggestions
        });
    }
  }, [bulkTagsDialogOpen]);

  // Bulk delete handler
  const handleBulkDelete = useCallback(async () => {
    const result = await bulkOps.bulkDelete(selectedContactIds);
    setBulkDeleteDialogOpen(false);

    if (result) {
      if (result.failed === 0) {
        toast.success(
          tContacts('bulkActions.deleteSuccess', {
            count: result.successful,
          }) || `Successfully deleted ${result.successful} contacts`
        );
      } else {
        toast.warning(
          tContacts('bulkActions.deletePartial', {
            successful: result.successful,
            total: result.total,
            failed: result.failed,
          }) ||
            `Deleted ${result.successful} of ${result.total} contacts. ${result.failed} failed.`
        );
      }
      handleClearSelection();
      onBulkOperationComplete?.();
    }
  }, [
    selectedContactIds,
    bulkOps,
    tContacts,
    handleClearSelection,
    onBulkOperationComplete,
    toast,
  ]);

  // Bulk tag update handler
  const handleBulkUpdateTags = useCallback(
    async (tags: string[], operation: TagOperation) => {
      const result = await bulkOps.bulkUpdateTags(
        selectedContactIds,
        tags,
        operation
      );
      setBulkTagsDialogOpen(false);

      if (result) {
        if (result.failed === 0) {
          toast.success(
            tContacts('bulkActions.tagsSuccess', {
              count: result.successful,
            }) || `Successfully updated tags for ${result.successful} contacts`
          );
        } else {
          toast.warning(
            tContacts('bulkActions.tagsPartial', {
              successful: result.successful,
              total: result.total,
              failed: result.failed,
            }) ||
              `Updated tags for ${result.successful} of ${result.total} contacts. ${result.failed} failed.`
          );
        }
        handleClearSelection();
        onBulkOperationComplete?.();
      }
    },
    [
      selectedContactIds,
      bulkOps,
      tContacts,
      handleClearSelection,
      onBulkOperationComplete,
      toast,
    ]
  );

  // Bulk export handler
  const handleBulkExport = useCallback(
    async (format: ExportFormat) => {
      const result = await bulkOps.bulkExport(selectedContactIds, format);
      setBulkExportDialogOpen(false);

      if (result) {
        // Handle the export data based on format
        let blob: Blob;
        let filename: string;

        if (format === 'csv' && result.headers && result.rows) {
          const csvContent = [
            result.headers.join(','),
            ...result.rows.map((row: string[]) =>
              row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')
            ),
          ].join('\n');
          blob = new Blob([csvContent], { type: 'text/csv' });
          filename = `contacts-export-${Date.now()}.csv`;
        } else if (format === 'vcard' && result.content) {
          blob = new Blob([result.content], { type: 'text/vcard' });
          filename = `contacts-export-${Date.now()}.vcf`;
        } else if (format === 'json') {
          blob = new Blob(
            [JSON.stringify(result.contacts || result, null, 2)],
            {
              type: 'application/json',
            }
          );
          filename = `contacts-export-${Date.now()}.json`;
        } else {
          return;
        }

        // Download the file
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        toast.success(
          tContacts('bulkActions.exportSuccess', {
            count: result.exportedCount,
          }) || `Successfully exported ${result.exportedCount} contacts`
        );
        handleClearSelection();
      }
    },
    [selectedContactIds, bulkOps, tContacts, handleClearSelection, toast]
  );

  // Load page size from settings using IPC
  useEffect(() => {
    const loadSettings = async () => {
      try {
        const response = await window.kg.invoke('kg:settings:get-all');
        if (response?.success && response.data?.contactsPerPage) {
          setPageSize(response.data.contactsPerPage);
        }
      } catch {
        logger.error('Failed to load settings');
      }
    };

    loadSettings();
  }, []);

  // Column persistence
  useColumnPersistence({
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
    searchQuery: '',
    appliedFilters: {
      tags: [],
      companies: [],
    },
    sortField: '',
    sortDirection: 'asc',
  });

  // Helper functions
  const getInitials = (contact: Contact): string => {
    const first = contact.firstName?.[0] || '';
    const last = contact.lastName?.[0] || '';
    return `${first}${last}`.toUpperCase() || '?';
  };

  const getDisplayName = (contact: Contact): string => {
    // Prefer displayName (from entity.name) over firstName/lastName
    // entity.name is populated during creation and contains the canonical name
    if (contact.displayName && contact.displayName !== 'Unnamed Contact') {
      return contact.displayName;
    }

    // Fallback to firstName/lastName if displayName is missing
    const firstName = contact.firstName || '';
    const lastName = contact.lastName || '';
    const fullName = `${firstName} ${lastName}`.trim();
    if (fullName) return fullName;

    // Fallback to primary email (inline to avoid useMemo dependency issues)
    const primaryEmail =
      contact.emails?.find((e) => e.isPrimary)?.email ||
      contact.emails?.[0]?.email ||
      contact.email ||
      '';
    if (primaryEmail) return primaryEmail;

    return 'Unnamed Contact';
  };

  const getPrimaryEmail = (contact: Contact): string => {
    return (
      contact.emails?.find((e) => e.isPrimary)?.email ||
      contact.emails?.[0]?.email ||
      contact.email ||
      ''
    );
  };

  const getPrimaryPhone = (contact: Contact): string => {
    return (
      contact.phones?.find((p) => p.isPrimary)?.phone ||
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
            data-testid="virtualized-contact-table-select-all"
            type="checkbox"
            className="h-4 w-4 rounded border-border text-blue-primary focus:ring-ring"
            checked={table.getIsAllPageRowsSelected()}
            onChange={(e) => table.toggleAllPageRowsSelected(e.target.checked)}
          />
        ),
        cell: ({ row }) => (
          <input
            data-testid={`virtualized-contact-table-select-${row.original.id}`}
            type="checkbox"
            className="h-4 w-4 rounded border-border text-blue-primary focus:ring-ring"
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
            <Avatar
              className="h-8 w-8"
              data-testid={`virtualized-contact-table-avatar-${contact.id}`}
            >
              <AvatarImage
                src={contact.avatarUrl || undefined}
                alt={getDisplayName(contact)}
              />
              <AvatarFallback className="text-xs bg-blue-accent text-blue-primary dark:bg-blue-primary/20 dark:text-blue-primary">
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
              <Link
                data-testid={`virtualized-contact-table-name-${contact.id}`}
                to={`/contacts/${contact.id}`}
                className="font-medium text-foreground hover:text-blue-primary text-left transition-colors"
              >
                {displayName}
              </Link>
              {contact.displayName && contact.displayName !== displayName && (
                <span className="text-xs text-muted-foreground">
                  "{contact.displayName}"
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
          const contact = row.original;
          const email = getPrimaryEmail(contact);

          if (!email) {
            return <span className="text-muted-foreground text-sm">-</span>;
          }

          return (
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-muted-foreground" />
              <a
                data-testid={`virtualized-contact-table-email-${contact.id}`}
                href={`mailto:${email}`}
                className="text-blue-primary hover:underline text-sm"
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
          const contact = row.original;
          const phone = getPrimaryPhone(contact);

          if (!phone) {
            return <span className="text-muted-foreground text-sm">-</span>;
          }

          return (
            <div className="flex items-center gap-2">
              <Phone className="h-4 w-4 text-muted-foreground" />
              <a
                data-testid={`virtualized-contact-table-phone-${contact.id}`}
                href={`tel:${phone}`}
                className="text-foreground hover:text-blue-primary text-sm"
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
          const contact = row.original;
          const company = contact.company;

          if (!company) {
            return <span className="text-muted-foreground text-sm">-</span>;
          }

          return (
            <div className="flex items-center gap-2">
              <Building className="h-4 w-4 text-muted-foreground" />
              <span
                data-testid={`virtualized-contact-table-company-${contact.id}`}
                className="text-sm text-foreground"
              >
                {company}
              </span>
            </div>
          );
        },
        size: 200,
      },
      {
        id: 'jobTitle',
        header: 'Job Title',
        accessorKey: 'jobTitle',
        cell: ({ row, getValue }) => {
          const contact = row.original;
          const jobTitle = getValue() as string;

          if (!jobTitle) {
            return <span className="text-muted-foreground text-sm">-</span>;
          }

          return (
            <Badge
              data-testid={`virtualized-contact-table-job-title-${contact.id}`}
              variant="secondary"
              className="text-xs"
            >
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
        cell: ({ row, getValue }) => {
          const contact = row.original;
          const tags = getValue() as string[] | undefined;

          if (!tags || tags.length === 0) {
            return <span className="text-muted-foreground text-sm">-</span>;
          }

          return (
            <div
              className="flex flex-wrap gap-1"
              data-testid={`virtualized-contact-table-tags-${contact.id}`}
            >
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
        cell: ({ row, getValue }) => {
          const contact = row.original;
          const date = getValue() as string;

          if (!date) return null;

          return (
            <span
              data-testid={`virtualized-contact-table-created-${contact.id}`}
              className="text-xs text-muted-foreground"
            >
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
                <Button
                  data-testid={`virtualized-contact-table-actions-${contact.id}`}
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0"
                >
                  <MoreHorizontal className="h-4 w-4" />
                  <span className="sr-only">Open menu</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem
                  data-testid={`virtualized-contact-table-view-${contact.id}`}
                  onClick={() => {
                    navigate(`/contacts/${contact.id}`);
                    analytics.trackContactView(contact.id);
                  }}
                >
                  <Eye className="mr-2 h-4 w-4" />
                  View details
                </DropdownMenuItem>
                <DropdownMenuItem
                  data-testid={`virtualized-contact-table-edit-${contact.id}`}
                  onClick={() => {
                    onEditContact?.(contact);
                    analytics.trackContactAction('edit', contact.id);
                  }}
                >
                  <Edit2 className="mr-2 h-4 w-4" />
                  Edit contact
                </DropdownMenuItem>
                {onEnhanceContact && (
                  <DropdownMenuItem
                    data-testid={`virtualized-contact-table-enhance-${contact.id}`}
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
                  data-testid={`virtualized-contact-table-delete-${contact.id}`}
                  className="text-destructive"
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
    [actions, analytics, navigate, onEnhanceContact, onEditContact]
  );

  if (isLoading) {
    return (
      <div
        className="flex items-center justify-center h-64"
        data-testid="virtualized-contact-table-loading"
      >
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-primary"></div>
        <span className="ml-2 text-muted-foreground">Loading contacts...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="flex items-center justify-center h-64"
        data-testid="virtualized-contact-table-error"
      >
        <div className="text-center">
          <p className="text-destructive mb-2">Error loading contacts</p>
          <p className="text-muted-foreground text-sm">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="space-y-4"
      data-testid="virtualized-contact-table-container"
    >
      {/* Bulk Actions Toolbar */}
      <BulkActionsToolbar
        selectedCount={selectedCount}
        onClearSelection={handleClearSelection}
        onBulkDelete={() => setBulkDeleteDialogOpen(true)}
        onBulkAddTags={() => setBulkTagsDialogOpen(true)}
        onBulkExport={() => setBulkExportDialogOpen(true)}
        isLoading={bulkOps.isLoading}
      />

      <VirtualizedDataTable
        data-testid="virtualized-contact-table"
        columns={columns}
        data={contacts}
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
                await window.kg.invoke('kg:settings:update', {
                  contactsPerPage: settings.pageSize,
                });
                setPageSize(settings.pageSize);
              } catch {
                logger.error('Failed to save page size setting');
              }
            }
          },
        }}
        onCreateFromSearch={onCreateFromSearch}
        createFromSearchLabel={t('accessibility.createAsNewContact')}
        noResultsMessage={t('accessibility.noResultsMatchSearch')}
        clearSearchLabel={t('accessibility.clearSearch')}
        rowSelection={rowSelection}
        onRowSelectionChange={setRowSelection}
      />

      {/* Delete Confirmation Modal */}
      {actions.deleteModalContact && (
        <ConfirmationModal
          data-testid="virtualized-contact-table-delete-modal"
          isOpen={!!actions.deleteModalContact}
          onClose={() => actions.setDeleteModalContact(null)}
          onConfirm={() => {
            if (actions.deleteModalContact) {
              actions.confirmDeleteContact(actions.deleteModalContact);
            }
          }}
          title="Delete Contact"
          message={`Are you sure you want to delete ${actions.deleteModalContact.firstName} ${actions.deleteModalContact.lastName}? This action cannot be undone.`}
          confirmText="Delete"
          variant="danger"
        />
      )}

      {/* Bulk Delete Dialog */}
      <BulkDeleteDialog
        open={bulkDeleteDialogOpen}
        onOpenChange={setBulkDeleteDialogOpen}
        count={selectedCount}
        onConfirm={handleBulkDelete}
        isDeleting={bulkOps.isLoading}
      />

      {/* Bulk Add Tags Dialog */}
      <BulkAddTagsDialog
        open={bulkTagsDialogOpen}
        onOpenChange={setBulkTagsDialogOpen}
        count={selectedCount}
        onConfirm={handleBulkUpdateTags}
        isUpdating={bulkOps.isLoading}
        availableTags={availableTags}
      />

      {/* Bulk Export Dialog */}
      <BulkExportDialog
        open={bulkExportDialogOpen}
        onOpenChange={setBulkExportDialogOpen}
        count={selectedCount}
        onConfirm={handleBulkExport}
        isExporting={bulkOps.isLoading}
      />
    </div>
  );
};
