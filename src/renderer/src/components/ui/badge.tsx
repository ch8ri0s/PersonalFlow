import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "../../lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200",
        primary: "bg-brand-100 dark:bg-brand-900 text-brand-800 dark:text-brand-200", 
        secondary: "bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-200",
        success: "bg-success-100 dark:bg-success-900 text-success-800 dark:text-success-200",
        warning: "bg-warning-100 dark:bg-warning-900 text-warning-800 dark:text-warning-200",
        error: "bg-error-100 dark:bg-error-900 text-error-800 dark:text-error-200",
        destructive: "bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-200",
        info: "bg-info-100 dark:bg-info-900 text-info-800 dark:text-info-200",
        outline: "text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800"
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
