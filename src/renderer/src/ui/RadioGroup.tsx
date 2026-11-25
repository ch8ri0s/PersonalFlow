// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { cn } from '../lib/utils';
import { Circle } from 'lucide-react';

interface RadioGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  value?: string;
  onValueChange?: (value: string) => void;
}

const RadioGroup = React.forwardRef<HTMLDivElement, RadioGroupProps>(
  ({ className, value, onValueChange, children, ...props }, ref) => {
    return (
      <div ref={ref} className={cn('grid gap-2', className)} {...props}>
        {React.Children.map(children, (child) => {
          if (
            React.isValidElement(child) &&
            child.props &&
            typeof child.props === 'object'
          ) {
            const childProps = child.props as any;
            return React.cloneElement(child as React.ReactElement<any>, {
              ...childProps,
              checked: childProps.value === value,
              onClick: () => onValueChange?.(childProps.value),
            });
          }
          return child;
        })}
      </div>
    );
  }
);
RadioGroup.displayName = 'RadioGroup';

const RadioGroupItem = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    checked?: boolean;
    value?: string;
  }
>(({ className, checked, value: _value, ...props }, ref) => {
  return (
    <button
      ref={ref}
      type="button"
      role="radio"
      aria-checked={checked}
      className={cn(
        'aspect-square h-4 w-4 rounded-full border border-muted-foreground text-primary ring-offset-background focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
        checked && 'border-primary',
        className
      )}
      {...props}
    >
      {checked && (
        <Circle
          className="h-2.5 w-2.5 fill-current text-primary"
          aria-hidden="true"
        />
      )}
    </button>
  );
});
RadioGroupItem.displayName = 'RadioGroupItem';

export { RadioGroup, RadioGroupItem };
