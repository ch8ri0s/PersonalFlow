// SPDX-License-Identifier: EUPL-1.2
/**
 * Type for an enhancement progress step.
 *
 * Extracted to a leaf module so the ProgressStep child component can import it
 * without importing back into EnhancementProgress — which previously formed a
 * runtime import cycle.
 */
export interface EnhancementProgressStep {
  id: string;
  label: string;
  status: 'waiting' | 'in-progress' | 'completed' | 'error';
}
