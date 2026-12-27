// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.2 — single-select contact picker on deterministic full-text
 * search (contacts only, the current contact excluded). Below two characters
 * no search runs. Once a contact is chosen the picker shows it with a
 * "Change" button that clears the choice.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Input, Label } from '../../../ui';
import type { RecordLabel } from '../../../hooks/domain/useRecordLabels';
import { useRecordSearch } from '../../../hooks/domain/useRecordSearch';

const CONTACTS_ONLY = ['Contact'] as const;

export interface ContactPickerProps {
  /** Input id, so the label and the input are linked. */
  id: string;
  /** The contact whose profile is open: never offered. */
  excludeContactId: string;
  selected: RecordLabel | null;
  onSelect: (contact: RecordLabel | null) => void;
}

export const ContactPicker: React.FC<ContactPickerProps> = ({
  id,
  excludeContactId,
  selected,
  onSelect,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const results = useRecordSearch(query, [excludeContactId], CONTACTS_ONLY);
  const inputRef = useRef<HTMLInputElement>(null);
  /** Set by Change: the Change button unmounts, so focus goes to the search. */
  const changedRef = useRef(false);

  useEffect(() => {
    if (!selected && changedRef.current) {
      changedRef.current = false;
      inputRef.current?.focus();
    }
  }, [selected]);

  if (selected) {
    const selectedName = selected.name || t('contacts.relationships.unnamed');
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium">
          {t('contacts.relationships.pickerLabel')}
        </p>
        <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
          <span
            className="flex items-center gap-2 text-sm"
            data-testid="relationship-picker-selected"
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            {selectedName}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              changedRef.current = true;
              onSelect(null);
            }}
            aria-label={t('contacts.relationships.pickerChangeLabel', {
              name: selectedName,
            })}
          >
            {t('contacts.relationships.pickerChange')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{t('contacts.relationships.pickerLabel')}</Label>
      <Input
        ref={inputRef}
        id={id}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t('contacts.relationships.pickerPlaceholder')}
        autoComplete="off"
      />
      {results !== null &&
        (results.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t('contacts.relationships.pickerNoMatches')}
          </p>
        ) : (
          <ul
            aria-label={t('contacts.relationships.pickerResults')}
            className="max-h-40 overflow-y-auto rounded-md border"
          >
            {results.map((contact) => (
              <li key={contact.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    onSelect(contact);
                    setQuery('');
                  }}
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  {contact.name || t('contacts.relationships.unnamed')}
                </button>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
};
