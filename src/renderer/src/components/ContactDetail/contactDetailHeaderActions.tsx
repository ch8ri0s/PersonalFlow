// SPDX-License-Identifier: EUPL-1.2
/**
 * Builds the action buttons for the contact detail page header.
 *
 * A plain builder rather than a component: `DetailPageHeader` takes actions as
 * data, so this stays a function returning that array. Split out of
 * `pages/ContactDetail.tsx` to keep it under the 500-line file limit enforced
 * by `npm run check:components`.
 *
 * Story 87.5: "Enrich" (first) toggles the LinkedIn column. It is a
 * disclosure button — `aria-expanded`, `aria-controls` only while the column
 * is mounted, the pressed `bg-accent` look while open — named and tooltipped
 * "Enrich from LinkedIn". Icons carry no margin: the button's own gap spaces
 * them, so the icon-only mode stays centred.
 */
import type React from 'react';
import { Edit, FileText, Tag as TagIcon, Trash2 } from 'lucide-react';

import { Button } from '../../ui';
import { cn } from '../../utils/cn';
import { LinkedInIcon } from '../icons/LinkedInIcon';
import type { DetailPageHeaderAction } from '../DetailPage/DetailPageHeader';
import { AddTagDialog } from './components/AddTagDialog';
import { LINKEDIN_COLUMN_ID } from '../../config/shellIds';
import type { Contact } from '../../types/contacts';
import { buildSensitivityAction } from '../privacy/buildSensitivityAction';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** The Enrich button's view of the LinkedIn column owner. */
export interface ContactDetailEnrichState {
  isOpen: boolean;
  /** The column is in the DOM (open or animating closed). */
  isMounted: boolean;
  onToggle: () => void;
  buttonRef: React.Ref<HTMLButtonElement>;
}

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
  /** Story 87.5: the LinkedIn column toggle; omitted, no Enrich action. */
  enrich?: ContactDetailEnrichState;
}

const ICON_CLASS = 'h-4 w-4';

const buildEnrichAction = (
  t: Translate,
  enrich: ContactDetailEnrichState
): DetailPageHeaderAction => ({
  label: t('linkedinTab.column.open'),
  ariaLabel: t('linkedinTab.column.openLabel'),
  tooltip: t('linkedinTab.column.openLabel'),
  icon: <LinkedInIcon className={ICON_CLASS} aria-hidden="true" />,
  onClick: enrich.onToggle,
  ariaExpanded: enrich.isOpen,
  ariaControls: enrich.isMounted ? LINKEDIN_COLUMN_ID : undefined,
  pressed: enrich.isOpen,
  buttonRef: enrich.buttonRef,
  'data-testid': 'contact-enrich-btn',
});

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
  enrich,
}: ContactDetailHeaderActionsOptions): DetailPageHeaderAction[] => [
  ...(enrich ? [buildEnrichAction(t, enrich)] : []),
  buildSensitivityAction(t, contactId, 'contact'),
  {
    label: t('contacts.addNote'),
    icon: <FileText className={ICON_CLASS} />,
    onClick: onAddNote,
    'data-testid': 'contact-add-note-button',
  },
  {
    label: t('contacts.addTag'),
    icon: <TagIcon className={ICON_CLASS} />,
    onClick: onAddTag,
    'data-testid': 'contact-add-tag-button',
    render: (_action, { iconOnly, withTooltip }) => (
      <AddTagDialog
        open={isAddTagDialogOpen}
        onOpenChange={setIsAddTagDialogOpen}
        entityId={contactId}
        currentTags={contact?.tags || []}
        onTagsUpdated={onTagsUpdated}
        t={t}
        trigger={withTooltip(
          <Button
            variant="outline"
            size="sm"
            className={cn(iconOnly && 'w-8 px-0 has-[>svg]:px-0')}
            aria-label={iconOnly ? t('contacts.addTag') : undefined}
            data-icon-only={iconOnly ? '' : undefined}
            data-testid="contact-add-tag-button"
          >
            <TagIcon className={ICON_CLASS} />
            {!iconOnly && t('contacts.addTag')}
          </Button>
        )}
      />
    ),
  },
  {
    label: t('common.delete'),
    icon: <Trash2 className={ICON_CLASS} />,
    onClick: onRequestDelete,
    variant: 'outline' as const,
    className: 'text-destructive hover:text-destructive',
    'data-testid': 'contact-delete-button',
  },
  {
    label: t('contacts.editContact'),
    icon: <Edit className={ICON_CLASS} />,
    onClick: onEdit,
    'data-testid': 'contact-edit-button',
  },
];
