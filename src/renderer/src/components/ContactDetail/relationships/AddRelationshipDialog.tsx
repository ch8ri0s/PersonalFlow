// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.2 — add a person relation from the open contact: pick the other
 * contact and the type (worded from this contact's side), then save through
 * `kg:relation:create`. A refused save (the 95.1 duplicate rule) keeps the
 * dialog open and names the existing relation, worded here from the
 * structured refusal (en/fr), with the Past guidance when it has ended.
 * Any other failure shows the translated `saveError`; never a code.
 */
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../ui';
import {
  PERSON_RELATION_TYPES,
  isPersonRelationType,
  personRelationLabelKey,
  type PersonRelationType,
} from '../../../../../shared/relations/personRelationTypes';
import type { RecordLabel } from '../../../hooks/domain/useRecordLabels';
import type { DuplicateRelationRefusal } from '../../../ipc/operations/relationOperations';
import { ContactPicker } from './ContactPicker';
import type { AddRelationResult } from './useContactRelationships';

type Translate = ReturnType<typeof useTranslation>['t'];

/** "Already recorded: Ben Ortiz manages Ana Ruiz." (+ Past guidance) */
function describeDuplicate(
  t: Translate,
  duplicate: DuplicateRelationRefusal
): string {
  const unnamed = t('contacts.relationships.unnamed');
  const sentence = t('contacts.relationships.duplicate', {
    from: duplicate.fromName ?? unnamed,
    relation: t(personRelationLabelKey(duplicate.relationType, 'from')),
    to: duplicate.toName ?? unnamed,
  });
  return duplicate.isEnded
    ? `${sentence} ${t('contacts.relationships.duplicateEnded')}`
    : sentence;
}

export interface AddRelationshipDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contactId: string;
  contactName: string;
  onAdd: (
    otherContactId: string,
    relationType: PersonRelationType
  ) => Promise<AddRelationResult>;
}

export const AddRelationshipDialog: React.FC<AddRelationshipDialogProps> = ({
  open,
  onOpenChange,
  contactId,
  contactName,
  onAdd,
}) => {
  const { t } = useTranslation();
  const [other, setOther] = useState<RecordLabel | null>(null);
  const [type, setType] = useState<PersonRelationType | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typeTriggerRef = useRef<HTMLButtonElement>(null);
  /** Set by a pick: the picked button unmounts, so focus moves on. */
  const pickedRef = useRef(false);

  useEffect(() => {
    if (other && pickedRef.current) {
      pickedRef.current = false;
      typeTriggerRef.current?.focus();
    }
  }, [other]);

  useEffect(() => {
    if (!open) {
      setOther(null);
      setType(null);
      setError(null);
      setSaving(false);
    }
  }, [open]);

  const handleSave = async () => {
    if (!other || !type) return;
    setSaving(true);
    setError(null);
    const result = await onAdd(other.id, type);
    setSaving(false);
    if (result.ok) {
      onOpenChange(false);
      return;
    }
    // Only a valid duplicate refusal is worded from the service's data; any
    // other failure text is English or raw, so it is never shown.
    setError(
      result.duplicate
        ? describeDuplicate(t, result.duplicate)
        : t('contacts.relationships.saveError')
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="add-relationship-dialog">
        <DialogHeader>
          <DialogTitle>{t('contacts.relationships.dialogTitle')}</DialogTitle>
          <DialogDescription>
            {t('contacts.relationships.dialogDescription', {
              name: contactName,
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <ContactPicker
            id="relationship-contact-search"
            excludeContactId={contactId}
            selected={other}
            onSelect={(next) => {
              pickedRef.current = next !== null;
              setOther(next);
              setError(null);
            }}
          />

          <div className="space-y-2">
            <Label htmlFor="relationship-type-select">
              {t('contacts.relationships.typeLabel')}
            </Label>
            <Select
              value={type ?? ''}
              onValueChange={(value) => {
                if (isPersonRelationType(value)) setType(value);
                setError(null);
              }}
            >
              <SelectTrigger
                ref={typeTriggerRef}
                id="relationship-type-select"
                aria-label={t('contacts.relationships.typeLabel')}
              >
                <SelectValue
                  placeholder={t('contacts.relationships.typePlaceholder')}
                />
              </SelectTrigger>
              <SelectContent>
                {PERSON_RELATION_TYPES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(personRelationLabelKey(option, 'from'))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {error && (
            <p
              role="alert"
              className="text-sm text-destructive"
              data-testid="add-relationship-error"
            >
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            onClick={() => void handleSave()}
            disabled={!other || !type || saving}
          >
            {saving
              ? t('contacts.relationships.saving')
              : t('contacts.relationships.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
