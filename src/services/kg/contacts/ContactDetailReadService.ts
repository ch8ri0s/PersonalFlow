// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact detail read path: hydrate, map employment/notes, last interaction.
 * IPC handlers stay parse → delegate → wrap.
 */

import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { ServiceResultBuilder } from '../../../utils/ServiceResultBuilder';
import type { Entity } from '../../../types/kg';
import { isContact } from '../entityType';
import type { ContactDetailReadDeps } from './ContactDetailRead.types';
import type {
  ContactDetailReadParams,
  ContactNote,
  Employment,
  HydratedContactResponse,
  LastInteraction,
} from './ContactDetailRead.types';
import {
  sortEmployment,
  toLastInteraction,
  transformContactToFrontend,
  transformToEmployment,
  transformToNote,
} from './contactDetailReadTransforms';

const INTERACTION_TYPES = new Set(['Note', 'Meeting', 'Call']);
const MAX_BATCH_LAST_INTERACTIONS = 200;

export class ContactDetailReadService {
  constructor(private readonly services: ContactDetailReadDeps) {}

  async getDetail(
    params: ContactDetailReadParams
  ): Promise<ServiceResult<HydratedContactResponse>> {
    if (
      !this.services.kgEntityService ||
      !this.services.kgRelationshipService
    ) {
      return ServiceResultBuilder.error('Required services not available');
    }

    const loaded = await this.loadContact(params.id);
    if (!loaded.success || !loaded.data) {
      return ServiceResultBuilder.error(loaded.error || 'Contact not found');
    }

    const contact = transformContactToFrontend(loaded.data);
    const employment = await this.loadEmployment(params);
    const notes = await this.loadNotes(params);
    const lastInteraction = await this.loadLastInteraction(params);

    return ServiceResultBuilder.success({
      contact,
      employment,
      ...(params.include_notes && notes ? { notes } : {}),
      ...(params.include_last_interaction !== false && lastInteraction
        ? { lastInteraction }
        : {}),
    });
  }

  async batchLastInteractions(
    contactIds: string[]
  ): Promise<ServiceResult<Record<string, LastInteraction>>> {
    if (
      !this.services.kgEntityService ||
      !this.services.kgRelationshipService
    ) {
      return ServiceResultBuilder.error('Required services not available');
    }

    const ids = contactIds.slice(0, MAX_BATCH_LAST_INTERACTIONS);
    const map = await this.fetchBatchLastInteractions(ids);
    const interactionsObj: Record<string, LastInteraction> = {};
    for (const [id, interaction] of map) {
      interactionsObj[id] = interaction;
    }
    return ServiceResultBuilder.success(interactionsObj);
  }

  private async loadContact(id: string): Promise<ServiceResult<Entity>> {
    const contactResult = await this.services.kgEntityService.getEntity(id);
    if (!contactResult.success || !contactResult.data) {
      return ServiceResultBuilder.error('Contact not found');
    }
    const contactEntity = contactResult.data as Entity;
    if (!isContact(contactEntity)) {
      return ServiceResultBuilder.error('Entity is not a Contact');
    }

    let hydratedContact = contactEntity;
    if (this.services.contactHydrationService) {
      const hydrationResult =
        await this.services.contactHydrationService.hydrateContact(
          contactEntity,
          {
            includeEmails: true,
            includePhones: true,
            includeCompany: true,
          }
        );
      if (hydrationResult.success && hydrationResult.data) {
        hydratedContact = hydrationResult.data;
      }
    }
    return ServiceResultBuilder.success(hydratedContact);
  }

  private async loadEmployment(
    params: ContactDetailReadParams
  ): Promise<Employment[]> {
    if (params.include_employment === false) {
      return [];
    }

    const relationsResult =
      await this.services.kgRelationshipService!.queryRelations({
        from_entity_id: params.id,
        relation_type: 'works_at',
      });
    if (
      !relationsResult.success ||
      !relationsResult.data ||
      relationsResult.data.length === 0
    ) {
      return [];
    }

    const companyIds = relationsResult.data.map((r) => r.to_entity_id);
    const companiesResult =
      await this.services.kgEntityService.getEntitiesByIds(companyIds);
    const companyMap = new Map<string, Entity>();
    if (companiesResult.success && companiesResult.data) {
      for (const company of companiesResult.data as Entity[]) {
        companyMap.set(company.id, company);
      }
    }

    const employment = relationsResult.data.map((relation) => {
      const company = companyMap.get(relation.to_entity_id) || null;
      return transformToEmployment(relation, company);
    });
    employment.sort(sortEmployment);
    return employment;
  }

  private async loadNotes(
    params: ContactDetailReadParams
  ): Promise<ContactNote[] | undefined> {
    if (!params.include_notes) {
      return undefined;
    }

    const notesRelations =
      await this.services.kgRelationshipService!.queryRelations({
        from_entity_id: params.id,
        relation_type: 'has_note',
      });
    if (
      !notesRelations.success ||
      !notesRelations.data ||
      notesRelations.data.length === 0
    ) {
      return undefined;
    }

    const noteIds = notesRelations.data.map((r) => r.to_entity_id);
    const notesResult =
      await this.services.kgEntityService.getEntitiesByIds(noteIds);
    if (!notesResult.success || !notesResult.data) {
      return undefined;
    }

    return (notesResult.data as Entity[]).map(transformToNote).sort((a, b) => {
      const dateA = new Date(a.createdAt).getTime();
      const dateB = new Date(b.createdAt).getTime();
      return dateB - dateA;
    });
  }

  private async loadLastInteraction(
    params: ContactDetailReadParams
  ): Promise<LastInteraction | undefined> {
    if (params.include_last_interaction === false) {
      return undefined;
    }
    return this.fetchLastInteraction(params.id);
  }

  private async fetchLastInteraction(
    contactId: string
  ): Promise<LastInteraction> {
    const interactionRelations =
      await this.services.kgRelationshipService!.queryRelations({
        from_entity_id: contactId,
      });

    if (!interactionRelations.success || !interactionRelations.data) {
      return { date: null, type: null };
    }

    const interactionRels = interactionRelations.data.filter(
      (r) =>
        r.relation_type === 'has_note' || r.relation_type === 'participated_in'
    );
    if (interactionRels.length === 0) {
      return { date: null, type: null };
    }

    const interactionIds = interactionRels.map((r) => r.to_entity_id);
    const interactionsResult =
      await this.services.kgEntityService!.getEntitiesByIds(interactionIds);
    if (!interactionsResult.success || !interactionsResult.data) {
      return { date: null, type: null };
    }

    const interactions = (interactionsResult.data as Entity[])
      .filter((e) => INTERACTION_TYPES.has(e.type))
      .sort((a, b) => {
        const dateA = new Date(a.created_at || 0).getTime();
        const dateB = new Date(b.created_at || 0).getTime();
        return dateB - dateA;
      });

    if (interactions.length === 0) {
      return { date: null, type: null };
    }
    return toLastInteraction(interactions[0]);
  }

  private async fetchBatchLastInteractions(
    contactIds: string[]
  ): Promise<Map<string, LastInteraction>> {
    const result = new Map<string, LastInteraction>();
    for (const id of contactIds) {
      result.set(id, { date: null, type: null });
    }
    if (contactIds.length === 0) {
      return result;
    }

    const batchRelationsResult =
      await this.services.kgRelationshipService!.getBatchRelationships(
        contactIds,
        ['has_note', 'participated_in']
      );
    if (!batchRelationsResult?.success || !batchRelationsResult.data) {
      return result;
    }

    const relationsByContact = batchRelationsResult.data;
    const allInteractionIds = this.collectInteractionIds(relationsByContact);
    if (allInteractionIds.size === 0) {
      return result;
    }

    const interactionsResult =
      await this.services.kgEntityService!.getEntitiesByIds(
        Array.from(allInteractionIds)
      );
    if (!interactionsResult.success || !interactionsResult.data) {
      return result;
    }

    const interactionMap = new Map<string, Entity>();
    for (const entity of interactionsResult.data as Entity[]) {
      if (INTERACTION_TYPES.has(entity.type)) {
        interactionMap.set(entity.id, entity);
      }
    }

    this.applyLatestInteraction(
      contactIds,
      relationsByContact,
      interactionMap,
      result
    );
    return result;
  }

  private collectInteractionIds(
    relationsByContact: Record<string, { to_entity_id: string }[]>
  ): Set<string> {
    const allInteractionIds = new Set<string>();
    for (const relations of Object.values(relationsByContact)) {
      for (const rel of relations) {
        allInteractionIds.add(rel.to_entity_id);
      }
    }
    return allInteractionIds;
  }

  private applyLatestInteraction(
    contactIds: string[],
    relationsByContact: Record<string, { to_entity_id: string }[]>,
    interactionMap: Map<string, Entity>,
    result: Map<string, LastInteraction>
  ): void {
    for (const contactId of contactIds) {
      const relations = relationsByContact[contactId] || [];
      const contactInteractions: Entity[] = [];
      for (const rel of relations) {
        const entity = interactionMap.get(rel.to_entity_id);
        if (entity) {
          contactInteractions.push(entity);
        }
      }
      if (contactInteractions.length === 0) {
        continue;
      }
      contactInteractions.sort((a, b) => {
        const dateA = new Date(a.created_at || 0).getTime();
        const dateB = new Date(b.created_at || 0).getTime();
        return dateB - dateA;
      });
      result.set(contactId, toLastInteraction(contactInteractions[0]));
    }
  }
}
