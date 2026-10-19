// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2 / AD-19: composition of the RelationshipScoreScheduler.
 * A domain scheduler (nightly pass + debounced per-contact recompute), not a
 * generic job table. Lives in the phase-init layer, the approved place to
 * construct and start long-lived services.
 */
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { RelationshipScoreRepository } from '../../repositories/RelationshipScoreRepository';
import { onContactInteractionInserted } from '../../repositories/contactInteractionEvents';
import { RelationshipScoreService } from '../../services/kg/relationship/RelationshipScoreService';
import { RelationshipScoreScheduler } from '../../services/kg/relationship/RelationshipScoreScheduler';

export async function startRelationshipScoreScheduler(deps: {
  db: IDatabaseAccess;
}): Promise<RelationshipScoreScheduler> {
  const repository = new RelationshipScoreRepository(deps.db);
  const service = new RelationshipScoreService({ repository });
  const scheduler = new RelationshipScoreScheduler({
    service,
    repository,
    subscribe: onContactInteractionInserted,
    now: () => Date.now(),
  });
  await scheduler.start();
  return scheduler;
}
