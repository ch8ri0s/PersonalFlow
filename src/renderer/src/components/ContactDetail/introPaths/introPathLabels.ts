// SPDX-License-Identifier: EUPL-1.2
/**
 * Stories 95.4 / 95.5 — wording and routes of the intro-path cards: each
 * step's link, its accessible name and the relation shown on the arrow.
 */
import type { TFunction } from 'i18next';
import type { PathEntity, PathRelation } from '../../shared/ConnectionPath';
import {
  isPersonRelationType,
  personRelationLabelKey,
} from '../../../../../shared/relations/personRelationTypes';

/** Profile route of a path step. */
export function introStepHref(entity: PathEntity): string {
  return entity.type === 'Company'
    ? `/companies/${entity.id}`
    : `/contacts/${entity.id}`;
}

/** A relation worded for the step that starts at `fromEntityId`. */
export function introRelationLabel(
  t: TFunction,
  relation: PathRelation,
  fromEntityId: string
): string {
  const fromSide = relation.fromEntityId === fromEntityId;
  if (relation.relationType === 'works_at') {
    return t(fromSide ? 'introPaths.worksAt' : 'introPaths.employs');
  }
  if (isPersonRelationType(relation.relationType)) {
    return t(
      personRelationLabelKey(relation.relationType, fromSide ? 'from' : 'to')
    );
  }
  return relation.relationType;
}

/** A relation as a verb phrase for a sentence ("is a colleague of"). */
export function introRelationSentence(
  t: TFunction,
  relation: PathRelation,
  fromEntityId: string
): string {
  if (!isPersonRelationType(relation.relationType)) {
    return introRelationLabel(t, relation, fromEntityId);
  }
  const side = relation.fromEntityId === fromEntityId ? 'from' : 'to';
  return t(`introPaths.relationSentence.${relation.relationType}.${side}`);
}

export const firstNameOf = (entity: PathEntity): string =>
  entity.firstName || entity.name;

/** "Ask Ana Ruiz first. Ana Ruiz knows Ben Ortiz." for the first step. */
export function askFirstDescription(
  t: TFunction,
  entities: PathEntity[],
  relations: PathRelation[]
): string {
  const [first, next] = entities;
  if (!first || !next || !relations[0]) return '';
  return t('introPaths.askFirstDescription', {
    name: first.name,
    relation: introRelationSentence(t, relations[0], first.id),
    next: next.name,
  });
}

/** Accessible name of each linked step. */
export function introStepLabel(
  t: TFunction,
  entities: PathEntity[],
  relations: PathRelation[],
  index: number
): string {
  if (index === 0) return askFirstDescription(t, entities, relations);
  const entity = entities[index];
  return t(
    entity.type === 'Company'
      ? 'introPaths.companyStep'
      : 'introPaths.personStep',
    { name: entity.name }
  );
}
