// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.2 / 95.7 — the stored relation behind a duplicate person-relation
 * refusal, read from a camelCased IPC payload and worded for the user. One
 * wording for every surface that reports it: the Add relationship dialog and
 * an accepted assistant proposal ("Already recorded: Ben Ortiz manages Ana
 * Ruiz.").
 */
import {
  isPersonRelationType,
  personRelationLabelKey,
} from '../../../shared/relations/personRelationTypes';
import type { DuplicateRelationRefusal } from '../ipc/operations/relationOperations';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** `raw` as a {@link DuplicateRelationRefusal}, or null when it is not one. */
export function readDuplicateRelation(
  raw: unknown
): DuplicateRelationRefusal | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;
  const isNameOrNull = (v: unknown) => typeof v === 'string' || v === null;
  const valid =
    typeof d.fromEntityId === 'string' &&
    typeof d.toEntityId === 'string' &&
    isNameOrNull(d.fromName) &&
    isNameOrNull(d.toName) &&
    isPersonRelationType(d.relationType) &&
    typeof d.isEnded === 'boolean';
  return valid ? (d as unknown as DuplicateRelationRefusal) : null;
}

/** "Already recorded: Ben Ortiz manages Ana Ruiz." (+ Past guidance) */
export function describeDuplicateRelation(
  t: Translate,
  duplicate: DuplicateRelationRefusal
): string {
  const unnamed = t('contacts.relationships.unnamed');
  const sentence = t('contacts.relationships.duplicate', {
    from: duplicate.fromName ?? unnamed,
    relation: t(personRelationLabelKey(duplicate.relationType, 'from')),
    to: duplicate.toName ?? unnamed,
  });
  return duplicate.isEnded
    ? `${sentence} ${t('contacts.relationships.duplicateEnded')}`
    : sentence;
}
