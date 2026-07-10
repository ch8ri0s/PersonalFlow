// SPDX-License-Identifier: EUPL-1.2
/**
 * Factory-pattern IPC handler for `kg:workflow:createContact`.
 *
 * Guards service availability, delegates to the workflow service, and broadcasts
 * a `kg:change` event on success. The handler is a thin orchestrator: it returns
 * the service's ServiceResult unchanged.
 */
import type {
  CreateContactDeps,
  CreateContactParams,
  CreatedContact,
  ServiceResult,
} from './handlerTypes';

export function makeCreateContactHandler(deps: CreateContactDeps) {
  return async function handler(
    params: CreateContactParams
  ): Promise<ServiceResult<{ contact: CreatedContact }>> {
    if (!deps.service) {
      return {
        success: false,
        error: 'Contact creation service is not available',
      };
    }

    const result = await deps.service.createContact({
      contact_data: params.contact_data,
      create_relations: params.create_relations ?? true,
    });

    if (result.success && result.data?.contact?.id) {
      deps.broadcast({
        entityType: 'contact',
        operation: 'created',
        entityId: result.data.contact.id,
      });
    }

    return result;
  };
}
