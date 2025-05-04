import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle, MoreHorizontal, Mail, Phone, Building, User } from 'lucide-react';
import { createColumnHelper, ColumnDef } from '@tanstack/react-table';

import { Contact } from '../types';
import { Avatar, AvatarFallback } from './ui/avatar';
import { Button } from './ui/button';
import { DataTable } from './ui/data-table';
import { DataTableColumnHeader } from './ui/data-table-column-header';

interface ContactTableProps {
  contacts: Contact[];
  isLoading: boolean;
  onCreateContact?: () => void;
}

const ContactTable: React.FC<ContactTableProps> = ({
  contacts,
  isLoading,
  onCreateContact,
}) => {
  const getInitials = (contact: Contact) => {
    const first = contact.first_name?.[0] || '';
    const last = contact.last_name?.[0] || '';
    return (first + last).toUpperCase() || '?';
  };

  const columnHelper = createColumnHelper<Contact>();

  const columns = useMemo<ColumnDef<Contact, any>[]>(
    () => [
      columnHelper.accessor((row) => {
        const fullName = `${row.first_name || ''} ${row.last_name || ''}`.trim();
        return fullName || 'Unnamed Contact';
      }, {
        id: 'name',
        header: ({ column }) => <DataTableColumnHeader column={column} title="Name" />,
        cell: ({ row }) => {
          const contact = row.original;
          const fullName = `${contact.first_name || ''} ${contact.last_name || ''}`.trim();
          
          return (
            <Link
              to={`/contacts/${contact.id}`}
              className="flex items-center gap-2 hover:underline"
            >
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-primary text-white">
                  {getInitials(contact)}
                </AvatarFallback>
              </Avatar>
              <span>{fullName || 'Unnamed Contact'}</span>
            </Link>
          );
        },
        enableSorting: true,
        enableHiding: false,
      }),
      columnHelper.accessor('email', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="Email" />,
        cell: ({ row }) => {
          const email = row.getValue('email');
          if (!email) return <span className="text-muted-foreground">-</span>;
          
          return (
            <a
              href={`mailto:${email}`}
              className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
            >
              <Mail className="h-3.5 w-3.5" />
              {String(email)}
            </a>
          );
        },
        enableSorting: true,
        enableHiding: true,
      }),
      columnHelper.accessor('phone', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="Phone" />,
        cell: ({ row }) => {
          const phone = row.getValue('phone');
          if (!phone) return <span className="text-muted-foreground">-</span>;
          
          return (
            <div className="flex items-center gap-1 text-muted-foreground">
              <Phone className="h-3.5 w-3.5" />
              {String(phone)}
            </div>
          );
        },
        enableSorting: true,
        enableHiding: true,
      }),
      columnHelper.accessor((row) => row.company || row.organization, {
        id: 'company',
        header: ({ column }) => <DataTableColumnHeader column={column} title="Company" />,
        cell: ({ row }) => {
          const company = row.original.company || row.original.organization;
          if (!company) return <span className="text-muted-foreground">-</span>;
          
          return (
            <div className="flex items-center gap-1 text-muted-foreground">
              <Building className="h-3.5 w-3.5" />
              {company}
            </div>
          );
        },
        enableSorting: true,
        enableHiding: true,
      }),
      columnHelper.accessor('job_title', {
        header: ({ column }) => <DataTableColumnHeader column={column} title="Job Title" />,
        cell: ({ row }) => {
          const jobTitle = row.getValue('job_title');
          if (!jobTitle) return <span className="text-muted-foreground">-</span>;
          
          return (
            <div className="flex items-center gap-1 text-muted-foreground">
              <User className="h-3.5 w-3.5" />
              {String(jobTitle)}
            </div>
          );
        },
        enableSorting: true,
        enableHiding: true,
      }),
      columnHelper.display({
        id: 'actions',
        cell: ({ row }) => {
          const contact = row.original;
          return (
            <div className="flex justify-end">
              <Link to={`/contacts/${contact.id}/edit`}>
                <Button variant="ghost" size="icon" className="h-8 w-8">
                  <MoreHorizontal className="h-4 w-4" />
                  <span className="sr-only">More options</span>
                </Button>
              </Link>
            </div>
          );
        },
      }),
    ],
    []
  );

  if (isLoading) {
    return (
      <div className="flex h-[300px] items-center justify-center">
        <p>Loading contacts...</p>
      </div>
    );
  }

  if (contacts.length === 0) {
    return (
      <div className="flex h-[300px] flex-col items-center justify-center rounded-md border border-dashed p-8 text-center">
        <div className="mx-auto flex max-w-[420px] flex-col items-center justify-center text-center">
          <User className="h-10 w-10 text-muted-foreground" />
          <h3 className="mt-4 text-lg font-semibold">No contacts found</h3>
          <p className="mb-4 mt-2 text-sm text-muted-foreground">
            You don&apos;t have any contacts yet. Add your first contact to get started.
          </p>
          <Button onClick={onCreateContact}>
            <PlusCircle className="mr-2 h-4 w-4" />
            Add Contact
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={onCreateContact} className="ml-auto">
          <PlusCircle className="mr-2 h-4 w-4" />
          Add Contact
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={contacts}
        searchColumn="name"
        searchPlaceholder="Search contacts..."
        pagination={true}
        pageSize={10}
      />
    </div>
  );
};

export default ContactTable;
