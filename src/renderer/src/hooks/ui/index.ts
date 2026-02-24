// SPDX-License-Identifier: EUPL-1.2
// UI Utility Hooks - Generic, reusable UI utilities

// Async & State Management
export { useAsync } from './useAsync';
export type { UseAsyncOptions, UseAsyncReturn } from './useAsync';

export { useAsyncOperation } from './useAsyncOperation';

// Form & Input Utilities
export { useDebounce } from './useDebounce';

export { useFormValidation } from './useFormValidation';
export type {
  ValidationRule,
  ValidationRules,
  UseFormValidationReturn,
} from './useFormValidation';

export { useSettingsSearch } from './useSettingsSearch';

// DOM & Browser Utilities
export { useClickOutside } from './useClickOutside';

export { useIntersectionObserver } from './useIntersectionObserver';
export type { UseIntersectionObserverOptions } from './useIntersectionObserver';

export { useKeyPress } from './useKeyPress';
export type { UseKeyPressOptions } from './useKeyPress';

export { useLocalStorage } from './useLocalStorage';

// Pagination
export { usePagination } from './usePagination';
export type {
  UsePaginationOptions,
  UsePaginationReturn,
} from './usePagination';

// Table Utilities
export { useColumnPersistence } from './useColumnPersistence';

export { useTableActions } from './useTableActions';
export type {
  UseTableActionsProps,
  UseTableActionsReturn,
} from './useTableActions';

export { useTableState } from './useTableState';
export type {
  TableEntity,
  FieldAccessor,
  UseTableStateProps,
  UseTableStateReturn,
} from './useTableState';

// Modal & Confirmation Utilities
export { useConfirmationModal } from './useConfirmationModal';

export { useDeleteConfirmation } from './useDeleteConfirmation';

// Command Palette
export { useCommandPalette } from './useCommandPalette';
export type {
  UseCommandPaletteOptions,
  UseCommandPaletteReturn,
} from './useCommandPalette';
