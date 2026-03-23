// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useRef, useEffect } from 'react';
import { Card, CardContent, Button, Textarea } from '../../ui';
import { Pencil, Trash2 } from 'lucide-react';

interface Note {
  id: string;
  content: string;
  createdAt: string;
  updatedAt?: string;
}

interface NoteCardProps {
  note: Note;
  isEditing: boolean;
  onEditStart: () => void;
  onEditCancel: () => void;
  onEditSave: (content: string) => Promise<void>;
  onDeleteClick: () => void;
  editDisabled: boolean;
  t: (key: string) => string;
}

export const NoteCard: React.FC<NoteCardProps> = ({
  note,
  isEditing,
  onEditStart,
  onEditCancel,
  onEditSave,
  onDeleteClick,
  editDisabled,
  t,
}) => {
  const [editContent, setEditContent] = useState(note.content);
  const [isUpdating, setIsUpdating] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Focus textarea when entering edit mode
  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [isEditing]);

  // Reset edit content when editing starts
  useEffect(() => {
    if (isEditing) {
      setEditContent(note.content);
    }
  }, [isEditing, note.content]);

  const handleSave = async () => {
    if (!editContent.trim()) return;

    setIsUpdating(true);
    try {
      await onEditSave(editContent.trim());
    } finally {
      setIsUpdating(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onEditCancel();
    }
  };

  return (
    <Card data-testid={`note-card-${note.id}`}>
      <CardContent className="p-4">
        {isEditing ? (
          // Edit mode
          <div className="space-y-2" onKeyDown={handleKeyDown}>
            <Textarea
              ref={textareaRef}
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              className="min-h-[80px]"
              disabled={isUpdating}
              data-testid={`note-edit-textarea-${note.id}`}
            />
            <div className="flex gap-2 justify-end">
              <Button
                variant="ghost"
                size="sm"
                onClick={onEditCancel}
                disabled={isUpdating}
                aria-label={t('common.cancel')}
                data-testid={`note-edit-cancel-${note.id}`}
              >
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                onClick={handleSave}
                disabled={isUpdating || !editContent.trim()}
                aria-label={t('common.save')}
                data-testid={`note-edit-save-${note.id}`}
              >
                {isUpdating ? t('common.saving') : t('common.save')}
              </Button>
            </div>
          </div>
        ) : (
          // View mode
          <div className="flex justify-between items-start gap-2">
            <div className="flex-1 min-w-0">
              <p className="text-sm whitespace-pre-wrap">{note.content}</p>
              <p className="text-xs text-muted-foreground mt-2">
                {new Date(note.createdAt).toLocaleDateString()}
                {note.updatedAt && note.updatedAt !== note.createdAt && (
                  <span className="ml-2">
                    ({t('notes.edited')}{' '}
                    {new Date(note.updatedAt).toLocaleDateString()})
                  </span>
                )}
              </p>
            </div>
            <div className="flex gap-1 flex-shrink-0">
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                onClick={onEditStart}
                aria-label={t('notes.editNote')}
                disabled={editDisabled}
                data-testid={`note-edit-button-${note.id}`}
              >
                <Pencil className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                onClick={onDeleteClick}
                aria-label={t('contacts.deleteNote')}
                data-testid={`note-delete-button-${note.id}`}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
