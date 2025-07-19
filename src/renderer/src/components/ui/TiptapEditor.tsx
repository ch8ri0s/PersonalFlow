import React from 'react';
import { cn } from '../../lib/utils';

interface TiptapEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  mode?: 'text' | 'code';
  language?: string;
}

export const TiptapEditor: React.FC<TiptapEditorProps> = ({
  value,
  onChange,
  placeholder = 'Write something...',
  className,
  mode = 'text',
  language = 'markdown',
  ...props
}) => {
  const isCodeMode = mode === 'code';
  
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={cn(
        'w-full min-h-[100px] p-3 rounded-md border border-gray-200 dark:border-gray-700',
        'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100',
        'focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-indigo-400',
        'placeholder:text-gray-400 dark:placeholder:text-gray-500',
        'resize-y',
        isCodeMode && 'font-mono text-sm leading-relaxed',
        isCodeMode && 'whitespace-pre-wrap',
        className
      )}
      style={{
        tabSize: 2,
        lineHeight: isCodeMode ? '1.5' : '1.6',
        fontSize: isCodeMode ? '14px' : '16px',
      }}
      spellCheck={!isCodeMode}
      wrap={isCodeMode ? 'off' : 'soft'}
      {...props}
    />
  );
}; 