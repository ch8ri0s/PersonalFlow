// SPDX-License-Identifier: EUPL-1.2
/** kg:privacy:* and kg:sensitivity:* (typed clients, defaultConfig). */
import {
  privacyClient,
  sensitivityClient,
} from '../../../../../src/renderer/src/ipc/clients';
import { viaClient, type ContractCase } from '../contract';
import { id, isoDate, text } from '../sentinels';

const PRIVACY = 'src/renderer/src/hooks/privacy';

export function privacyCases(): ContractCase[] {
  const p = (method: string, source: string) => ({
    channel: `kg:privacy:${method}`,
    site: `privacyClient.${method}`,
    source,
  });
  return [
    viaClient(
      p(
        'declineConsent',
        'src/renderer/src/components/settings/privacy/IntegrationConsentRow.tsx:358'
      ),
      privacyClient.declineConsent,
      { integrationType: 'mac_contacts' }
    ),
    viaClient(
      p('exportAuditLog', `${PRIVACY}/useAuditLog.ts:142`),
      privacyClient.exportAuditLog,
      { format: 'csv', dateRange: { from: isoDate(), to: isoDate() } }
    ),
    viaClient(
      p('getAgentActivity', `${PRIVACY}/useAgentActivity.ts:135`),
      privacyClient.getAgentActivity,
      {
        filters: { hostId: 'claude-desktop', outcome: 'refused' },
        pagination: { limit: 25, offset: 0 },
      }
    ),
    viaClient(
      p('getAgentActivityCounter', `${PRIVACY}/useAgentActivity.ts:81`),
      privacyClient.getAgentActivityCounter
    ),
    viaClient(
      p('getAuditLog', `${PRIVACY}/useAuditLog.ts:103`),
      privacyClient.getAuditLog,
      {
        // useAuditLog builds these filter keys in snake_case itself.
        filters: {
          event_type: 'consent_change',
          integration: text('integration'),
          date_from: isoDate(),
          date_to: isoDate(),
        },
        pagination: { limit: 50, offset: 0 },
      }
    ),
    viaClient(
      p('getConsents', 'src/renderer/src/hooks/useConsent.ts:98'),
      privacyClient.getConsents
    ),
    viaClient(
      p('getIntegrationManifest', `${PRIVACY}/useIntegrationManifest.ts:98`),
      privacyClient.getIntegrationManifest,
      { integrationType: 'mac_contacts' }
    ),
    viaClient(
      p('getNetworkAllowlist', `${PRIVACY}/useNetworkAllowlist.ts:48`),
      privacyClient.getNetworkAllowlist
    ),
    viaClient(
      p('getTelemetryDataDescription', `${PRIVACY}/useTelemetry.ts:77`),
      privacyClient.getTelemetryDataDescription
    ),
    viaClient(
      p('getTelemetryStatus', `${PRIVACY}/useTelemetry.ts:63`),
      privacyClient.getTelemetryStatus
    ),
    viaClient(
      p('setTelemetryEnabled', `${PRIVACY}/useTelemetry.ts:93`),
      privacyClient.setTelemetryEnabled,
      { enabled: true }
    ),
    viaClient(
      p('grantConsent', `${PRIVACY}/useAgentHostGrants.ts:139`),
      privacyClient.grantConsent,
      { integrationType: 'agent_host', hostId: 'claude-desktop' }
    ),
    viaClient(
      p('revokeConsent', `${PRIVACY}/useAgentHostGrants.ts:143`),
      privacyClient.revokeConsent,
      { integrationType: 'agent_host', hostId: 'claude-desktop' }
    ),
    viaClient(
      p('hasConsent', `${PRIVACY}/useConsentGatedConnect.ts:95`),
      privacyClient.hasConsent,
      { integrationType: 'mac_contacts' }
    ),
    viaClient(
      p('listAgentHostGrants', `${PRIVACY}/useAgentHostGrants.ts:79`),
      privacyClient.listAgentHostGrants
    ),
    viaClient(
      p('updateAgentHostGrant', `${PRIVACY}/useAgentHostGrants.ts:154`),
      privacyClient.updateAgentHostGrant,
      {
        hostId: 'claude-desktop',
        toolModes: [{ tool: 'search_contacts', mode: 'off' }],
        mergeMode: 'propose',
        redactedFields: ['email', 'notes'],
        summariesOnly: true,
      }
    ),
    viaClient(
      {
        channel: 'kg:sensitivity:get',
        site: 'sensitivityClient.get',
        source: 'src/renderer/src/hooks/domain/useEntitySensitivity.ts:43',
      },
      sensitivityClient.get,
      { entityId: id() }
    ),
    viaClient(
      {
        channel: 'kg:sensitivity:getMany',
        site: 'sensitivityClient.getMany',
        source: 'src/renderer/src/hooks/domain/useSensitiveIds.ts:44',
      },
      sensitivityClient.getMany,
      { entityIds: [id(), id()] }
    ),
    viaClient(
      {
        channel: 'kg:sensitivity:set',
        site: 'sensitivityClient.set',
        source: 'src/renderer/src/hooks/domain/useEntitySensitivity.ts:74',
      },
      sensitivityClient.set,
      { entityId: id(), sensitive: true }
    ),
  ];
}
