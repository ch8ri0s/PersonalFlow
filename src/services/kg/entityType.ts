// SPDX-License-Identifier: EUPL-1.2
/**
 * Canonical taxonomy for entity kinds and predicates for type-discrimination
 * checks against the KG `Entity.type` field. Replaces 40+ scattered
 * `entity.type === 'X'` literal comparisons (Phase 3.3, master plan
 * success criterion #5).
 *
 * Predicates accept `{ type?: string } | null | undefined` so they work
 * uniformly across:
 *   - rich `Entity` instances from `src/types/kg/entity.types`
 *   - graph-node shapes (renderer-side `{ type, label, ... }`)
 *   - handler-param shapes (e.g. `{ type: string, data: ... }`)
 *   - any nullable holder
 */

export const ENTITY_KINDS = [
  'Contact',
  'Company',
  'Email',
  'Phone',
  'Tag',
  'Skill',
  'Meeting',
  'Note',
  'Task',
] as const;

export type EntityKind = (typeof ENTITY_KINDS)[number];

type TypeHolder = { type?: string | null } | null | undefined;

export const isContact = (e: TypeHolder): boolean => e?.type === 'Contact';
export const isCompany = (e: TypeHolder): boolean => e?.type === 'Company';
export const isEmail = (e: TypeHolder): boolean => e?.type === 'Email';
export const isPhone = (e: TypeHolder): boolean => e?.type === 'Phone';
export const isTag = (e: TypeHolder): boolean => e?.type === 'Tag';
export const isSkill = (e: TypeHolder): boolean => e?.type === 'Skill';
export const isMeeting = (e: TypeHolder): boolean => e?.type === 'Meeting';
export const isNote = (e: TypeHolder): boolean => e?.type === 'Note';
export const isTask = (e: TypeHolder): boolean => e?.type === 'Task';
