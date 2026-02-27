/**
 * NoteEditor Component
 *
 * TipTap-based rich text editor with markdown serialization and WikiLink support.
 * Replaces plain Textarea for note editing.
 *
 * Story 17.1, Task 1.2
 */
import React, { useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { Markdown } from 'tiptap-markdown';
import { WikiLink } from './WikiLinkExtension';
import { wikiLinkSuggestion } from './wikiLinkSuggestion';
import { NoteEditorToolbar } from './NoteEditorToolbar';
import type { WikiLinkAttributes } from './WikiLinkExtension';

interface NoteEditorProps {
  content: string;
  onChange?: (markdown: string) => void;
  onWikiLinkClick?: (attrs: WikiLinkAttributes) => void;
  placeholder?: string;
  editable?: boolean;
  autoFocus?: boolean;
  className?: string;
  'data-testid'?: string;
}

/**
 * Serialize WikiLink nodes to [[name]] in markdown output.
 * Called after TipTap's markdown serializer runs.
 */
function postProcessMarkdown(html: string): string {
  // The Markdown extension handles most serialization.
  // WikiLink nodes render as text via renderText: [[name]]
  // No post-processing needed if renderText is correct.
  return html;
}

/**
 * Pre-process markdown input to convert [[name]] patterns to
 * WikiLink node HTML before feeding to TipTap.
 * This is handled during deserialization via the Markdown extension's
 * HTML parsing, so we only need to ensure the pattern is preserved.
 */
function preProcessMarkdown(markdown: string): string {
  return markdown;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  content,
  onChange,
  onWikiLinkClick,
  placeholder,
  editable = true,
  autoFocus = false,
  className,
  'data-testid': testId = 'note-editor',
}) => {
  const { t } = useTranslation();

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          HTMLAttributes: {
            class: 'text-primary underline cursor-pointer',
          },
        },
      }),
      Placeholder.configure({
        placeholder: placeholder || t('notes.editorPlaceholder'),
      }),
      Markdown.configure({
        html: false,
        transformPastedText: true,
        transformCopiedText: true,
      }),
      WikiLink.configure({
        suggestion: wikiLinkSuggestion,
        onWikiLinkClick,
      }),
    ],
    content: preProcessMarkdown(content),
    editable,
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: {
        class:
          'prose prose-sm dark:prose-invert max-w-none focus:outline-none min-h-[120px] px-3 py-2',
        'data-testid': `${testId}-content`,
      },
    },
    onUpdate: ({ editor: ed }) => {
      if (onChange) {
        const md = postProcessMarkdown(
          (ed.storage as any).markdown.getMarkdown()
        );
        onChange(md);
      }
    },
  });

  // Update content when prop changes (e.g., loading existing note)
  useEffect(() => {
    if (editor && content !== undefined) {
      const currentMd = (editor.storage as any).markdown?.getMarkdown() || '';
      if (currentMd !== content) {
        editor.commands.setContent(preProcessMarkdown(content));
      }
    }
  }, [editor, content]);

  // Update editable state
  useEffect(() => {
    if (editor) {
      editor.setEditable(editable);
    }
  }, [editor, editable]);

  const handleInsertWikiLink = useCallback(() => {
    if (editor) {
      editor.chain().focus().insertContent('[[').run();
    }
  }, [editor]);

  return (
    <div
      className={`border rounded-md overflow-hidden bg-background ${className || ''}`}
      data-testid={testId}
    >
      {editable && (
        <NoteEditorToolbar
          editor={editor}
          onInsertWikiLink={handleInsertWikiLink}
        />
      )}
      <EditorContent editor={editor} />
    </div>
  );
};

/**
 * Read-only markdown renderer for note display.
 * Uses TipTap in read-only mode for consistent rendering.
 */
export const NoteMarkdownRenderer: React.FC<{
  content: string;
  onWikiLinkClick?: (attrs: WikiLinkAttributes) => void;
  'data-testid'?: string;
}> = ({
  content,
  onWikiLinkClick,
  'data-testid': testId = 'note-renderer',
}) => {
  return (
    <NoteEditor
      content={content}
      editable={false}
      onWikiLinkClick={onWikiLinkClick}
      data-testid={testId}
    />
  );
};
