/**
 * workflowSteps - Workflow step definitions for WizardVariant
 *
 * Extracted from WizardVariant.tsx to reduce component size
 * and comply with ESLint max-lines-per-function rules.
 */

import { InformationStep } from '../steps/InformationStep';
import { DeduplicationStep } from '../steps/DeduplicationStep';
import { CompanyStep } from '../steps/CompanyStep';
import type { WorkflowStep } from '../types';

// =============================================================================
// Workflow Steps Configuration
// =============================================================================

export const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    id: 'information',
    title: 'Contact Information',
    description: 'Basic details and contact methods',
    component: InformationStep,
    showInMode: ['create', 'update'],
  },
  {
    id: 'deduplication',
    title: 'Duplicate Check',
    description: 'Check for existing contacts',
    component: DeduplicationStep,
    showInMode: ['create'],
  },
  {
    id: 'company',
    title: 'Company & Employment',
    description: 'Work details and relationships',
    component: CompanyStep,
    showInMode: ['create'],
  },
];
