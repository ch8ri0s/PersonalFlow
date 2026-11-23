// SPDX-License-Identifier: EUPL-1.2
/**
 * The agent read scope token (Story 72.5): the branded value and its only
 * constructor, with no import at all, so service `.types` files can name it
 * without a dependency cycle. The scope's meaning — the allowlist and the
 * SQL fragments — lives in `agentReadScope.ts`, which re-exports this.
 */

const AGENT_SCOPE_BRAND: unique symbol = Symbol('AgentReadScope');

/**
 * Proof that a read is made for an agent. Only {@link createAgentReadScope}
 * builds one, so a read service method that requires it cannot be called
 * unscoped by accident.
 */
export interface AgentReadScope {
  readonly [AGENT_SCOPE_BRAND]: true;
  /**
   * D7: ids of contacts whose `company` / `company_name` text has the key of
   * a hidden Company, with no `works_at` behind it. Computed per call in JS
   * (SQLite `lower()` is ASCII-only).
   */
  readonly legacy_hidden_company_contact_ids: readonly string[];
  /** D3 / D7: the company-identity keys of the hidden Companies. */
  readonly hidden_company_keys: readonly string[];
}

/** The only constructor of an {@link AgentReadScope}. */
export function createAgentReadScope(
  input: {
    legacy_hidden_company_contact_ids?: readonly string[];
    hidden_company_keys?: readonly string[];
  } = {}
): AgentReadScope {
  const scope = {
    legacy_hidden_company_contact_ids: Object.freeze([
      ...(input.legacy_hidden_company_contact_ids ?? []),
    ]),
    hidden_company_keys: Object.freeze([...(input.hidden_company_keys ?? [])]),
  };
  // Non-enumerable: a spread or JSON copy is not a scope.
  Object.defineProperty(scope, AGENT_SCOPE_BRAND, { value: true });
  return Object.freeze(scope) as AgentReadScope;
}

/** True for a value built by {@link createAgentReadScope}. */
export function isAgentReadScope(value: unknown): value is AgentReadScope {
  return (
    typeof value === 'object' &&
    value !== null &&
    Reflect.get(value, AGENT_SCOPE_BRAND) === true
  );
}
