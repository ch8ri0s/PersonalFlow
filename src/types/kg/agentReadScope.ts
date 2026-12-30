// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent read scope (Story 72.5, AD-22): the one definition of what an AI
 * assistant on the External Agent Surface may see. Mirrors `hiddenKinds.ts`:
 * plain constants and SQL fragments, no service import, so repositories can
 * use it without inverting the layer order.
 *
 * An entity is out of scope (hidden) when any of these holds:
 * - it is not current (`is_current = 0` or `deleted_at` set);
 * - its type is not in the agent allowlist (D1, {@link AGENT_TYPE_VISIBILITY});
 * - its id is in `entity_sensitivity` (Story 72.1);
 * - it is the target of a current attachment relation
 *   ({@link ATTACHMENT_RELATION_TYPES}) from a Sensitive entity.
 *
 * Sensitivity is read by subquery inside every fragment, so a toggle in the
 * app applies on the next agent call. A relation is in scope when it is
 * current and both endpoints are in scope.
 */

import type { EntityType } from './entity.types';

/**
 * D1 (user decision 2026-11-22): every `EntityType` member is classified.
 * Adding a member to the union fails typecheck here until someone decides
 * whether assistants may see it; stored types outside the union are hidden.
 */
export const AGENT_TYPE_VISIBILITY: Readonly<
  Record<EntityType, 'visible' | 'hidden'>
> = {
  User: 'hidden',
  Contact: 'visible',
  Company: 'visible',
  Tag: 'visible',
  Email: 'visible',
  Phone: 'visible',
  SocialProfile: 'visible',
  Meeting: 'visible',
  Call: 'visible',
  Note: 'visible',
  Activity: 'visible',
  Task: 'hidden',
  Setting: 'hidden',
  Preference: 'hidden',
  Consent: 'hidden',
  Integration: 'hidden',
  SyncState: 'hidden',
  SyncConfig: 'hidden',
  VideoConferencePlatform: 'hidden',
  EmailProvider: 'hidden',
  SavedPath: 'hidden',
  AuditLog: 'hidden',
};

/** The entity types an assistant may see, derived from the classification. */
export const AGENT_VISIBLE_ENTITY_TYPES: readonly EntityType[] = (
  Object.keys(AGENT_TYPE_VISIBILITY) as EntityType[]
).filter(
  // eslint-disable-next-line security/detect-object-injection -- own keys of a literal
  (type) => AGENT_TYPE_VISIBILITY[type] === 'visible'
);

/** True when `type` is an allowlisted agent-visible entity type. */
export function isAgentVisibleType(type: string | null | undefined): boolean {
  return (
    typeof type === 'string' &&
    (AGENT_VISIBLE_ENTITY_TYPES as readonly string[]).includes(type)
  );
}

/**
 * Relations that attach an entity to its owner: the target of one of these
 * from a Sensitive entity is hidden with it ("everything attached to it").
 */
export const ATTACHMENT_RELATION_TYPES = [
  'has_email',
  'has_phone',
  'has_social_profile',
  'has_note',
] as const;

/**
 * Contact property keys that carry the employer's identity (D2 / D7, plus
 * `headline` and `company_logo_url` by D8, user decision 2026-11-22). For a
 * contact whose company is hidden, they are stripped from output and ignored
 * in search matching. `job_title` stays (D2); a company name inside it or in
 * any other free-form key is residual R6.
 *
 * `current_position` and `title` too (2026-12-12): contact tools show them as
 * the job title when `job_title` is empty, and as free text they can name the
 * employer ("CTO at Acme"), as `headline` does. Stripping them for a hidden
 * employer keeps that fallback from widening R6.
 */
export const AGENT_COMPANY_PROPERTY_KEYS = [
  'company',
  'company_name',
  'company_id',
  'headline',
  'company_logo_url',
  'current_position',
  'title',
] as const;

export {
  createAgentReadScope,
  isAgentReadScope,
  type AgentReadScope,
} from './agentReadScopeToken';
import type { AgentReadScope } from './agentReadScopeToken';

const quoted = (values: readonly string[]): string =>
  values.map((v) => `'${v.replaceAll("'", "''")}'`).join(', ');

/** A SQL fragment and its positional parameters. */
export interface SqlFragment {
  sql: string;
  params: unknown[];
}

/**
 * Boolean SQL: the entity row `alias` is in scope. Parameter-free, so it can
 * be inlined anywhere. `alias` must be a table alias, not a table name.
 */
export function agentScopedEntitySql(alias: string): string {
  return `(${alias}.is_current = 1 AND ${alias}.deleted_at IS NULL
    AND ${alias}.type IN (${quoted(AGENT_VISIBLE_ENTITY_TYPES)})
    AND NOT EXISTS (SELECT 1 FROM entity_sensitivity ${alias}_s
      WHERE ${alias}_s.entity_id = ${alias}.id)
    AND NOT EXISTS (SELECT 1 FROM relations ${alias}_ar
      JOIN entity_sensitivity ${alias}_as ON ${alias}_as.entity_id = ${alias}_ar.from_entity_id
      WHERE ${alias}_ar.to_entity_id = ${alias}.id
        AND ${alias}_ar.relation_type IN (${quoted(ATTACHMENT_RELATION_TYPES)})
        AND ${alias}_ar.is_current = 1 AND ${alias}_ar.deleted_at IS NULL))`;
}

/**
 * A parameter-free `SELECT` of every id hidden by sensitivity: the Sensitive
 * entities and the targets of their current attachment relations — the
 * part of {@link agentScopedEntitySql} beyond liveness and type, as a set.
 * Uncorrelated, so `x NOT IN (…)` reads it once per statement (Story 95.6,
 * `IntroPathRepository`, which already pins live agent-visible types).
 */
export function agentSensitivityHiddenIdsSql(): string {
  return `SELECT hs.entity_id FROM entity_sensitivity hs
    UNION SELECT har.to_entity_id FROM relations har
      JOIN entity_sensitivity has ON has.entity_id = har.from_entity_id
      WHERE har.relation_type IN (${quoted(ATTACHMENT_RELATION_TYPES)})
        AND har.is_current = 1 AND har.deleted_at IS NULL`;
}

/** Boolean SQL: the entity whose id is the column `idColumn` is in scope. */
export function agentScopedEntityIdSql(
  idColumn: string,
  alias: string
): string {
  return `EXISTS (SELECT 1 FROM entities ${alias}
    WHERE ${alias}.id = ${idColumn} AND ${agentScopedEntitySql(alias)})`;
}

/**
 * Boolean SQL: the relation row `alias` is in scope — current, with both
 * endpoints in scope.
 */
export function agentScopedRelationSql(alias: string): string {
  const fromInScope = agentScopedEntityIdSql(
    alias + '.from_entity_id',
    alias + '_fe'
  );
  const toInScope = agentScopedEntityIdSql(
    alias + '.to_entity_id',
    alias + '_te'
  );
  return `(${alias}.is_current = 1 AND ${alias}.deleted_at IS NULL
    AND ${fromInScope}
    AND ${toInScope})`;
}

/**
 * A `SELECT` of every entity some in-scope relation names as an endpoint:
 * the agent orphan predicate, shared by `crm-summary` and the gap rollup so
 * their orphan counts stay equal (`gapRollupParity.test.ts`).
 */
export function agentConnectedIdsSql(): string {
  return `SELECT cr.from_entity_id FROM relations cr WHERE ${agentScopedRelationSql('cr')}
    UNION
    SELECT ct.to_entity_id FROM relations ct WHERE ${agentScopedRelationSql('ct')}`;
}

/**
 * D2 / D7: a `SELECT` of the ids of contacts whose company is hidden — the
 * source of a current `works_at` to a hidden entity, plus the scope's D7
 * legacy-text ids (through `json_each(?)`).
 */
export function agentHiddenEmployerIdsSql(scope: AgentReadScope): SqlFragment {
  return {
    sql: `SELECT hw.from_entity_id FROM relations hw
      JOIN entities hc ON hc.id = hw.to_entity_id
      WHERE hw.relation_type = 'works_at'
        AND hw.is_current = 1 AND hw.deleted_at IS NULL
        AND NOT ${agentScopedEntitySql('hc')}
      UNION SELECT value FROM json_each(?)`,
    params: [JSON.stringify(scope.legacy_hidden_company_contact_ids)],
  };
}

/** The `properties` JSON of `alias` with every company key removed. */
export function agentCompanyBlindPropertiesSql(alias: string): string {
  const paths = AGENT_COMPANY_PROPERTY_KEYS.map((k) => `'$.${k}'`).join(', ');
  return `(CASE WHEN json_valid(${alias}.properties)
    THEN json_remove(${alias}.properties, ${paths}) ELSE '' END)`;
}

/**
 * D2: boolean SQL that keeps a row of `alias` unless it is a hidden-employer
 * contact that does not match every token on its name or on its properties
 * with the company keys removed. No token: hidden-employer rows are dropped.
 */
export function agentCompanyBlindMatchSql(
  alias: string,
  scope: AgentReadScope,
  tokens: readonly string[]
): SqlFragment {
  const hidden = agentHiddenEmployerIdsSql(scope);
  const blind = agentCompanyBlindPropertiesSql(alias);
  const perToken = tokens.map(
    () => `(${alias}.name LIKE ? OR ${blind} LIKE ?)`
  );
  const match = perToken.length > 0 ? perToken.join(' AND ') : '0';
  return {
    sql: `(${alias}.id NOT IN (${hidden.sql}) OR (${match}))`,
    params: [
      ...hidden.params,
      ...tokens.flatMap((token) => [`%${token}%`, `%${token}%`]),
    ],
  };
}

/** Whitespace tokens of a search query, as the D2 re-check reads them. */
export function agentQueryTokens(query: string): string[] {
  return query.trim().split(/\s+/).filter(Boolean);
}
