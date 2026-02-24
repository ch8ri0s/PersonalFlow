// SPDX-License-Identifier: EUPL-1.2
import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Combines multiple class values into a single string and merges Tailwind CSS classes
 * @param inputs - The class values to combine
 * @returns The merged class names string
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
