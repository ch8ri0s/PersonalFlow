/**
 * ContactModal - Unified contact creation/editing modal
 *
 * Re-exports the unified ContactModal component which supports:
 * - WizardVariant: Multi-step wizard (Information → Deduplication → Company)
 * - FormVariant: Single-form quick creation/editing
 *
 * Usage:
 * ```tsx
 * // Wizard mode (default for create)
 * <ContactModal variant="wizard" mode="create" open={true} onOpenChange={setOpen} onSubmit={handleSubmit} />
 *
 * // Form mode (streamlined)
 * <ContactModal variant="form" mode="create" displayMode="simple" open={true} onOpenChange={setOpen} onSubmit={handleSubmit} />
 * ```
 */

// Re-export the unified ContactModal component and its types
export { ContactModal, default } from './ContactModal';

// Re-export all types for external consumers
export type {
  ContactModalProps,
  ContactModalVariant,
  FormDisplayMode,
  WizardContactModalProps,
  FormContactModalProps,
} from './ContactModal';

export type {
  ContactFormData,
  ContactSubmissionData,
  ContactModalInitialData,
  WorkflowStep,
  WorkflowData,
  WorkflowOptions,
  EmailEntry,
  PhoneEntry,
  BackendEmailEntry,
  BackendPhoneEntry,
  BackendContactData,
  InformationStepData,
  DeduplicationStepData,
  CompanyStepData,
  DuplicateCheckResult,
  PossibleDuplicate,
  DuplicateAnalysisDetails,
  MergeSelections,
  EmploymentDetails,
  BaseStepProps,
  StepOutputData,
  InformationStepProps,
  DeduplicationStepProps,
  CompanyStepProps,
  StepIndicatorItem,
} from './types';
