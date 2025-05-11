import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle, MoreHorizontal, User, Loader2, AlertCircle } from 'lucide-react';
import { createColumnHelper, ColumnDef } from '@tanstack/react-table';

import { Contact } from '../types';
import { Avatar, AvatarFallback } from './ui/avatar';
import { Button } from './ui/button';
import { DataTable } from './ui/data-table';
import { DataTableColumnHeader } from './ui/data-table-column-header';
import { Input } from './ui/input';
import { Alert, AlertDescription } from './ui/alert';

interface ContactTableProps {
  contacts: Contact[];
  isLoading: boolean;
  error?: string | null;
  onCreateContact?: () => void;
  onUpdateContact?: (id: string, data: Partial<Contact>) => void;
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

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setValue(e.target.value);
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
    setIsSubmitting(true);
    try {
      updateData(original.id, id, value);
    } finally {
      setIsSubmitting(false);
      setIsEditing(false);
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
    }
  };

  return (
    <div className="relative">
      {isEditing ? (
        <Input 
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          className="h-8 w-full py-1 px-2"
          autoFocus
          disabled={isSubmitting}
        />
      ) : (
        <div 
          className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800 cursor-text"
          onDoubleClick={() => setIsEditing(true)}
        >
          <span className="truncate">{value || '-'}</span>
        </div>
      )}
    </div>
  );
};

const ContactTable: React.FC<ContactTableProps> = ({
  contacts,
  isLoading,
  error,
  onCreateContact,
  onUpdateContact,
  onRetry,
}) => {
  const columnHelper = createColumnHelper<Contact>();

  const handleUpdateData = async (contactId: string, columnId: string, value: string) => {
    try {
      if (!onUpdateContact) return;
      const data: Partial<Contact> = {};
      if (columnId === 'first' || columnId === 'last') {
        data[columnId === 'first' ? 'first_name' : 'last_name'] = value;
      } else {
        data[columnId] = value;
      }
      await onUpdateContact(contactId, data);
    } catch (error) {
      window.api.log('error', `Error updating contact: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const columns = useMemo<ColumnDef<Contact, any>[]>(
    () => [
      // Avatar + name column
      columnHelper.accessor((row) => {
        const first = row.first_name || '';
        const last = row.last_name || '';
        return { first, last, full: `${first} ${last}`.trim() }; 
      }, {
        id: 'name',
        header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
        cell: ({ row }) => {
          const contact = row.original;
          const nameData = row.getValue('name') as { first: string, last: string, full: string };
          const fullName = nameData.full || 'Unnamed Contact';
          return (
            <div className="flex items-center gap-2">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-primary/10 text-primary">
                  {fullName.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col">
                <Link
                  to={`/contacts/${contact.id}`}
                  className="font-medium hover:underline"
                >
                  {fullName}
                </Link>
                <EditableCell 
                  value={nameData.first} 
                  row={{ index: row.index, original: contact }} 
                  column={{ id: 'first' }} 
                  updateData={handleUpdateData} 
                />
                <EditableCell 
                  value={nameData.last} 
                  row={{ index: row.index, original: contact }} 
                  column={{ id: 'last' }} 
                  updateData={handleUpdateData} 
                />
              </div>
            </div>
          );
        },
        enableSorting: true,
      }),
      
      // Email column
      columnHelper.accessor('email', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="Email" />,
        cell: ({ row }) => {
          const email = row.getValue('email') as string;
          return (
            <EditableCell 
              value={email} 
              row={row} 
              column={{ id: 'email' }} 
              updateData={handleUpdateData} 
            />
          );
        },
      }),
      
      // Phone column
      columnHelper.accessor('phone', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="Phone" />,
        cell: ({ row }) => {
          const phone = row.getValue('phone') as string;
          return (
            <EditableCell 
              value={phone} 
              row={row} 
              column={{ id: 'phone' }} 
              updateData={handleUpdateData} 
            />
          );
        },
      }),
      
      // Company column
      columnHelper.accessor('company', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="Company" />,
        cell: ({ row }) => {
          const company = row.getValue('company') as string;
          return (
            <EditableCell 
              value={company} 
              row={row} 
              column={{ id: 'company' }} 
              updateData={handleUpdateData} 
            />
          );
        },
      }),
      
      // Actions column
      columnHelper.display({
        id: 'actions',
        cell: ({ row }) => {
          const contact = row.original;
          return (
            <div className="flex justify-end">
              <Button
                variant="ghost"
                size="icon"
                asChild
              >
                <Link to={`/contacts/${contact.id}`}>
                  <MoreHorizontal className="h-4 w-4" />
                  <span className="sr-only">View {contact.first_name}</span>
                </Link>
              </Button>
            </div>
          );
        },
      }),
    ],
    [columnHelper, handleUpdateData]
  );

  // Render loading, error or empty states
  const renderTableContent = () => {
    if (isLoading) {
      return (
        <div className="flex flex-col items-center justify-center py-12 space-y-4">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
          <p className="text-muted-foreground text-lg">Loading contacts...</p>
        </div>
      );
    }

    if (error) {
      return (
        <div className="py-8">
          <Alert variant="destructive" className="mb-4">
            <AlertCircle className="h-4 w-4 mr-2" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
          {onRetry && (
            <div className="flex justify-center mt-4">
              <Button onClick={onRetry} variant="outline">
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
          <User className="h-10 w-10 text-muted-foreground" />
          <p className="text-muted-foreground text-lg">No contacts found</p>
          {onCreateContact && (
            <Button onClick={onCreateContact} variant="outline">
              <PlusCircle className="mr-2 h-4 w-4" />
              Add Your First Contact
            </Button>
          )}
        </div>
      );
    }

    return (
      <DataTable
        columns={columns}
        data={contacts}
        searchColumn="name.full"
        searchPlaceholder="Search contacts..."
      />
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between">
        <div className="flex gap-2">
          {/* Export & Filter buttons would go here */}
        </div>
      </div>
      
      {renderTableContent()}
    </div>
  );
};

export default ContactTable;
