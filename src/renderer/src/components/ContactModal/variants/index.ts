/**
 * ContactModal Variants - Unified exports
 *
 * Two variants for contact creation/editing:
 * - WizardVariant: Multi-step wizard workflow (Information → Deduplication → Company)
 * - FormVariant: Single-form workflow for quick creation/editing
 */

// Wizard Variant (multi-step)
export { WizardVariant } from './WizardVariant';
export type { WizardVariantProps } from './WizardVariant';
export { useWizardState } from './useWizardState';
export { useWizardHandlers } from './useWizardHandlers';
export { useWizardSubmit } from './useWizardSubmit';
export { WizardStepIndicator } from './WizardStepIndicator';
export { WizardStepContent } from './WizardStepContent';
export { WizardFooter } from './WizardFooter';
export { ValidationErrors } from './ValidationErrors';
export { WORKFLOW_STEPS } from './workflowSteps';

// Form Variant (single-form)
export { FormVariant } from './FormVariant';
export type { FormVariantProps } from './FormVariant';
export { useFormVariantState, useConfirmationAutoProceeed } from './useFormVariantState';
export type { UseFormVariantStateParams, UseFormVariantStateResult } from './useFormVariantState';
export { FormVariantDialogs } from './FormVariantDialogs';
export type { FormVariantDialogsProps } from './FormVariantDialogs';
