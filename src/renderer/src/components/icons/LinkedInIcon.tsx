// SPDX-License-Identifier: EUPL-1.2
import { forwardRef } from 'react';
import type { LucideProps } from 'lucide-react';

/**
 * LinkedIn icon — local replacement for the `Linkedin` export that
 * lucide-react v1 removed when it split brand icons out of the main package.
 *
 * Drop-in compatible with the LucideIcon API: accepts `size`, `color`,
 * `strokeWidth`, `className`, `aria-*`, and any other SVGAttributes.
 */
export const LinkedInIcon = forwardRef<SVGSVGElement, LucideProps>(
  (
    { size = 24, color = 'currentColor', strokeWidth = 2, className, ...rest },
    ref
  ) => (
    <svg
      ref={ref}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...rest}
    >
      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
      <rect width="4" height="12" x="2" y="9" />
      <circle cx="4" cy="4" r="2" />
    </svg>
  )
);

LinkedInIcon.displayName = 'LinkedInIcon';
