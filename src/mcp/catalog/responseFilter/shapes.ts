// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4: the vocabulary each tool uses to declare its success payload
 * for the response filter (`toolProjections.ts`). A key a tool does not
 * declare is dropped, so a new field stays hidden until someone classifies
 * it.
 *
 * - `value`: kept as is (host-provenance keys stripped inside it).
 *   `freeText` values are dropped in Summaries Only (D5); `redact` names the
 *   redaction kind that removes the key.
 * - `ref`: an entity id, declared in `entity_refs`.
 * - `object` / `array`: structure, keys allowlisted.
 * - `record`: an entity record (a contact, or any entity summary). Its keys
 *   are {@link ENTITY_RECORD_KEYS} plus `extra`; Summaries Only reduces it
 *   to `id, type, name, company, summary`.
 */
import type { RedactionField } from '../../../shared/agentSurface/agentHostGrant';

export interface ValueShape {
  readonly kind: 'value';
  readonly freeText?: boolean;
  readonly redact?: RedactionField;
  /** A person's name: null when it holds an address and `email` is redacted. */
  readonly personName?: boolean;
}

export interface RefShape {
  readonly kind: 'ref';
  /** The entity type when the position fixes it (`gap-analysis`: Contact). */
  readonly type?: string;
}

export interface ObjectShape {
  readonly kind: 'object';
  readonly keys: Readonly<Record<string, Shape>>;
}

export interface ArrayShape {
  readonly kind: 'array';
  readonly of: Shape;
}

export interface RecordShape {
  readonly kind: 'record';
  /** The type of a record that carries no `type` key (contact mappers). */
  readonly defaultType?: string;
  /** Keys this position adds to a record (`search-graph`'s `score`). */
  readonly extra?: Readonly<Record<string, Shape>>;
}

export type Shape =
  ValueShape | RefShape | ObjectShape | ArrayShape | RecordShape;

export const value = (
  options: {
    freeText?: boolean;
    redact?: RedactionField;
    personName?: boolean;
  } = {}
): ValueShape => ({ kind: 'value', ...options });

/** A name-bearing value (see {@link ValueShape.personName}). */
export const personName = (): ValueShape => value({ personName: true });

/**
 * Free text: dropped in Summaries Only (D5); in default mode, any string in
 * it (at any depth) that carries an email address or phone number of a
 * redacted kind becomes null (D8, `dropTextCarryingRedactedKind`).
 */
export const freeText = (redact?: RedactionField): ValueShape =>
  value(redact ? { freeText: true, redact } : { freeText: true });

export const ref = (type?: string): RefShape =>
  type ? { kind: 'ref', type } : { kind: 'ref' };

export const obj = (keys: Record<string, Shape>): ObjectShape => ({
  kind: 'object',
  keys,
});

export const arr = (of: Shape): ArrayShape => ({ kind: 'array', of });

export const record = (
  options: { defaultType?: string; extra?: Record<string, Shape> } = {}
): RecordShape => ({ kind: 'record', ...options });

/**
 * The keys an entity record may carry (`mapEntityToContact`,
 * `mapEntitySummary`, and the inline contact / entity refs of the tools).
 * `id` is declared in `entity_refs`; `name` is also removed for an `Email`,
 * `Phone` or `Note` record when its kind is redacted (`redaction.ts`).
 */
export const ENTITY_RECORD_KEYS: Readonly<Record<string, Shape>> = {
  id: ref(),
  type: value(),
  name: personName(),
  first_name: personName(),
  last_name: personName(),
  company: value(),
  job_title: value(),
  tags: value(),
  emails: value({ redact: 'email' }),
  phones: value({ redact: 'phone' }),
  linkedin_url: freeText(),
  created_at: freeText(),
};
