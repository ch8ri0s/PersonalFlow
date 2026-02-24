// SPDX-License-Identifier: EUPL-1.2
/**
 * Stores - Zustand store exports
 *
 * Re-exports all Zustand stores for easy imports throughout the app.
 */

// UI Store
export {
  useUIStore,
  selectSidebars,
  selectConfirmationModal,
  selectGlobalLoading,
  selectDrawer,
  selectGlobalAddModal,
  selectViewMode,
  selectGraphMode,
  selectLastClassicRoute,
  type UIStore,
  type ConfirmationOptions,
  type ViewMode,
  type GraphViewMode,
  type GraphModeState,
} from './uiStore';

// Contact Form Store
export {
  useContactFormStore,
  selectFormData,
  selectValidationErrors,
  selectIsValid,
  selectIsDirty,
  selectIsSubmitting,
  type ContactFormStore,
  type ContactFormData,
  type WorkflowOptions,
  type EmailEntry,
  type PhoneEntry,
  type ValidationErrors,
} from './contactFormStore';
