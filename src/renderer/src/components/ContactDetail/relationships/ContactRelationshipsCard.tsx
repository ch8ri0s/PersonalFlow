// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.2 — "Relationships" card on the contact's Information tab.
 *
 * Lists the contact's current person relations, worded from this contact's
 * side (`relationTypes.<type>.<side>`), with the other contact as a link and
 * the date added. Ended relations sit in a collapsed "Past" group with their
 * end date. End needs no confirmation; Delete (soft delete, current or Past)
 * is confirmed once. Changes reach both profiles through `kg:change`.
 */
import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, Plus, UsersRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Card, CardContent, CardHeader } from '../../../ui';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '../../../ui/shadcn/collapsible';
import { useConfirmationModal } from '../../../hooks/ui/useConfirmationModal';
import { useToast } from '../../../hooks/app/useToast';
import { personRelationLabelKey } from '../../../../../shared/relations/personRelationTypes';
import type { ContactPersonRelation } from '../../../ipc/operations/relationOperations';
import { AddRelationshipDialog } from './AddRelationshipDialog';
import {
  useContactRelationships,
  type RelationWriteResult,
} from './useContactRelationships';
import { formatRelationDate } from './formatRelationDate';

export interface ContactRelationshipsCardProps {
  contactId: string;
  /** Display name of the open contact (dialog copy). */
  contactName: string;
}

interface RowProps {
  relation: ContactPersonRelation;
  onEnd?: (relation: ContactPersonRelation) => void;
  onDelete: (relation: ContactPersonRelation) => void;
}

const RelationshipRow: React.FC<RowProps> = ({ relation, onEnd, onDelete }) => {
  const { t } = useTranslation();
  const name = relation.otherContactName || t('contacts.relationships.unnamed');
  const wording = t(
    personRelationLabelKey(relation.relationType, relation.side)
  );
  return (
    <li
      className="flex items-start justify-between gap-3 py-2"
      data-testid={`relationship-row-${relation.relationId}`}
    >
      <div className="min-w-0 text-sm">
        <p>
          <span>{wording}</span>{' '}
          <Link
            to={`/contacts/${relation.otherContactId}`}
            className="font-medium text-primary hover:underline"
          >
            {name}
          </Link>
        </p>
        <p className="text-xs text-muted-foreground">
          {t('contacts.relationships.added', {
            date: formatRelationDate(relation.createdAt),
          })}
          {relation.validTo &&
            !relation.isCurrent &&
            ` · ${t('contacts.relationships.ended', {
              date: formatRelationDate(relation.validTo),
            })}`}
        </p>
      </div>
      <div className="flex shrink-0 gap-1">
        {onEnd && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onEnd(relation)}
            aria-label={t('contacts.relationships.endLabel', {
              relation: wording,
              name,
            })}
          >
            {t('contacts.relationships.end')}
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onDelete(relation)}
          aria-label={t('contacts.relationships.deleteLabel', {
            relation: wording,
            name,
          })}
        >
          {t('contacts.relationships.delete')}
        </Button>
      </div>
    </li>
  );
};

/**
 * End / Delete for a row. On success the row's buttons unmount, so
 * `onDone` moves focus somewhere stable (the card's Add button).
 */
function useRowActions(
  endRelation: (id: string) => Promise<RelationWriteResult>,
  deleteRelation: (id: string) => Promise<RelationWriteResult>,
  onDone: () => void
) {
  const { t } = useTranslation();
  const toast = useToast();
  const { confirm } = useConfirmationModal();

  const handleEnd = async (relation: ContactPersonRelation) => {
    const result = await endRelation(relation.relationId);
    if (result.ok) onDone();
    else toast.error(t('contacts.relationships.endError'));
  };

  const handleDelete = (relation: ContactPersonRelation) => {
    const name =
      relation.otherContactName || t('contacts.relationships.unnamed');
    confirm({
      title: t('contacts.relationships.confirmDeleteTitle'),
      // A Past row is already ended: no "end it instead" advice.
      message: t(
        relation.isCurrent
          ? 'contacts.relationships.confirmDeleteMessage'
          : 'contacts.relationships.confirmDeletePastMessage',
        {
          relation: t(
            personRelationLabelKey(relation.relationType, relation.side)
          ),
          name,
        }
      ),
      confirmText: t('contacts.relationships.delete'),
      cancelText: t('common.cancel'),
      variant: 'danger',
      onConfirm: async () => {
        const result = await deleteRelation(relation.relationId);
        // Deferred: the confirmation closes first and restores its focus.
        if (result.ok) setTimeout(onDone, 0);
        else toast.error(t('contacts.relationships.deleteError'));
      },
    });
  };

  return { handleEnd, handleDelete };
}

export const ContactRelationshipsCard: React.FC<
  ContactRelationshipsCardProps
> = ({ contactId, contactName }) => {
  const { t } = useTranslation();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pastOpen, setPastOpen] = useState(false);
  const relationships = useContactRelationships(contactId);
  const { current, past, loading, loadFailed } = relationships;
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const { handleEnd, handleDelete } = useRowActions(
    relationships.endRelation,
    relationships.deleteRelation,
    () => addButtonRef.current?.focus()
  );

  return (
    <Card data-testid="contact-relationships-card">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UsersRound
            className="h-5 w-5 text-muted-foreground"
            aria-hidden="true"
          />
          <h2 className="text-lg font-semibold">
            {t('contacts.relationships.title')}
          </h2>
        </div>
        <Button
          ref={addButtonRef}
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setDialogOpen(true)}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('contacts.relationships.add')}
        </Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {loading && (
          <p className="text-sm text-muted-foreground">
            {t('contacts.relationships.loading')}
          </p>
        )}
        {!loading && loadFailed && (
          <p className="text-sm text-destructive">
            {t('contacts.relationships.loadError')}
          </p>
        )}
        {!loading && !loadFailed && current.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {past.length === 0
              ? t('contacts.relationships.empty')
              : t('contacts.relationships.noCurrent')}
          </p>
        )}
        {current.length > 0 && (
          <ul
            className="divide-y"
            aria-label={t('contacts.relationships.currentList')}
          >
            {current.map((relation) => (
              <RelationshipRow
                key={relation.relationId}
                relation={relation}
                onEnd={(row) => void handleEnd(row)}
                onDelete={handleDelete}
              />
            ))}
          </ul>
        )}
        {past.length > 0 && (
          <Collapsible open={pastOpen} onOpenChange={setPastOpen}>
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="px-0"
                data-testid="relationships-past-toggle"
              >
                {pastOpen ? (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                )}
                {t('contacts.relationships.past', { count: past.length })}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ul
                className="divide-y"
                aria-label={t('contacts.relationships.pastList')}
              >
                {past.map((relation) => (
                  <RelationshipRow
                    key={relation.relationId}
                    relation={relation}
                    onDelete={handleDelete}
                  />
                ))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        )}
      </CardContent>
      <AddRelationshipDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        contactId={contactId}
        contactName={contactName}
        onAdd={relationships.addRelation}
      />
    </Card>
  );
};

export default ContactRelationshipsCard;
