// SPDX-License-Identifier: EUPL-1.2
/**
 * useToast Hook — Re-export from canonical location
 *
 * The primary implementation lives in `./app/useToast.ts`.
 * This module re-exports everything so that existing imports
 * (`from '../useToast'`) continue to work.
 */

export {
  useToast,
  showProgressToast,
  sanitizeContent,
  getSafeErrorMessage,
  truncate,
  rawToast,
} from './app/useToast';

export type {
  ToastConfig,
  UndoToastConfig,
  PromiseToastMessages,
  Toast,
  ToastOptions,
} from './app/useToast';
