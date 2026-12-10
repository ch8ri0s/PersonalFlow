// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration channels: gmail:*, gmail:scan:*, linkedin:*, outlook:*,
 * calendar:* and connector:*. The typed clients use integrationConfig (no
 * key transform); several status/connect sites call `kg.invoke('<literal>')`
 * directly. gmail / linkedin / outlook / calendar are on the AD-31 hidden
 * list: their handlers register only with the list off, which is how this
 * sweep boots main (the code ships and must stay correct when unhidden).
 */
import {
  connectorClient,
  gmailClient,
  gmailScanClient,
  linkedinClient,
  outlookClient,
} from '../../../../../src/renderer/src/ipc/clients';
import { viaClient, viaKg, type ContractCase } from '../contract';
import { id, isoDate, text } from '../sentinels';

const GMAIL_PANEL =
  'src/renderer/src/components/AIAssistant/GmailSyncPanel.tsx';
const CHANNELS = 'src/renderer/src/hooks/app/integrationStatusChannels.ts';

/** A `kg.invoke('<channel>', {})` status / connect call. */
function literal(channel: string, source: string, payload: unknown = {}) {
  return viaKg(
    { channel, label: 'kg.invoke', site: `kg.invoke:${channel}`, source },
    'invoke',
    channel,
    payload
  );
}

export function integrationCases(): ContractCase[] {
  const g = (method: string, source: string) => ({
    channel: `gmail:${method}`,
    site: `gmailClient.${method}`,
    source,
  });
  return [
    viaClient(
      g('completeOAuth', 'src/renderer/src/pages/OAuthCallback.tsx:58'),
      gmailClient.completeOAuth,
      { code: text('code'), state: text('state') }
    ),
    viaClient(
      g('forceReloadCredentials', `${GMAIL_PANEL}:171`),
      gmailClient.forceReloadCredentials
    ),
    viaClient(
      g(
        'getContactSuggestions',
        'src/renderer/src/components/ContactIntelligence/hooks/useGmailSuggestions.ts:64'
      ),
      gmailClient.getContactSuggestions,
      { limit: 20, offset: 0 }
    ),
    viaClient(
      g('getRecentEmails', `${GMAIL_PANEL}:80`),
      gmailClient.getRecentEmails,
      {
        limit: 5,
      }
    ),
    viaClient(g('getStatus', `${GMAIL_PANEL}:45`), gmailClient.getStatus),
    viaClient(
      g('getUpcomingEvents', `${GMAIL_PANEL}:101`),
      gmailClient.getUpcomingEvents,
      { limit: 5 }
    ),
    viaClient(
      g(
        'refresh',
        'src/renderer/src/components/suggestions/useSuggestionsInbox.ts:171'
      ),
      gmailClient.refresh,
      { force: true }
    ),
    viaClient(
      g(
        'rejectSuggestion',
        'src/renderer/src/components/ContactIntelligence/hooks/useGmailSuggestions.ts:175'
      ),
      gmailClient.rejectSuggestion,
      { suggestionId: id(), reason: text('reason') }
    ),
    viaClient(g('startOAuth', `${GMAIL_PANEL}:144`), gmailClient.startOAuth),
    viaClient(
      {
        channel: 'gmail:scan:createSuggestions',
        site: 'gmailScanClient.createSuggestions',
        source: 'src/renderer/src/hooks/integrations/useGmailScan.ts:48',
      },
      gmailScanClient.createSuggestions
    ),
    viaKg(
      {
        channel: 'gmail:scan:createSuggestions',
        label: 'onboarding',
        site: 'kg.gmailScan.createSuggestions',
        source: 'src/renderer/src/pages/onboarding/GmailOnboarding.tsx:346',
      },
      'gmailScan.createSuggestions'
    ),
    viaClient(
      {
        channel: 'gmail:scan:progress',
        site: 'gmailScanClient.progress',
        source:
          'src/renderer/src/components/suggestions/useSuggestionsInbox.ts:185',
      },
      gmailScanClient.progress
    ),
    viaKg(
      {
        channel: 'gmail:scan:start',
        site: 'kg.gmailScan.start',
        source: 'src/renderer/src/pages/onboarding/GmailOnboarding.tsx:284',
      },
      'gmailScan.start',
      { since: isoDate(), max_unique_senders: 50, max_emails: 2000 }
    ),
    viaKg(
      {
        channel: 'gmail:scan:cancel',
        site: 'kg.gmailScan.cancel',
        source: 'src/renderer/src/pages/onboarding/GmailOnboarding.tsx:387',
      },
      'gmailScan.cancel'
    ),
    viaClient(
      {
        channel: 'linkedin:getApiPort',
        site: 'linkedinClient.getApiPort',
        source: 'src/renderer/src/hooks/app/useLinkedInExtensionStatus.ts:64',
      },
      linkedinClient.getApiPort
    ),
    viaClient(
      {
        channel: 'linkedin:getCaptureDiagnostics',
        site: 'linkedinClient.getCaptureDiagnostics',
        source: 'src/renderer/src/hooks/app/useCaptureDiagnostics.ts:50',
      },
      linkedinClient.getCaptureDiagnostics
    ),
    viaClient(
      {
        channel: 'linkedin:healthCheck',
        site: 'linkedinClient.healthCheck',
        source: 'src/renderer/src/hooks/app/useLinkedInExtensionStatus.ts:82',
      },
      linkedinClient.healthCheck
    ),
    viaClient(
      {
        channel: 'linkedin:openExtensionFolder',
        site: 'linkedinClient.openExtensionFolder',
        source:
          'src/renderer/src/hooks/app/useOpenLinkedInExtensionFolder.ts:29',
      },
      linkedinClient.openExtensionFolder
    ),
    viaClient(
      {
        channel: 'linkedin:searchWithManualSelection',
        site: 'linkedinClient.searchWithManualSelection',
        source:
          'src/renderer/src/components/contact/StreamlinedContactAdvanced.tsx:306',
      },
      linkedinClient.searchWithManualSelection,
      { query: text('query') }
    ),
    viaClient(
      {
        channel: 'linkedin:enrichProfile',
        site: 'linkedinClient.enrichProfile',
        source: 'src/renderer/src/utils/linkedinEnrichment.ts:145',
        reproduces:
          "'linkedin:enrichProfile' has no registered ipcMain handler",
        knownMismatch:
          'no handler registers linkedin:enrichProfile (not in ipc-mirror-baseline.json either: the operations interface has no Channel: marker) — its only caller enrichFromLinkedIn() is exported but never imported: dead, propose delete',
      },
      linkedinClient.enrichProfile,
      'https://www.linkedin.com/in/sentinel-profile'
    ),
    viaClient(
      {
        channel: 'outlook:getAppRegistration',
        site: 'outlookClient.getAppRegistration',
        source: 'src/renderer/src/hooks/privacy/connectSetup.ts:69',
      },
      outlookClient.getAppRegistration
    ),
    viaClient(
      {
        channel: 'outlook:setAppRegistration',
        site: 'outlookClient.setAppRegistration',
        source: 'src/renderer/src/hooks/privacy/connectSetup.ts:95',
      },
      outlookClient.setAppRegistration,
      { clientId: id(), tenant: 'common' }
    ),
    viaClient(
      {
        channel: 'outlook:getSyncStatus',
        site: 'outlookClient.getSyncStatus',
        source:
          'src/renderer/src/components/settings/panels/hooks/useOutlookSync.ts:113',
      },
      outlookClient.getSyncStatus
    ),
    viaClient(
      {
        channel: 'outlook:sync',
        site: 'outlookClient.sync',
        source:
          'src/renderer/src/components/settings/panels/hooks/useOutlookSync.ts:99',
      },
      outlookClient.sync
    ),
    viaClient(
      {
        channel: 'connector:authenticate',
        site: 'connectorClient.authenticate',
        source: 'src/renderer/src/hooks/app/useConnectors.ts:243',
      },
      connectorClient.authenticate,
      { name: 'apple-contacts', credentials: {} }
    ),
    viaClient(
      {
        channel: 'connector:disconnect',
        site: 'connectorClient.disconnect',
        source: 'src/renderer/src/hooks/app/useConnectors.ts:306',
      },
      connectorClient.disconnect,
      { name: 'apple-contacts', integrationId: id() }
    ),
    viaClient(
      {
        channel: 'connector:list',
        site: 'connectorClient.list',
        source: 'src/renderer/src/hooks/app/useConnectors.ts:112',
      },
      connectorClient.list
    ),
    viaClient(
      {
        channel: 'connector:stats',
        site: 'connectorClient.stats',
        source: 'src/renderer/src/hooks/app/useConnectors.ts:132',
      },
      connectorClient.stats
    ),
    literal('calendar:connect', `${CHANNELS}:225`),
    literal('calendar:getStatus', `${CHANNELS}:117`),
    literal('gmail:forceReloadCredentials', `${CHANNELS}:260`),
    literal(
      'gmail:getStatus',
      'src/renderer/src/hooks/app/useIntegrationStatus.ts:252'
    ),
    literal('gmail:startOAuth', `${CHANNELS}:201`),
    literal(
      'linkedin:dmaGetStatus',
      'src/renderer/src/hooks/app/useLinkedInDmaStatus.ts:214'
    ),
    literal('linkedin:getStatus', `${CHANNELS}:66`),
    literal(
      'linkedin:setExtensionCaptureConsent',
      'src/renderer/src/components/settings/panels/LinkedInCaptureConsentRow.tsx:87',
      { granted: true }
    ),
    literal('linkedin:refreshConnection', `${CHANNELS}:270`),
    literal('linkedin:startOAuth', `${CHANNELS}:205`),
    literal('outlook:getStatus', `${CHANNELS}:148`),
    literal('outlook:startOAuth', `${CHANNELS}:229`),
    viaClient(
      {
        channel: 'outlook:getSyncHealth',
        site: 'outlookClient.getSyncHealth',
        source:
          'src/renderer/src/components/settings/panels/OutlookSyncHealthBlock.tsx:101',
      },
      outlookClient.getSyncHealth
    ),
    literal(
      'linkedin:getExtensionCaptureConsent',
      'src/renderer/src/components/settings/panels/LinkedInCaptureConsentRow.tsx:62'
    ),
  ];
}
