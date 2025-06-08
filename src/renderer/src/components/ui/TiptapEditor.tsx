import React from 'react';
import { cn } from '../../lib/utils';

interface TiptapEditorProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export const TiptapEditor: React.FC<TiptapEditorProps> = ({
  value,
  onChange,
  placeholder = 'Write something...',
  className,
  ...props
}) => {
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
        className
      )}
      {...props}
    />
  );
}; 