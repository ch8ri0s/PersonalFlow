// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactTableColumns Hook
 * Provides column definitions for the VirtualizedContactTable.
 * Extracted to keep the main component file under size limits.
 */

import React, { useMemo } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { useTranslation } from '../../hooks';
import {
  MoreHorizontal,
  Mail,
  Phone,
  Building,
  User,
  Edit2,
  Trash2,
  Eye,
  ShieldCheck,
  ShieldAlert,
  ShieldQuestion,
  CalendarDays,
  CalendarClock,
  CircleDashed,
} from 'lucide-react';
import { Contact } from '../../types/contacts';
import { verificationStatus } from '../../utils/staleness';
import { Button, Badge, Avatar, AvatarImage, AvatarFallback } from '../ui';
import { Link } from 'react-router-dom';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '../ui';
import { HighlightedText } from '../shared/HighlightedText';
import type { HighlightRanges } from '../../hooks/domain/useContactTextSearch';

interface UseContactTableColumnsProps {
  navigate: (path: string) => void;
  onEditContact?: (contact: Contact) => void;
  onEnhanceContact?: (contactId: string) => void;
  deleteContact: (contact: Contact) => void;
  trackContactView: (contactId: string) => void;
  trackContactAction: (action: string, contactId: string) => void;
  /** Callback when a tag badge is clicked (opens graph mode centered on the tag) */
  onTagClick?: (tagName: string) => void;
  /** Map of contact IDs to their highlight ranges for search result highlighting */
  highlightMap?: Map<string, HighlightRanges>;
}

// Helper functions
const getInitials = (contact: Contact): string => {
  const first = contact.firstName?.[0] || '';
  const last = contact.lastName?.[0] || '';
  return `${first}${last}`.toUpperCase() || '?';
};

const getDisplayName = (contact: Contact): string => {
  if (contact.displayName && contact.displayName !== 'Unnamed Contact') {
    return contact.displayName;
  }
  const firstName = contact.firstName || '';
  const lastName = contact.lastName || '';
  const fullName = `${firstName} ${lastName}`.trim();
  if (fullName) return fullName;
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

export const useContactTableColumns = ({
  navigate,
  onEditContact,
  onEnhanceContact,
  deleteContact,
  trackContactView,
  trackContactAction,
  onTagClick,
  highlightMap,
}: UseContactTableColumnsProps): ColumnDef<Contact>[] => {
  const { tContacts, tAccessibility } = useTranslation();
  return useMemo<ColumnDef<Contact>[]>(
    () => [
      {
        id: 'select',
        header: ({ table }) => (
          <input
            data-testid="virtualized-contact-table-select-all"
            type="checkbox"
            aria-label={tAccessibility('selectAllContacts')}
            className="h-4 w-4 rounded border-border text-action-primary focus:ring-ring"
            checked={table.getIsAllPageRowsSelected()}
            onChange={(e) => table.toggleAllPageRowsSelected(e.target.checked)}
          />
        ),
        cell: ({ row }) => {
          const contact = row.original;
          const fullName =
            [contact.firstName, contact.lastName]
              .filter(Boolean)
              .join(' ')
              .trim() ||
            contact.email ||
            contact.id;
          return (
            <input
              data-testid={`virtualized-contact-table-select-${contact.id}`}
              type="checkbox"
              aria-label={tAccessibility('selectContact', { name: fullName })}
              className="h-4 w-4 rounded border-border text-action-primary focus:ring-ring"
              checked={row.getIsSelected()}
              onChange={(e) => row.toggleSelected(e.target.checked)}
            />
          );
        },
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
            <div
              className="cursor-pointer"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey) {
                  e.preventDefault();
                  e.stopPropagation();
                  row.toggleSelected();
                }
              }}
            >
              <Avatar
                className="h-8 w-8"
                data-testid={`virtualized-contact-table-avatar-${contact.id}`}
              >
                <AvatarImage
                  src={contact.avatarUrl || undefined}
                  alt={getDisplayName(contact)}
                />
                <AvatarFallback className="text-xs bg-action-accent text-action-primary dark:bg-action-primary/20 dark:text-action-primary">
                  {getInitials(contact)}
                </AvatarFallback>
              </Avatar>
            </div>
          );
        },
        enableSorting: false,
        size: 60,
      },
      {
        id: 'name',
        header: tContacts('name'),
        accessorFn: (contact) => getDisplayName(contact),
        cell: ({ row }) => {
          const contact = row.original;
          const displayName = getDisplayName(contact);
          const highlights = highlightMap?.get(contact.id);
          return (
            <div
              className="flex flex-col"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey) {
                  e.preventDefault();
                  e.stopPropagation();
                  row.toggleSelected();
                }
              }}
            >
              <Link
                data-testid={`virtualized-contact-table-name-${contact.id}`}
                to={`/contacts/${contact.id}`}
                className="font-medium text-foreground hover:text-action-primary text-left transition-colors"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey) {
                    e.preventDefault();
                  }
                }}
              >
                {highlights?.name && highlights.name.length > 0 ? (
                  <HighlightedText
                    text={displayName}
                    highlightRanges={highlights.name}
                  />
                ) : (
                  displayName
                )}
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
        header: tContacts('email'),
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
                className="text-action-primary hover:underline text-sm"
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
        header: tContacts('phone'),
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
                className="text-foreground hover:text-action-primary text-sm"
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
        header: tContacts('company'),
        accessorKey: 'company',
        cell: ({ row }) => {
          const contact = row.original;
          const company = contact.company;
          const highlights = highlightMap?.get(contact.id);
          if (!company) {
            return <span className="text-muted-foreground text-sm">-</span>;
          }
          const companyContent =
            highlights?.company && highlights.company.length > 0 ? (
              <HighlightedText
                text={company}
                highlightRanges={highlights.company}
              />
            ) : (
              company
            );
          return (
            <div className="flex items-center gap-2">
              <Building className="h-4 w-4 text-muted-foreground" />
              {contact.companyId ? (
                <Link
                  data-testid={`virtualized-contact-table-company-${contact.id}`}
                  to={`/companies/${contact.companyId}`}
                  className="text-sm text-foreground hover:text-action-primary transition-colors"
                  onClick={(e) => e.stopPropagation()}
                >
                  {companyContent}
                </Link>
              ) : (
                <span
                  data-testid={`virtualized-contact-table-company-${contact.id}`}
                  className="text-sm text-foreground"
                >
                  {companyContent}
                </span>
              )}
            </div>
          );
        },
        size: 200,
      },
      {
        id: 'jobTitle',
        header: tContacts('jobTitle'),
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
        header: tContacts('tags'),
        accessorKey: 'tags',
        cell: ({ row, getValue }) => {
          const contact = row.original;
          const rawTags = getValue();
          const tags = Array.isArray(rawTags) ? rawTags : undefined;
          if (!tags || tags.length === 0) {
            return <span className="text-muted-foreground text-sm">-</span>;
          }
          return (
            <div
              className="flex flex-wrap gap-1"
              data-testid={`virtualized-contact-table-tags-${contact.id}`}
            >
              {tags.slice(0, 2).map((tag) => (
                <Badge
                  key={tag}
                  variant="secondary"
                  className={`text-xs${onTagClick ? ' cursor-pointer hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors' : ''}`}
                  onClick={
                    onTagClick
                      ? (e) => {
                          e.stopPropagation();
                          onTagClick(tag);
                        }
                      : undefined
                  }
                >
                  {tag}
                </Badge>
              ))}
              {tags.length > 2 && (
                <Badge variant="secondary" className="text-xs">
                  +{tags.length - 2}
                </Badge>
              )}
            </div>
          );
        },
        size: 150,
      },
      {
        // Story 55.3: verification-staleness column. `id` is the DB order key
        // forwarded to getByType (dedicated stalest-first branch in
        // EntityQueryBuilder). Staleness is conveyed by icon + TEXT + aria-label
        // — never color alone (a11y).
        id: 'verification_staleness',
        header: tContacts('lastVerified'),
        accessorFn: (contact) => contact.lastVerifiedAt ?? null,
        cell: ({ row }) => {
          const contact = row.original;
          const status = verificationStatus(contact.lastVerifiedAt);
          const dateText = contact.lastVerifiedAt
            ? new Date(contact.lastVerifiedAt).toLocaleDateString()
            : null;

          let StatusIcon = ShieldQuestion;
          let text = tContacts('neverVerified');
          let ariaLabel = tContacts('neverVerified');
          if (status === 'stale' && dateText) {
            StatusIcon = ShieldAlert;
            text = dateText;
            ariaLabel = tContacts('verifiedStaleOn', { date: dateText });
          } else if (status === 'fresh' && dateText) {
            StatusIcon = ShieldCheck;
            text = dateText;
            ariaLabel = tContacts('verifiedOn', { date: dateText });
          }

          return (
            <div
              className="flex items-center gap-2"
              data-testid={`virtualized-contact-table-verification-${contact.id}`}
              aria-label={ariaLabel}
            >
              <StatusIcon
                className="h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="text-sm text-foreground">{text}</span>
            </div>
          );
        },
        size: 160,
      },
      {
        // Story 55.5: last-interaction column. `id` is the DB order key
        // forwarded to getByType (dedicated most-recent-first branch in
        // EntityQueryBuilder; never-interacted sorts last). Recency is conveyed
        // by icon + TEXT + aria-label — never color alone (a11y).
        id: 'last_interaction',
        header: tContacts('lastInteraction'),
        accessorFn: (contact) => contact.lastInteractionAt ?? null,
        cell: ({ row }) => {
          const contact = row.original;
          const at = contact.lastInteractionAt;
          if (!at) {
            return (
              <div
                className="flex items-center gap-2"
                data-testid={`virtualized-contact-table-interaction-${contact.id}`}
                aria-label={tContacts('noInteraction')}
              >
                <CircleDashed
                  className="h-4 w-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="text-sm text-muted-foreground">
                  {tContacts('noInteraction')}
                </span>
              </div>
            );
          }

          const dateText = new Date(at).toLocaleDateString();
          let InteractionIcon = CalendarClock;
          let labelKey = 'interactionOn';
          if (contact.lastInteractionType === 'email') {
            InteractionIcon = Mail;
            labelKey = 'interactionEmailedOn';
          } else if (contact.lastInteractionType === 'meeting') {
            InteractionIcon = CalendarDays;
            labelKey = 'interactionMetOn';
          }
          const text = tContacts(labelKey, { date: dateText });

          return (
            <div
              className="flex items-center gap-2"
              data-testid={`virtualized-contact-table-interaction-${contact.id}`}
              aria-label={text}
            >
              <InteractionIcon
                className="h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="text-sm text-foreground">{text}</span>
            </div>
          );
        },
        size: 180,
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
                    trackContactView(contact.id);
                  }}
                >
                  <Eye className="mr-2 h-4 w-4" />
                  View details
                </DropdownMenuItem>
                <DropdownMenuItem
                  data-testid={`virtualized-contact-table-edit-${contact.id}`}
                  onClick={() => {
                    onEditContact?.(contact);
                    trackContactAction('edit', contact.id);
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
                      trackContactAction('enhance', contact.id);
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
                  onClick={() => deleteContact(contact)}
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
    [
      navigate,
      onEditContact,
      onEnhanceContact,
      deleteContact,
      trackContactView,
      trackContactAction,
      onTagClick,
      highlightMap,
      tContacts,
      tAccessibility,
    ]
  );
};

// Export helper functions for use in other components
export { getDisplayName, getInitials, getPrimaryEmail, getPrimaryPhone };
