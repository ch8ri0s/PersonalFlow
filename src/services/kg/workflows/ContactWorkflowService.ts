// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Workflow Service — facade re-export shim.
 *
 * The implementation lives in `./contactWorkflow/ContactWorkflowFacade`
 * (Phase 2.4a split). This file is kept so existing imports of
 * `ContactWorkflowService` from `services/kg/workflows/ContactWorkflowService`
 * continue to resolve to the same class. New code should prefer importing
 * the sub-services directly.
 */
export { ContactWorkflowFacade as ContactWorkflowService } from './contactWorkflow/ContactWorkflowFacade';
export type {
  ContactCreationWorkflowOptions,
  ContactCreationResult,
  ContactUpdateOptions,
  ContactUpdateResult,
} from './contactWorkflow/ContactWorkflowFacade.types';
