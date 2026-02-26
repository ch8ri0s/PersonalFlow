/**
 * Note Editor Toolbar
 *
 * Formatting toolbar for the TipTap editor with bold, italic, heading,
 * list, code, blockquote, link, and wikilink buttons.
 *
 * Story 17.1, Task 1.3
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { Editor } from '@tiptap/react';
import { Button, SimpleTooltip } from '../../ui';
import {
  Bold,
  Italic,
  Heading2,
  List,
  ListOrdered,
  Code,
  Quote,
  Link2,
  Link as LinkIcon,
  Strikethrough,
} from 'lucide-react';

interface NoteEditorToolbarProps {
  editor: Editor | null;
  onInsertWikiLink?: () => void;
}

export const NoteEditorToolbar: React.FC<NoteEditorToolbarProps> = ({
  editor,
  onInsertWikiLink,
}) => {
  const { t } = useTranslation();

  if (!editor) return null;

  const toolbarItems = [
    {
      icon: Bold,
      label: t('notes.toolbar.bold'),
      action: () => editor.chain().focus().toggleBold().run(),
      isActive: editor.isActive('bold'),
      testId: 'toolbar-bold',
    },
    {
      icon: Italic,
      label: t('notes.toolbar.italic'),
      action: () => editor.chain().focus().toggleItalic().run(),
      isActive: editor.isActive('italic'),
      testId: 'toolbar-italic',
    },
    {
      icon: Strikethrough,
      label: t('notes.toolbar.strikethrough'),
      action: () => editor.chain().focus().toggleStrike().run(),
      isActive: editor.isActive('strike'),
      testId: 'toolbar-strikethrough',
    },
    {
      icon: Heading2,
      label: t('notes.toolbar.heading'),
      action: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
      isActive: editor.isActive('heading', { level: 2 }),
      testId: 'toolbar-heading',
    },
    { type: 'separator' as const, id: 'sep-lists' },
    {
      icon: List,
      label: t('notes.toolbar.bulletList'),
      action: () => editor.chain().focus().toggleBulletList().run(),
      isActive: editor.isActive('bulletList'),
      testId: 'toolbar-bullet-list',
    },
    {
      icon: ListOrdered,
      label: t('notes.toolbar.orderedList'),
      action: () => editor.chain().focus().toggleOrderedList().run(),
      isActive: editor.isActive('orderedList'),
      testId: 'toolbar-ordered-list',
    },
    { type: 'separator' as const, id: 'sep-formatting' },
    {
      icon: Code,
      label: t('notes.toolbar.code'),
      action: () => editor.chain().focus().toggleCode().run(),
      isActive: editor.isActive('code'),
      testId: 'toolbar-code',
    },
    {
      icon: Quote,
      label: t('notes.toolbar.blockquote'),
      action: () => editor.chain().focus().toggleBlockquote().run(),
      isActive: editor.isActive('blockquote'),
      testId: 'toolbar-blockquote',
    },
    { type: 'separator' as const, id: 'sep-links' },
    {
      icon: Link2,
      label: t('notes.toolbar.link'),
      action: () => {
        const url = globalThis.prompt(t('notes.toolbar.enterUrl'));
        if (url) {
          editor.chain().focus().setLink({ href: url }).run();
        }
      },
      isActive: editor.isActive('link'),
      testId: 'toolbar-link',
    },
    {
      icon: LinkIcon,
      label: t('notes.toolbar.linkEntity'),
      action: () => {
        if (onInsertWikiLink) {
          onInsertWikiLink();
        } else {
          // Insert [[ to trigger suggestion
          editor.chain().focus().insertContent('[[').run();
        }
      },
      isActive: false,
      testId: 'toolbar-link-entity',
    },
  ];

  return (
    <div
      className="flex items-center gap-0.5 border-b px-2 py-1 bg-muted/30"
      role="toolbar"
      aria-label={t('notes.toolbar.formattingToolbar')}
      data-testid="note-editor-toolbar"
    >
      {toolbarItems.map((item) => {
        if ('type' in item && item.type === 'separator') {
          return (
            <div
              key={item.id}
              className="w-px h-5 bg-border mx-1"
              aria-hidden="true"
            />
          );
        }

        const toolItem = item as {
          icon: React.FC<{ className?: string }>;
          label: string;
          action: () => void;
          isActive: boolean;
          testId: string;
        };
        const Icon = toolItem.icon;

        return (
          <SimpleTooltip key={toolItem.testId} content={toolItem.label}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={`h-7 w-7 p-0 ${
                toolItem.isActive
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              onClick={toolItem.action}
              aria-label={toolItem.label}
              aria-pressed={toolItem.isActive}
              data-testid={toolItem.testId}
            >
              <Icon className="h-4 w-4" />
            </Button>
          </SimpleTooltip>
        );
      })}
    </div>
  );
};
