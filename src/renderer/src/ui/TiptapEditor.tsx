import React, { FC, useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Highlight from '@tiptap/extension-highlight';
import CodeBlock from '@tiptap/extension-code-block';
import { cn } from '../utils/cn';

interface TiptapEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  readOnly?: boolean;
  minHeight?: string;
}

// Enhanced JSON formatting utility that handles embedded JSON
const formatJSON = (text: string): string => {
  try {
    // First, try to format the entire text as JSON
    const trimmed = text.trim();
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || 
        (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      const parsed = JSON.parse(trimmed);
      return JSON.stringify(parsed, null, 2);
    }
    
    // If not pure JSON, look for JSON objects/arrays within the text
    // More comprehensive regex to find JSON objects
    const jsonObjectRegex = /\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g;
    const jsonArrayRegex = /\[[^[\]]*(?:\{[^{}]*\}[^[\]]*)*\]/g;
    
    let formattedText = text;
    let hasChanges = false;
    
    // Find and format JSON objects
    let match;
    while ((match = jsonObjectRegex.exec(text)) !== null) {
      try {
        const jsonStr = match[0];
        const parsed = JSON.parse(jsonStr);
        const formatted = JSON.stringify(parsed, null, 2);
        if (formatted !== jsonStr) {
          formattedText = formattedText.replace(jsonStr, formatted);
          hasChanges = true;
        }
      } catch {
        // If this specific match isn't valid JSON, continue
        continue;
      }
    }
    
    // Find and format JSON arrays
    while ((match = jsonArrayRegex.exec(text)) !== null) {
      try {
        const jsonStr = match[0];
        const parsed = JSON.parse(jsonStr);
        const formatted = JSON.stringify(parsed, null, 2);
        if (formatted !== jsonStr) {
          formattedText = formattedText.replace(jsonStr, formatted);
          hasChanges = true;
        }
      } catch {
        // If this specific match isn't valid JSON, continue
        continue;
      }
    }
    
    return hasChanges ? formattedText : text;
  } catch {
    return text;
  }
};

// Enhanced JSON detection that finds JSON within text
const findJSONInText = (text: string): { hasJSON: boolean; jsonCount: number } => {
  try {
    // Check if entire text is JSON
    const trimmed = text.trim();
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || 
        (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      JSON.parse(trimmed);
      return { hasJSON: true, jsonCount: 1 };
    }
    
    // Look for JSON objects/arrays within the text
    const jsonObjectRegex = /\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g;
    const jsonArrayRegex = /\[[^[\]]*(?:\{[^{}]*\}[^[\]]*)*\]/g;
    
    let jsonCount = 0;
    
    // Count JSON objects
    let match;
    while ((match = jsonObjectRegex.exec(text)) !== null) {
      try {
        JSON.parse(match[0]);
        jsonCount++;
      } catch {
        // Not valid JSON, continue
        continue;
      }
    }
    
    // Count JSON arrays
    while ((match = jsonArrayRegex.exec(text)) !== null) {
      try {
        JSON.parse(match[0]);
        jsonCount++;
      } catch {
        // Not valid JSON, continue
        continue;
      }
    }
    
    return { hasJSON: jsonCount > 0, jsonCount };
  } catch {
    return { hasJSON: false, jsonCount: 0 };
  }
};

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
    console.log('Current content length:', currentContent.length);
    
    const formatted = formatJSON(currentContent);
    console.log('Formatted content length:', formatted.length);
    console.log('Content changed:', formatted !== currentContent);
    
    if (formatted !== currentContent) {
      // Update the editor content
      editor.commands.setContent(formatted);
      // Also call onChange to ensure parent component is updated
      onChange(formatted);
      console.log('JSON formatted successfully');
    } else {
      console.log('No JSON found to format');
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
          'prose prose-sm max-w-none border border-border rounded-md bg-background',
          'focus-within:ring-2 focus-within:ring-ring focus-within:border-ring',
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
            'prose-mark:bg-yellow-200 prose-mark:text-yellow-900 dark:prose-mark:bg-yellow-800 dark:prose-mark:text-yellow-100',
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
            <span className="bg-yellow-200 text-yellow-900 dark:bg-yellow-800 dark:text-yellow-100 px-1 rounded text-xs">
              H
            </span>
          </button>
          
          {/* JSON Format Button */}
          {hasJSON && (
            <button
              onClick={handleFormatJSON}
              className="p-1 rounded hover:bg-background transition-colors font-mono text-sm bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300"
              title="Format JSON"
            >
              JSON
            </button>
          )}
          
          {/* Always show format button for prompt editing */}
          <button
            onClick={handleFormatJSON}
            className="p-1 rounded hover:bg-background transition-colors font-mono text-sm bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300"
            title="Format JSON in Text"
          >
            Format
          </button>
        </div>
      )}
      
      {/* JSON indicator */}
      {hasJSON && (
        <div className="absolute top-2 left-2 text-xs text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 px-2 py-1 rounded border border-blue-200 dark:border-blue-800">
          {jsonCount > 1 ? `${jsonCount} JSON objects detected` : 'JSON detected'} - Auto-formatted
        </div>
      )}
    </div>
  );
};
