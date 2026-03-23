// SPDX-License-Identifier: EUPL-1.2
import React, { FC, useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Highlight from '@tiptap/extension-highlight';
import CodeBlock from '@tiptap/extension-code-block';
import { cn } from '../utils/cn';
import { logger } from '../utils/logger';
import { formatJSON, findJSONInText } from './TiptapEditor/formatJSON';

interface TiptapEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  readOnly?: boolean;
  minHeight?: string;
}

// JSON formatting functions moved to formatJSON.ts

/* eslint-disable max-lines-per-function, complexity */
export const TiptapEditor: FC<TiptapEditorProps> = ({
  value,
  onChange,
  placeholder = 'Start typing...',
  className,
  readOnly = false,
  minHeight = '200px',
}) => {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        codeBlock: false, // We'll use our custom code block
      }),
      Placeholder.configure({
        placeholder,
      }),
      Highlight,
      CodeBlock.configure({
        HTMLAttributes: {
          class: 'bg-muted p-2 rounded font-mono text-sm',
        },
      }),
    ],
    content: value,
    editable: !readOnly,
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
  });

  useEffect(() => {
    if (editor && editor.getHTML() !== value) {
      editor.commands.setContent(value);
    }
  }, [editor, value]);

  const handleFormatJSON = () => {
    if (!editor) return;

    const currentContent = editor.getText();
    logger.debug('Current content length:', { length: currentContent.length });

    const formatted = formatJSON(currentContent);
    logger.debug('Formatted content length:', { length: formatted.length });
    logger.debug('Content changed:', { changed: formatted !== currentContent });

    if (formatted !== currentContent) {
      // Update the editor content
      editor.commands.setContent(formatted);
      // Also call onChange to ensure parent component is updated
      onChange(formatted);
      logger.debug('JSON formatted successfully');
    } else {
      logger.debug('No JSON found to format');
    }
  };

  // Auto-format JSON on content change
  useEffect(() => {
    if (editor && !readOnly) {
      const currentContent = editor.getText();
      const { hasJSON } = findJSONInText(currentContent);

      if (hasJSON) {
        const formatted = formatJSON(currentContent);
        if (formatted !== currentContent) {
          // Only format if it's different to avoid infinite loops
          const currentHTML = editor.getHTML();
          editor.commands.setContent(formatted);
          if (editor.getHTML() !== currentHTML) {
            onChange(formatted);
          }
        }
      }
    }
  }, [editor, value, readOnly, onChange]);

  if (!editor) {
    return null;
  }

  const currentContent = editor.getText();
  const { hasJSON, jsonCount } = findJSONInText(currentContent);

  return (
    <div className={cn('relative', className)}>
      <div
        className={cn(
          'prose prose-sm max-w-none border border-border/30 rounded-md bg-transparent',
          'focus-within:bg-[var(--surface-subtle)] focus-within:border-transparent',
          'transition-colors duration-200',
          readOnly && 'opacity-75 cursor-not-allowed'
        )}
        style={{ minHeight }}
      >
        <EditorContent
          editor={editor}
          className={cn(
            'p-3 text-foreground',
            'prose-headings:text-foreground prose-headings:font-semibold',
            'prose-p:text-foreground prose-p:leading-relaxed',
            'prose-strong:text-foreground prose-strong:font-semibold',
            'prose-em:text-foreground prose-em:italic',
            'prose-code:text-foreground prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-code:text-sm',
            'prose-pre:bg-muted prose-pre:text-foreground prose-pre:p-3 prose-pre:rounded prose-pre:overflow-x-auto',
            'prose-blockquote:border-l-4 prose-blockquote:border-border prose-blockquote:pl-4 prose-blockquote:italic prose-blockquote:text-muted-foreground',
            'prose-ul:text-foreground prose-ol:text-foreground',
            'prose-li:text-foreground',
            'prose-hr:border-border',
            'prose-a:text-primary prose-a:underline hover:prose-a:text-primary/80',
            'prose-mark:bg-warning-200 prose-mark:text-warning-800 dark:prose-mark:bg-warning-800 dark:prose-mark:text-warning-200',
            // JSON-specific styling
            hasJSON && 'font-mono text-sm'
          )}
        />
      </div>

      {/* Editor toolbar for non-readonly mode */}
      {!readOnly && (
        <div className="flex items-center gap-1 p-2 border-t border-border bg-muted/30 rounded-b-md">
          <button
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={cn(
              'p-1 rounded hover:bg-background transition-colors',
              editor.isActive('bold') && 'bg-background text-primary'
            )}
            title="Bold"
          >
            <strong>B</strong>
          </button>
          <button
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={cn(
              'p-1 rounded hover:bg-background transition-colors',
              editor.isActive('italic') && 'bg-background text-primary'
            )}
            title="Italic"
          >
            <em>I</em>
          </button>
          <button
            onClick={() => editor.chain().focus().toggleCode().run()}
            className={cn(
              'p-1 rounded hover:bg-background transition-colors font-mono text-sm',
              editor.isActive('code') && 'bg-background text-primary'
            )}
            title="Code"
          >
            {'</>'}
          </button>
          <button
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
            className={cn(
              'p-1 rounded hover:bg-background transition-colors font-mono text-sm',
              editor.isActive('codeBlock') && 'bg-background text-primary'
            )}
            title="Code Block"
          >
            {'{ }'}
          </button>
          <button
            onClick={() => editor.chain().focus().toggleHighlight().run()}
            className={cn(
              'p-1 rounded hover:bg-background transition-colors',
              editor.isActive('highlight') && 'bg-background text-primary'
            )}
            title="Highlight"
          >
            <span className="bg-warning-200 text-warning-800 dark:bg-warning-800 dark:text-warning-200 px-1 rounded text-xs">
              H
            </span>
          </button>

          {/* JSON Format Button */}
          {hasJSON && (
            <button
              onClick={handleFormatJSON}
              className="p-1 rounded hover:bg-background transition-colors font-mono text-sm bg-info-100 text-info-700 dark:bg-info-700 dark:text-info-400"
              title="Format JSON"
            >
              JSON
            </button>
          )}

          {/* Always show format button for prompt editing */}
          <button
            onClick={handleFormatJSON}
            className="p-1 rounded hover:bg-background transition-colors font-mono text-sm bg-success-100 text-success-700 dark:bg-success-950 dark:text-success-300"
            title="Format JSON in Text"
          >
            Format
          </button>
        </div>
      )}

      {/* JSON indicator */}
      {hasJSON && (
        <div className="absolute top-2 left-2 text-xs text-info-600 dark:text-info-400 bg-info-50 dark:bg-info-700/20 px-2 py-1 rounded border border-info-200 dark:border-info-700">
          {jsonCount > 1
            ? `${jsonCount} JSON objects detected`
            : 'JSON detected'}{' '}
          - Auto-formatted
        </div>
      )}
    </div>
  );
};
