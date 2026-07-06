// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Check,
  X,
  UserPlus,
  Link,
  Tag,
  FileText,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import type { PreviewCardData } from '../hooks/useChatMessages';

export interface TagProposalUI {
  name: string;
  action: 'apply-existing' | 'create-new';
  existingEntityId?: string;
}

export interface BatchPreviewData {
  contacts: PreviewCardData[];
  tags: TagProposalUI[];
  eventTitle?: string;
  eventDate: string;
}

interface BatchPreviewCardProps {
  data: BatchPreviewData;
  onConfirmBatch?: (params: {
    items: Array<{ suggestionId: string; action: 'confirm' | 'dismiss' }>;
    tags: Array<{
      name: string;
      action: 'apply-existing' | 'create-new' | 'dismiss';
      existingEntityId?: string;
    }>;
    createEventNote: boolean;
    eventTitle?: string;
  }) => void;
  onDismissAll?: () => void;
}

interface ContactItemState {
  suggestionId: string;
  included: boolean;
}

interface TagItemState {
  name: string;
  included: boolean;
  action: 'apply-existing' | 'create-new';
  existingEntityId?: string;
}

/** Single contact row in the batch preview */
const ContactRow: React.FC<{
  contact: PreviewCardData;
  isIncluded: boolean;
  onToggle: () => void;
}> = ({ contact, isIncluded, onToggle }) => {
  const { t } = useTranslation();
  const displayName = [contact.fields.firstName, contact.fields.lastName]
    .filter(Boolean)
    .join(' ');
  const isCreate = contact.action === 'create';

  return (
    <div
      className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors ${
        isIncluded ? 'bg-muted/50' : 'bg-muted/20 opacity-60'
      }`}
    >
      {/* P-52: aria-pressed + state-describing label so screen readers
          announce the toggle state, not just the action-on-click. */}
      <button
        onClick={onToggle}
        className="flex-shrink-0"
        aria-pressed={isIncluded}
        aria-label={
          isIncluded
            ? t('chat.batch.contactStateIncluded', {
                defaultValue: "Contact '{{name}}' — included; click to exclude",
                name: displayName,
              })
            : t('chat.batch.contactStateExcluded', {
                defaultValue: "Contact '{{name}}' — excluded; click to include",
                name: displayName,
              })
        }
      >
        {isIncluded ? (
          <CheckCircle2
            className="w-4 h-4 text-action-primary"
            aria-hidden="true"
          />
        ) : (
          <XCircle
            className="w-4 h-4 text-muted-foreground"
            aria-hidden="true"
          />
        )}
      </button>
      <span className="flex-1 font-medium text-foreground truncate" dir="auto">
        {displayName}
      </span>
      {contact.fields.company && (
        <span
          className="text-xs text-muted-foreground truncate max-w-[100px]"
          dir="auto"
        >
          {contact.fields.company}
        </span>
      )}
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        {isCreate ? (
          <>
            <UserPlus className="w-3 h-3" />
            {t('chat.batch.contactAction.create')}
          </>
        ) : (
          <>
            <Link className="w-3 h-3" />
            {t('chat.batch.contactAction.link')}
          </>
        )}
      </span>
    </div>
  );
};

/** Tag chip list section */
const TagChips: React.FC<{
  tagStates: TagItemState[];
  onToggle: (name: string) => void;
}> = ({ tagStates, onToggle }) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        <Tag className="w-3 h-3" />
        {t('chat.tag.title')}
      </div>
      <div className="flex flex-wrap gap-1">
        {tagStates.map((tag) => {
          // Sonar: extract nested ternary into a single readable
          // expression for the chip's variant class.
          let chipClass: string;
          if (!tag.included) {
            chipClass = 'bg-muted/30 text-muted-foreground line-through';
          } else if (tag.action === 'apply-existing') {
            chipClass =
              'bg-action-primary/10 text-action-primary border border-action-primary/30';
          } else {
            chipClass =
              'bg-muted text-foreground border border-dashed border-border';
          }
          return (
            <button
              key={tag.name}
              onClick={() => onToggle(tag.name)}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs transition-colors ${chipClass}`}
              // P-52: aria-pressed turns each chip into a proper toggle for
              // screen readers. The label describes the tag + its current
              // state ("Tag 'Investor' — included" / "excluded") instead
              // of the action, which is ambiguous when the button both
              // applies and dismisses depending on state.
              aria-pressed={tag.included}
              aria-label={
                tag.included
                  ? t('chat.tag.chipStateIncluded', {
                      defaultValue:
                        "Tag '{{name}}' — included; click to exclude",
                      name: tag.name,
                    })
                  : t('chat.tag.chipStateExcluded', {
                      defaultValue:
                        "Tag '{{name}}' — excluded; click to include",
                      name: tag.name,
                    })
              }
            >
              <span dir="auto">{tag.name}</span>
              {!tag.included && <X className="w-3 h-3" aria-hidden="true" />}
              {tag.included && tag.action === 'create-new' && (
                <span className="text-muted-foreground">
                  ({t('chat.tag.new')})
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

/**
 * Initialise contact-toggle state from incoming props. Contacts default
 * to `included=true`.
 */
function initContactStates(
  contacts: BatchPreviewData['contacts']
): ContactItemState[] {
  return contacts.map((c) => ({
    suggestionId: c.suggestionId || '',
    included: true,
  }));
}

/**
 * Initialise tag-toggle state. P-46 FR-AC6 affirmative consent:
 * 'create-new' tags default to included=false (explicit opt-in needed);
 * 'apply-existing' tags default to included=true.
 */
function initTagStates(tags: BatchPreviewData['tags']): TagItemState[] {
  return tags.map((tag) => ({
    name: tag.name,
    included: tag.action !== 'create-new',
    action: tag.action,
    existingEntityId: tag.existingEntityId,
  }));
}

/**
 * P-41: resync local state when the parent swaps in a fresh batch
 * preview (e.g. the user sent a new batch-capable message before
 * confirming the previous one). Extracted so the main component stays
 * under the 150-line-per-function cap.
 */
function useBatchPreviewResync(
  data: BatchPreviewData,
  setContactStates: React.Dispatch<React.SetStateAction<ContactItemState[]>>,
  setTagStates: React.Dispatch<React.SetStateAction<TagItemState[]>>,
  setCreateNote: React.Dispatch<React.SetStateAction<boolean>>,
  setEventTitle: React.Dispatch<React.SetStateAction<string>>
): void {
  const suggestionKey = React.useMemo(
    () => data.contacts.map((c) => c.suggestionId || '').join('|'),
    [data.contacts]
  );
  const tagKey = React.useMemo(
    () => data.tags.map((t) => `${t.name}:${t.action}`).join('|'),
    [data.tags]
  );
  const prevSuggestionKey = React.useRef(suggestionKey);
  const prevTagKey = React.useRef(tagKey);

  React.useEffect(() => {
    if (prevSuggestionKey.current !== suggestionKey) {
      setContactStates(initContactStates(data.contacts));
      prevSuggestionKey.current = suggestionKey;
    }
  }, [suggestionKey, data.contacts, setContactStates]);

  React.useEffect(() => {
    if (prevTagKey.current !== tagKey) {
      setTagStates(initTagStates(data.tags));
      prevTagKey.current = tagKey;
    }
  }, [tagKey, data.tags, setTagStates]);

  React.useEffect(() => {
    setCreateNote(!!data.eventTitle);
    setEventTitle(data.eventTitle || '');
  }, [data.eventTitle, setCreateNote, setEventTitle]);
}

export const BatchPreviewCard: React.FC<BatchPreviewCardProps> = ({
  data,
  onConfirmBatch,
  onDismissAll,
}) => {
  const { t } = useTranslation();

  const [contactStates, setContactStates] = React.useState<ContactItemState[]>(
    () => initContactStates(data.contacts)
  );
  const [tagStates, setTagStates] = React.useState<TagItemState[]>(() =>
    initTagStates(data.tags)
  );
  const [createNote, setCreateNote] = React.useState(!!data.eventTitle);
  const [eventTitle, setEventTitle] = React.useState(data.eventTitle || '');

  useBatchPreviewResync(
    data,
    setContactStates,
    setTagStates,
    setCreateNote,
    setEventTitle
  );

  const toggleContact = React.useCallback((suggestionId: string) => {
    setContactStates((prev) =>
      prev.map((cs) =>
        cs.suggestionId === suggestionId
          ? { ...cs, included: !cs.included }
          : cs
      )
    );
  }, []);

  const toggleTag = React.useCallback((name: string) => {
    setTagStates((prev) =>
      prev.map((ts) =>
        ts.name === name ? { ...ts, included: !ts.included } : ts
      )
    );
  }, []);

  const handleConfirmAll = React.useCallback(() => {
    if (!onConfirmBatch) return;
    onConfirmBatch({
      // Epic 38 close-out: drop items without a suggestion id — one
      // empty-string id fails the backend's z.string().uuid() and
      // Zod-rejects the ENTIRE batch.
      items: contactStates
        .filter((cs) => cs.suggestionId)
        .map((cs) => ({
          suggestionId: cs.suggestionId,
          action: cs.included ? 'confirm' : 'dismiss',
        })),
      tags: tagStates.map((ts) => ({
        name: ts.name,
        action: ts.included ? ts.action : 'dismiss',
        existingEntityId: ts.existingEntityId,
      })),
      createEventNote: createNote,
      eventTitle: createNote ? eventTitle : undefined,
    });
  }, [contactStates, tagStates, createNote, eventTitle, onConfirmBatch]);

  const includedCount = contactStates.filter((c) => c.included).length;

  return (
    <div className="rounded-lg border border-border bg-card p-3 max-w-sm lg:max-w-md shadow-sm space-y-3">
      <div className="flex items-center gap-2">
        <UserPlus className="w-4 h-4 text-action-primary" />
        <span className="text-sm font-medium text-foreground">
          {t('chat.batch.title')}
        </span>
        <span className="text-xs text-muted-foreground ml-auto">
          {t('chat.batch.contactCount', { count: data.contacts.length })}
        </span>
      </div>

      <div className="space-y-1">
        {data.contacts.map((contact) => {
          const state = contactStates.find(
            (cs) => cs.suggestionId === contact.suggestionId
          );
          return (
            <ContactRow
              key={
                contact.suggestionId ||
                `${contact.fields.firstName}-${contact.fields.lastName}`
              }
              contact={contact}
              isIncluded={state?.included ?? true}
              onToggle={() =>
                contact.suggestionId && toggleContact(contact.suggestionId)
              }
            />
          );
        })}
      </div>

      {tagStates.length > 0 && (
        <TagChips tagStates={tagStates} onToggle={toggleTag} />
      )}

      {(data.eventTitle || createNote) && (
        <div className="space-y-1">
          <button
            onClick={() => setCreateNote(!createNote)}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            aria-label={t('chat.note.createNote')}
          >
            <FileText className="w-3 h-3" />
            {t('chat.note.title')}
            {createNote ? (
              <CheckCircle2 className="w-3 h-3 text-action-primary" />
            ) : (
              <XCircle className="w-3 h-3" />
            )}
          </button>
          {createNote && (
            <input
              type="text"
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              className="w-full text-xs rounded-md border border-border bg-background px-2 py-1 text-foreground placeholder:text-muted-foreground"
              placeholder={t('chat.note.editTitle')}
              aria-label={t('chat.note.editTitle')}
            />
          )}
        </div>
      )}

      <div className="flex gap-2">
        <button
          onClick={handleConfirmAll}
          disabled={includedCount === 0}
          className="flex-1 flex items-center justify-center gap-1 rounded-md bg-action-primary text-primary-foreground px-3 py-1.5 text-sm font-medium hover:bg-action-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          aria-label={t('chat.batch.confirmAll')}
        >
          <Check className="w-4 h-4" />
          {t('chat.batch.confirmAll')}
        </button>
        <button
          onClick={onDismissAll}
          className="flex-1 flex items-center justify-center gap-1 rounded-md border border-border bg-background text-foreground px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors"
          aria-label={t('chat.batch.dismissAll')}
        >
          <X className="w-4 h-4" />
          {t('chat.batch.dismissAll')}
        </button>
      </div>
    </div>
  );
};
