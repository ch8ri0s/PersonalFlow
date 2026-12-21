// SPDX-License-Identifier: EUPL-1.2
/**
 * What an assistant reads when a per-host grant refuses a call (Story 71.3).
 * Shared by the ledger gate (main) and the headless gate, so both paths
 * word one refusal the same way. Static text only: no host, tool or contact
 * data is interpolated.
 */
import { END_RELATIONSHIP_TOOL } from '../shared/agentSurface/agentHostGrant';

/** `HOST_NOT_ENABLED`: no grant, or a pending one. */
export const HOST_NOT_ENABLED_MESSAGE =
  'This assistant is not enabled in PersonalFLOW. Ask the user to enable it in Settings → Integrations → AI Agent Access; do not retry until they do.';

/**
 * `HOST_NOT_ENABLED` (headless): no `legacy-unnamed` grant. Agent access
 * creates it when it is turned on, so an install that had agent access on
 * before per-assistant permissions needs it turned off and on again
 * (green field, no upgrade step).
 */
export const LEGACY_HOST_NO_GRANT_MESSAGE =
  'PersonalFLOW has no permissions set up for this assistant yet. Ask the user to turn agent access off and on again in PersonalFLOW (Settings → Integrations → AI Agent Access); do not retry until they have.';

/**
 * `HOST_NOT_ENABLED` (headless): the grant could not be read. The usual
 * cause is a database PersonalFLOW has not opened since this update (the
 * headless server runs no migrations).
 */
export const HOST_UNCONFIRMED_MESSAGE =
  'PersonalFLOW could not confirm that this assistant is enabled, so this call was refused. Ask the user to open PersonalFLOW once so it can finish updating, then try again.';

/**
 * `CONSENT_REVOKED`: the user revoked this assistant. Shared by both gates
 * and the ledger's mid-session revoke (Story 92.10), so every revoke names
 * where to turn the assistant back on.
 */
export const CONSENT_REVOKED_MESSAGE =
  "The user revoked this assistant's access in PersonalFLOW. Tell the user they can enable it again in Settings → Integrations → AI Agent Access; do not retry until they do.";

/** `TOOL_OFF`: the tool's mode is `off` for this assistant. */
export const TOOL_OFF_MESSAGE =
  'This tool is switched off for this assistant in PersonalFLOW (Settings → Integrations → AI Agent Access).';

/** `TOOL_OFF` for the end-relationship tool. */
export const END_RELATION_OFF_MESSAGE =
  'Ending relationships is switched off for this assistant in PersonalFLOW. End the relationship in the PersonalFLOW app instead.';

/** The `TOOL_OFF` message for `tool`. */
export function toolOffMessage(tool: string): string {
  return tool === END_RELATIONSHIP_TOOL
    ? END_RELATION_OFF_MESSAGE
    : TOOL_OFF_MESSAGE;
}
