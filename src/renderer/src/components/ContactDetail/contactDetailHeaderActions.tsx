// SPDX-License-Identifier: EUPL-1.2
/**
 * Builds the action buttons for the contact detail page header.
 *
 * A plain builder rather than a component: `DetailPageHeader` takes actions as
 * data, so this stays a function returning that array. Split out of
 * `pages/ContactDetail.tsx` to keep it under the 500-line file limit enforced
 * by `npm run check:components`.
 */
import { Edit, FileText, Tag as TagIcon, Trash2 } from 'lucide-react';

import { Button } from '../../ui';
import { AddTagDialog } from './components/AddTagDialog';
import type { Contact } from '../../types/contacts';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export interface ContactDetailHeaderActionsOptions {
  t: Translate;
  contactId: string;
  contact: Contact | null;
  isAddTagDialogOpen: boolean;
  setIsAddTagDialogOpen: (open: boolean) => void;
  onAddNote: () => void;
  onAddTag: () => void;
  onTagsUpdated: () => void;
  onRequestDelete: () => void;
  onEdit: () => void;
}

export const buildContactDetailHeaderActions = ({
  t,
  contactId,
  contact,
  isAddTagDialogOpen,
  setIsAddTagDialogOpen,
  onAddNote,
  onAddTag,
  onTagsUpdated,
  onRequestDelete,
  onEdit,
}: ContactDetailHeaderActionsOptions) => [
  {
    label: t('contacts.addNote'),
    icon: <FileText className="mr-2 h-4 w-4" />,
    onClick: onAddNote,
    'data-testid': 'contact-add-note-button',
  },
  {
    label: t('contacts.addTag'),
    icon: <TagIcon className="mr-2 h-4 w-4" />,
    onClick: onAddTag,
    'data-testid': 'contact-add-tag-button',
    render: () => (
      <AddTagDialog
        open={isAddTagDialogOpen}
        onOpenChange={setIsAddTagDialogOpen}
        entityId={contactId}
        currentTags={contact?.tags || []}
        onTagsUpdated={onTagsUpdated}
        t={t}
        trigger={
          <Button
            variant="outline"
            size="sm"
            data-testid="contact-add-tag-button"
          >
            <TagIcon className="mr-2 h-4 w-4" />
            {t('contacts.addTag')}
          </Button>
        }
      />
    ),
  },
  {
    label: t('common.delete'),
    icon: <Trash2 className="mr-2 h-4 w-4" />,
    onClick: onRequestDelete,
    variant: 'outline' as const,
    className: 'text-destructive hover:text-destructive',
    'data-testid': 'contact-delete-button',
  },
  {
    label: t('contacts.editContact'),
    icon: <Edit className="mr-2 h-4 w-4" />,
    onClick: onEdit,
    'data-testid': 'contact-edit-button',
  },
];
