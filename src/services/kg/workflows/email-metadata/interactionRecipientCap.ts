// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 55.4 — mass-mail guard for interaction recording.
 *
 * A message addressed to many recipients (newsletters, all-hands, list blasts)
 * is not a meaningful per-contact "interaction". No existing recipient cap was
 * reusable (Q3), so this introduces a net-new one. Kept as a pure predicate so
 * the boundary is unit-testable without the workflow.
 *
 * Only the outbound recipient fan-out (`toEmails` + `ccEmails`) counts toward
 * the cap — `fromEmail` is a single sender and never a fan-out signal.
 */

import type { EmailHeaderEnvelope } from '../../../../plugins/core/types';

/** Max to+cc recipients before a message is treated as a mass-mail and skipped. */
export const MAX_INTERACTION_RECIPIENTS = 25;

/**
 * True when the envelope is eligible for interaction recording, i.e. its
 * to+cc recipient count is within {@link MAX_INTERACTION_RECIPIENTS}.
 */
export function shouldRecordInteractions(
  envelope: EmailHeaderEnvelope
): boolean {
  const recipientCount = envelope.toEmails.length + envelope.ccEmails.length;
  return recipientCount <= MAX_INTERACTION_RECIPIENTS;
}
