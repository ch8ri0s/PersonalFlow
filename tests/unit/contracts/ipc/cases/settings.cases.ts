// SPDX-License-Identifier: EUPL-1.2
/**
 * kg:settings:* (settingsClient / settingsDirectClient — settingsConfig:
 * no key transform, setting keys are stored verbatim) and the raw
 * `window.kg` system entries.
 */
import {
  settingsClient,
  settingsDirectClient,
} from '../../../../../src/renderer/src/ipc/clients';
import { viaClient, viaKg, type ContractCase } from '../contract';
import { isoDate } from '../sentinels';

const ASSISTANT = 'src/renderer/src/components/assistant';
const PANELS = 'src/renderer/src/components/settings/panels';
const GRANTS_HOOK = 'src/renderer/src/hooks/privacy/useAgentHostGrants.ts';

export function settingsCases(): ContractCase[] {
  const s = (method: string, source: string) => ({
    channel: `kg:settings:${method}`,
    site: `settingsClient.${method}`,
    source,
  });
  return [
    viaClient(
      s('changeNotesPath', 'src/renderer/src/hooks/useNotesStorage.ts:49'),
      settingsClient.changeNotesPath
    ),
    viaClient(
      s('approveAssistant', `${GRANTS_HOOK}:66`),
      settingsClient.approveAssistant,
      { host_id: 'other-assistant' }
    ),
    viaClient(
      s('revokeAssistant', `${GRANTS_HOOK}:93`),
      settingsClient.revokeAssistant,
      { host_id: 'codex-cli', retry_removal: true }
    ),
    viaClient(
      s('connectAssistant', `${ASSISTANT}/useAssistantConnect.ts:98`),
      settingsClient.connectAssistant,
      { host_id: 'claude-desktop' }
    ),
    viaClient(
      s('registerAssistant', `${ASSISTANT}/useAssistantConnect.ts:89`),
      settingsClient.registerAssistant,
      { host_id: 'claude-desktop' }
    ),
    viaClient(
      s(
        'delete',
        'src/renderer/src/components/ContactDetail/tabs/useLinkedInTabController.ts:90'
      ),
      settingsClient.delete,
      { key: 'linkedin_session_connected_at' }
    ),
    viaClient(
      s('get', `${ASSISTANT}/useAssistantConnect.ts:74`),
      settingsClient.get,
      { key: 'mcp_enabled' }
    ),
    viaClient(
      s('getAll', 'src/renderer/src/hooks/app/useSettings.ts:164'),
      settingsClient.getAll
    ),
    viaClient(
      s('getDatabaseInfo', `${ASSISTANT}/useCopyableSetupInfo.ts:27`),
      settingsClient.getDatabaseInfo
    ),
    viaClient(
      s('getEncryptionStatus', 'src/renderer/src/hooks/useEncryption.ts:44'),
      settingsClient.getEncryptionStatus
    ),
    viaClient(
      s('getAssistantRepairs', `${PANELS}/agentHostRepairs.tsx:55`),
      settingsClient.getAssistantRepairs
    ),
    viaClient(
      s(
        'getHiddenSources',
        'src/renderer/src/hooks/app/useHiddenSources.ts:53'
      ),
      settingsClient.getHiddenSources
    ),
    viaClient(
      s('getNotesPath', 'src/renderer/src/hooks/useNotesStorage.ts:29'),
      settingsClient.getNotesPath
    ),
    viaClient(
      s('listAssistants', `${ASSISTANT}/useAssistantPickerData.ts:44`),
      settingsClient.listAssistants
    ),
    viaClient(
      s('showDatabaseFolder', 'src/renderer/src/hooks/useDataStorage.ts:64'),
      settingsClient.showDatabaseFolder
    ),
    viaClient(
      s('showNotesFolder', 'src/renderer/src/hooks/useNotesStorage.ts:68'),
      settingsClient.showNotesFolder
    ),
    viaClient(
      s(
        'update',
        'src/renderer/src/components/ContactDetail/tabs/useLinkedInTabController.ts:76'
      ),
      settingsClient.update,
      { key: 'linkedin_session_connected_at', value: isoDate() }
    ),
    viaClient(
      {
        channel: 'kg:settings:get',
        label: 'direct',
        site: 'settingsDirectClient.get',
        source:
          'src/renderer/src/components/AIAssistant/AIAssistantPanel.tsx:61',
      },
      settingsDirectClient.get,
      'aiAssistantPanelWidth'
    ),
    viaClient(
      {
        channel: 'kg:settings:set',
        site: 'settingsDirectClient.set',
        source:
          'src/renderer/src/components/AIAssistant/AIAssistantPanel.tsx:83',
      },
      settingsDirectClient.set,
      'aiAssistantPanelWidth',
      '420'
    ),
    viaKg(
      {
        channel: 'kg:system:isReady',
        site: 'kg.isServicesReady',
        source: 'src/renderer/src/components/ServiceStatusDebug.tsx:39',
      },
      'isServicesReady'
    ),
    viaKg(
      {
        channel: 'kg:system:operation',
        label: 'openExternal',
        site: 'kg.system',
        source: 'src/renderer/src/components/UpdateNotification.tsx:55',
        reproduces: 'action: Invalid input: expected "log"',
        knownMismatch:
          "kg:system:operation only implements action 'log', so the openExternal fallback is always VALIDATION_ERROR; switching to systemClient.openExternal is not enough either — www.personalflow.ai is not on ALLOWED_EXTERNAL_HOSTNAMES (personalflow.app is), an allowlist decision. Low impact: the fallback only runs if version:openReleases throws",
      },
      'system',
      'openExternal',
      'https://www.personalflow.ai/download/mac'
    ),
    viaClient(
      s(
        'getAgentSkill',
        'src/renderer/src/components/settings/panels/AgentSkillView.tsx:46'
      ),
      settingsClient.getAgentSkill
    ),
  ];
}
