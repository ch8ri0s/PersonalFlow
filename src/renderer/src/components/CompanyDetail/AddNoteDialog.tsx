// SPDX-License-Identifier: EUPL-1.2
/* Dialog component with comprehensive form handling */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Button,
  Textarea,
  Label,
} from '../ui';
import { toast } from 'react-hot-toast';
import { logger } from '../../utils/logger';

interface Note {
  id: string;
  content: string;
  createdAt: string;
}

interface AddNoteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityId: string;
  entityType: string;
  entityName?: string;
  onNoteAdded?: (note: Note) => void;
}

export const AddNoteDialog: React.FC<AddNoteDialogProps> = ({
  open,
  onOpenChange,
  entityId,
  entityType,
  entityName,
  onNoteAdded,
}) => {
  const { t } = useTranslation();
  const [content, setContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!content.trim()) {
      toast.error(t('forms.fieldRequired'));
      return;
    }

    try {
      setIsSubmitting(true);

      // Create note entity in Knowledge Graph
      const result = await window.kg.entity.create({
        type: 'Note',
        data: {
          content: content.trim(),
          entity_id: entityId,
          entity_type: entityType,
        },
      });

      if (!result.success) {
        throw new Error(result.error || t('companies.notes.errorCreatingNote'));
      }

      // Create relationship between entity and note
      await window.kg.relation.create({
        from: entityId,
        to: result.data.id,
        type: 'has_note',
        properties: {},
      });

      toast.success(t('companies.notes.noteCreated'));
      setContent('');
      onOpenChange(false);

      if (onNoteAdded) {
        // Pass the created note to the callback (transform snake_case → camelCase at boundary)
        const createdNote: Note = {
          id: result.data.id,
          content: content.trim(),
          createdAt: result.data.created_at || new Date().toISOString(),
        };
        onNoteAdded(createdNote);
      }
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Error creating note', {
        entityId,
        entityType,
        error: errorObj.message,
      });
      toast.error(errorObj.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    setContent('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[525px]">
        <DialogHeader>
          <DialogTitle>{t('companies.notes.addNoteTitle')}</DialogTitle>
          <DialogDescription>
            {entityName
              ? t('companies.notes.addNoteDescription') + ` - ${entityName}`
              : t('companies.notes.addNoteDescription')}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit}>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="note-content">
                {t('companies.notes.noteContent')}
              </Label>
              <Textarea
                id="note-content"
                placeholder={t('companies.notes.notePlaceholder')}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={6}
                className="resize-none"
                disabled={isSubmitting}
                aria-required="true"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={handleCancel}
              disabled={isSubmitting}
            >
              {t('companies.notes.cancel')}
            </Button>
            <Button type="submit" disabled={isSubmitting || !content.trim()}>
              {isSubmitting
                ? t('contacts.saving')
                : t('companies.notes.saveNote')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
