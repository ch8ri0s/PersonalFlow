// SPDX-License-Identifier: EUPL-1.2
/**
 * useGmailConsentRetry — DW-321.
 *
 * A consent-stopped activity hides Retry until `gmail` consent is actually
 * granted. The answer comes from the consent record (`useConsent`), not from
 * a click on this card: consent granted elsewhere (Settings, the inbox
 * banner, another card) shows Retry, and a revoke hides it again. Retry
 * stays hidden while the read is loading or failed. `refresh` re-reads the
 * record after the card's own consent row reports a change.
 */
import { useConsent } from '../../hooks/useConsent';
import type { ActivityItem } from '../../hooks/activity/useActivityCenter';

/** Workflows whose consent refusals come from Gmail (DW-321). */
const GMAIL_SOURCED_WORKFLOWS: ReadonlySet<string> = new Set([
  'gmail_scan',
  'suggestion_pipeline',
  'data_source_scan',
]);

export function isGmailSourcedWorkflow(
  workflowType: ActivityItem['workflowType']
): boolean {
  return GMAIL_SOURCED_WORKFLOWS.has(workflowType);
}

export interface GmailConsentRetry {
  retryBlocked: boolean;
  refresh: () => void;
}

export function useGmailConsentRetry(): GmailConsentRetry {
  const { consents, isLoading, refresh } = useConsent();
  const gmail = consents.find((c) => c.integrationType === 'gmail');
  const granted =
    !isLoading &&
    gmail?.granted === true &&
    gmail.revokedAt == null &&
    gmail.unreadable !== true;
  return {
    retryBlocked: !granted,
    refresh: () => void refresh(),
  };
}
