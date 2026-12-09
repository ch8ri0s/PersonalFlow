// SPDX-License-Identifier: EUPL-1.2
/**
 * hooks/app/integrationStatusChannels.ts — Settings → Integrations connect /
 * disconnect / refresh. Disconnect and refresh build the channel from the
 * service id (`${serviceId}:disconnect`), which no static scan or mirror
 * gate can see, so every service id the Integrations list can show
 * (pages/settings/integrationServices.ts) is driven through the REAL
 * exported function.
 */
import {
  invokeConnectChannel,
  invokeDisconnectChannel,
  invokeRefreshChannel,
} from '../../../../../src/renderer/src/hooks/app/integrationStatusChannels';
import { viaClient, type ContractCase } from '../contract';

const SRC = 'src/renderer/src/hooks/app/useIntegrationStatus.ts';
const t = (key: string) => key;

export function integrationStatusCases(): ContractCase[] {
  const spec = (
    channel: string,
    fn: string,
    serviceId: string,
    line: number
  ) => ({
    channel,
    label: serviceId,
    site: `integrationStatusChannels.${fn}`,
    source: `${SRC}:${line}`,
    // The service id picks the channel; it is not a payload value.
    untraced: { [serviceId]: 'selects the channel, never sent as payload' },
  });
  return [
    // Connect: every listed id has an explicit branch.
    viaClient(
      spec('gmail:startOAuth', 'invokeConnectChannel', 'gmail', 381),
      invokeConnectChannel,
      'gmail',
      t
    ),
    viaClient(
      spec('linkedin:startOAuth', 'invokeConnectChannel', 'linkedin', 381),
      invokeConnectChannel,
      'linkedin',
      t
    ),
    viaClient(
      spec(
        'macContacts:requestPermission',
        'invokeConnectChannel',
        'macContacts',
        381
      ),
      invokeConnectChannel,
      'macContacts',
      t
    ),
    viaClient(
      spec('calendar:connect', 'invokeConnectChannel', 'calendar', 381),
      invokeConnectChannel,
      'calendar',
      t
    ),
    viaClient(
      spec('outlook:startOAuth', 'invokeConnectChannel', 'outlook', 381),
      invokeConnectChannel,
      'outlook',
      t
    ),

    // Disconnect: macContacts goes through appleSyncClient, the rest are templated.
    viaClient(
      spec(
        'macContacts:disconnect',
        'invokeDisconnectChannel',
        'macContacts',
        426
      ),
      invokeDisconnectChannel,
      'macContacts'
    ),
    viaClient(
      spec('gmail:disconnect', 'invokeDisconnectChannel', 'gmail', 426),
      invokeDisconnectChannel,
      'gmail'
    ),
    viaClient(
      spec('linkedin:disconnect', 'invokeDisconnectChannel', 'linkedin', 426),
      invokeDisconnectChannel,
      'linkedin'
    ),
    viaClient(
      spec('calendar:disconnect', 'invokeDisconnectChannel', 'calendar', 426),
      invokeDisconnectChannel,
      'calendar'
    ),
    viaClient(
      spec('outlook:disconnect', 'invokeDisconnectChannel', 'outlook', 426),
      invokeDisconnectChannel,
      'outlook'
    ),

    // Refresh: gmail / macContacts / outlook have explicit branches; the rest are templated.
    viaClient(
      spec(
        'gmail:forceReloadCredentials',
        'invokeRefreshChannel',
        'gmail',
        456
      ),
      invokeRefreshChannel,
      'gmail'
    ),
    viaClient(
      spec('macContacts:getStatus', 'invokeRefreshChannel', 'macContacts', 456),
      invokeRefreshChannel,
      'macContacts'
    ),
    viaClient(
      spec('outlook:getStatus', 'invokeRefreshChannel', 'outlook', 456),
      invokeRefreshChannel,
      'outlook'
    ),
    viaClient(
      spec('calendar:refresh', 'invokeRefreshChannel', 'calendar', 456),
      invokeRefreshChannel,
      'calendar'
    ),
    viaClient(
      {
        ...spec('linkedin:refresh', 'invokeRefreshChannel', 'linkedin', 456),
        reproduces: "'linkedin:refresh' has no registered ipcMain handler",
        knownMismatch:
          'IntegrationDetailDialog offers Refresh for every connected service; for LinkedIn the templated `${serviceId}:refresh` invokes linkedin:refresh, which no handler registers (the plugin has linkedin:refreshConnection) — the button always errors. Hidden in production by AD-31; invisible to the ipc-mirror gate because the channel is built from a template',
      },
      invokeRefreshChannel,
      'linkedin'
    ),
  ];
}
