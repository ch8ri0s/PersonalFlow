// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type = 'text', ...props }, ref) => {
  return (
    <input
      type={type}
      ref={ref}
      className={cn(
        'flex h-9 w-full rounded-md border border-transparent bg-transparent px-3 py-2 text-sm text-foreground outline-none',
        'placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50',
        'focus-visible:bg-[var(--surface-subtle)] focus-visible:ring-1 focus-visible:ring-ring/30',
        className
      )}
      {...props}
    />
  );
});
Input.displayName = 'Input';

export { Input };
