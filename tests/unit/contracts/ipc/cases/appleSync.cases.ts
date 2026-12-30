// SPDX-License-Identifier: EUPL-1.2
/**
 * macContacts:* — `appleSyncClient` (integrationConfig: no key transform)
 * plus the raw `kg.invoke('macContacts:…')` status read. apple-contacts is
 * the one plugin the AD-31 hidden-sources list leaves loaded.
 */
import { appleSyncClient } from '../../../../../src/renderer/src/ipc/clients';
import { viaClient, viaKg, type ContractCase } from '../contract';

const HOOK =
  'src/renderer/src/components/settings/panels/hooks/useAppleSync.ts';
const PANEL =
  'src/renderer/src/components/settings/panels/IntegrationsPanel.tsx';

export function appleSyncCases(): ContractCase[] {
  const a = (method: string, source: string) => ({
    channel: `macContacts:${method}`,
    site: `appleSyncClient.${method}`,
    source,
  });
  return [
    viaClient(
      a(
        'disconnect',
        'src/renderer/src/hooks/app/integrationStatusChannels.ts:246'
      ),
      appleSyncClient.disconnect
    ),
    viaClient(
      a(
        'getPermissionStatus',
        'src/renderer/src/pages/onboarding/step1/appleSync.ts:119'
      ),
      appleSyncClient.getPermissionStatus
    ),
    viaClient(a('getStatus', `${PANEL}:138`), appleSyncClient.getStatus),
    // DW-1326: no args — the pane address is pinned in main.
    viaClient(
      a(
        'openPrivacySettings',
        'src/renderer/src/hooks/integrations/useOpenContactsPrivacySettings.ts:27'
      ),
      appleSyncClient.openPrivacySettings
    ),
    viaClient(
      a(
        'getSyncHealth',
        'src/renderer/src/components/settings/panels/diagnostics/ConnectorSyncHealthList.tsx:273'
      ),
      appleSyncClient.getSyncHealth
    ),
    viaClient(a('getSyncStates', `${HOOK}:119`), appleSyncClient.getSyncStates),
    viaClient(
      a('getWriteBackStatus', `${HOOK}:143`),
      appleSyncClient.getWriteBackStatus
    ),
    viaClient(
      a(
        'import',
        'src/renderer/src/components/settings/panels/AppleContactsWelcomeModal.tsx:87'
      ),
      appleSyncClient.import,
      { direction: 'from_apple', auto_deduplicate: true }
    ),
    viaClient(
      a('processWriteBackQueue', `${HOOK}:438`),
      appleSyncClient.processWriteBackQueue
    ),
    viaClient(
      a('requestPermission', `${HOOK}:228`),
      appleSyncClient.requestPermission
    ),
    viaClient(
      a('resetAllImports', `${PANEL}:268`),
      appleSyncClient.resetAllImports
    ),
    viaClient(
      a('retryFailedWriteBacks', `${HOOK}:449`),
      appleSyncClient.retryFailedWriteBacks
    ),
    viaClient(
      a('retryQuarantined', `${HOOK}:457`),
      appleSyncClient.retryQuarantined
    ),
    viaClient(a('setAutoSync', `${HOOK}:371`), appleSyncClient.setAutoSync, {
      enabled: true,
    }),
    viaClient(
      a('setSyncInterval', `${HOOK}:382`),
      appleSyncClient.setSyncInterval,
      { minutes: 30 }
    ),
    viaClient(a('sync', `${HOOK}:327`), appleSyncClient.sync, {
      direction: 'from_apple',
      auto_deduplicate: true,
    }),
    viaKg(
      {
        channel: 'macContacts:getStatus',
        label: 'integration status',
        site: 'kg.invoke:macContacts:getStatus',
        source: 'src/renderer/src/hooks/app/integrationStatusChannels.ts:93',
      },
      'invoke',
      'macContacts:getStatus',
      {}
    ),
    viaKg(
      {
        channel: 'macContacts:requestPermission',
        label: 'integration connect',
        site: 'kg.invoke:macContacts:requestPermission',
        source: 'src/renderer/src/hooks/app/integrationStatusChannels.ts:209',
      },
      'invoke',
      'macContacts:requestPermission',
      {}
    ),
  ];
}
