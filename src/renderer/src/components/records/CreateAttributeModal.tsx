// SPDX-License-Identifier: EUPL-1.2
/**
 * Create-attribute modal (typed records slice 1b; Attio S21-like).
 *
 * Contact fields of type text, number, select or date. Select options are
 * entered one per line. Errors from the fail-closed backend are shown inline;
 * the modal stays open so the user can fix the input.
 */
import React, { useId, useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Textarea,
} from '../../ui';
import { useTranslation } from '../../hooks';
import { attributeClient } from '../../ipc/clients';
import type {
  AttributeDefinitionRecord,
  RecordFieldType,
} from '../../ipc/operations/recordsOperations';
import { NATIVE_SELECT_CLASS } from './recordStyles';

const FIELD_TYPES: readonly RecordFieldType[] = [
  'text',
  'number',
  'select',
  'date',
];

export interface CreateAttributeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (attribute: AttributeDefinitionRecord) => void;
}

function parseOptions(raw: string): Array<{ title: string }> {
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((title) => ({ title }));
}

export const CreateAttributeModal: React.FC<CreateAttributeModalProps> = ({
  open,
  onOpenChange,
  onCreated,
}) => {
  const { t } = useTranslation();
  const ids = useId();
  const [title, setTitle] = useState('');
  const [fieldType, setFieldType] = useState<RecordFieldType>('text');
  const [options, setOptions] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const result = await attributeClient.create({
      target: { entityType: 'Contact' },
      title: title.trim(),
      fieldType,
      ...(fieldType === 'select' ? { options: parseOptions(options) } : {}),
    });
    setSaving(false);
    if (!result.success || !result.data) {
      setError(t('records.createFailed', { error: result.error ?? '' }));
      return;
    }
    onCreated(result.data);
    setTitle('');
    setOptions('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-md"
        data-testid="create-attribute-modal"
      >
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t('records.createTitle')}</DialogTitle>
            <DialogDescription>
              {t('records.createDescription')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`${ids}-title`}>{t('records.fieldTitle')}</Label>
            <Input
              id={`${ids}-title`}
              value={title}
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${ids}-type`}>{t('records.fieldType')}</Label>
            <select
              id={`${ids}-type`}
              className={NATIVE_SELECT_CLASS}
              value={fieldType}
              onChange={(e) => setFieldType(e.target.value as RecordFieldType)}
            >
              {FIELD_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`records.types.${type}`)}
                </option>
              ))}
            </select>
          </div>
          {fieldType === 'select' && (
            <div className="space-y-2">
              <Label htmlFor={`${ids}-options`}>{t('records.options')}</Label>
              <Textarea
                id={`${ids}-options`}
                rows={4}
                value={options}
                onChange={(e) => setOptions(e.target.value)}
              />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={saving || title.trim() === ''}>
              {t('records.create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
