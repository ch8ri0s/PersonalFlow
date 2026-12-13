// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.9 — once per launch, in main and in the background, check each
 * host-table assistant (`claude-desktop`, `codex-cli`) against its grant:
 *
 * - `enabled`: rewrite PersonalFLOW's own entry when it differs from the
 *   current render (`repairAssistantEntry`), whatever `mcp_enabled` says:
 *   an entry that launches PersonalFLOW lets the assistant relay "agent
 *   access is off", which beats silence. A rewrite raises one notice.
 *   When the entry is ours and present afterwards (`repaired`, `current`),
 *   the skills follow: Codex's copied skill files are refreshed when still
 *   there (`refreshAssistantSkills`, never adding one, no notice), and for
 *   Claude Desktop, whose skill the user uploads, the skill PersonalFLOW
 *   last handed over is compared with the current one; a different one or
 *   none flags `skill_outdated` in the repair store for Settings.
 * - `revoked`: remove the entry with 92.8's `unregisterAssistant`.
 * - `pending`, `none`, or a state that cannot be read: nothing.
 *
 * The grant is read inside the host's write chain (`runForHost`), so a
 * revoke made meanwhile runs wholly before or after, and the entry never
 * comes back on a revoked host. Each host's outcome goes to the repair
 * store for Settings; then `app:agent-host-grants-changed` is broadcast.
 *
 * Runs only in a packaged app, never under E2E (`TESTING=true`). Once, no
 * retry; the writer is loaded with `import()`. Never throws. Logs carry
 * codes only, never paths.
 */
import { app } from 'electron';
import type { AgentHostState } from '../../../shared/agentSurface/agentHostGrant';
import {
  ASSISTANT_HOST_TABLE,
  type HostTableHostId,
} from '../../mcp/assistantHostTable';
import type { RegisterAssistantEnv } from '../../mcp/hostConfig/registerAssistant';
import type { RepairStepResult } from '../../mcp/hostConfig/repairAssistantEntry';
import type { UnregisterAssistantResult } from '../../mcp/hostConfig/unregisterAssistant';
import type { SkillsRefreshResult } from '../../mcp/hostConfig/skillsPlacement';
import {
  readDeliveredSkill,
  type SkillDeliverySettings,
} from '../../mcp/hostConfig/skillDeliveryRecord';
import { runForHost } from '../../mcp/hostConfig/hostWriteQueue';
import {
  clearAssistantRepairOutcome,
  recordRemovalOutcome,
  setAssistantRepairOutcome,
  setSkillOutdated,
} from '../../mcp/hostConfig/assistantRepairStore';
import { getElectronServices } from '../../serviceManager';
import { broadcastAgentHostGrantsChanged } from '../agentDispatcher/agentHostGrantsBroadcast';
import { logger } from '../../../utils/logger';
import { resolveAssistantRegistrationEnv } from '../../mcp/hostConfig/assistantEnv';
import {
  createAssistantRepairNotifier,
  type AssistantRepairNoticeLinks,
  type AssistantRepairNotifier,
} from './assistantRepairNotice';
import type { NoticeNotificationClass } from '../agentNotice/firstCallNotice';

/** The slice of `AgentHostGrantService` the job reads. */
export interface AssistantRepairGrantReader {
  loadState(hostId: HostTableHostId): Promise<{ state: AgentHostState }>;
}

/** The writer steps, loaded on first use. */
export interface AssistantRepairWriter {
  repairAssistantEntry(
    hostId: HostTableHostId,
    env: RegisterAssistantEnv
  ): Promise<RepairStepResult>;
  unregisterAssistant(
    hostId: HostTableHostId,
    env: RegisterAssistantEnv
  ): Promise<UnregisterAssistantResult>;
  refreshAssistantSkills(
    hostId: HostTableHostId,
    env: RegisterAssistantEnv
  ): Promise<SkillsRefreshResult>;
  currentSkillFingerprint(): string;
}

export interface StartAssistantRepairOptions {
  /** Where a notice click goes (`BackgroundMode`); builds `notify`. */
  links?: AssistantRepairNoticeLinks;
  /** The notice class `links` builds with; defaults to Electron's. */
  notification?: NoticeNotificationClass;
  /** Raised once per rewritten entry; defaults to the notice on `links`. */
  notify?: AssistantRepairNotifier;
  /** Defaults to the user's folders from Electron. */
  resolveEnv?: () => RegisterAssistantEnv;
  /** Defaults to `app.isPackaged`. */
  isPackaged?: () => boolean;
  /** Defaults to `process.env.TESTING === 'true'` (E2E). */
  isTesting?: () => boolean;
  /** Defaults to the live service tree's grant service. */
  getGrantService?: () => AssistantRepairGrantReader | null;
  /** Defaults to the live service tree's settings (delivered skills). */
  getSkillSettings?: () => SkillDeliverySettings | null;
  /** Defaults to broadcasting `app:agent-host-grants-changed`. */
  broadcast?: () => void;
  /** Defaults to every host-table row. */
  hostIds?: readonly HostTableHostId[];
  /** Defaults to `import()` of the writer modules. */
  loadWriter?: () => Promise<AssistantRepairWriter>;
}

/** What the job did for one host (codes only). */
export type AssistantRepairHostOutcome =
  | 'unreadable'
  | 'nothing'
  | RepairStepResult['status']
  | 'removal_done'
  | 'removal_failed'
  | 'error';

export type AssistantRepairRun =
  | { status: 'not_run'; reason: 'unpackaged' | 'testing' | 'error' }
  | {
      status: 'ran';
      hosts: Partial<Record<HostTableHostId, AssistantRepairHostOutcome>>;
    };

async function defaultLoadWriter(): Promise<AssistantRepairWriter> {
  const [
    { repairAssistantEntry },
    { unregisterAssistant },
    { refreshAssistantSkills, currentSkillFingerprint },
  ] = await Promise.all([
    import('../../mcp/hostConfig/repairAssistantEntry'),
    import('../../mcp/hostConfig/unregisterAssistant'),
    import('../../mcp/hostConfig/assistantSkills'),
  ]);
  return {
    repairAssistantEntry,
    unregisterAssistant,
    refreshAssistantSkills,
    currentSkillFingerprint,
  };
}

function defaultGrantService(): AssistantRepairGrantReader | null {
  return getElectronServices()?.privacy?.agentHostGrantService ?? null;
}

function defaultSkillSettings(): SkillDeliverySettings | null {
  return getElectronServices()?.userSettings?.settingsService ?? null;
}

/** Hosts whose skill the user uploads (AD-30): checked, never written. */
const UPLOADED_SKILL_HOSTS: ReadonlySet<HostTableHostId> = new Set([
  'claude-desktop',
]);

async function readState(
  getGrantService: () => AssistantRepairGrantReader | null,
  hostId: HostTableHostId
): Promise<AgentHostState | null> {
  try {
    const grants = getGrantService();
    if (!grants) {
      logger.warn('Assistant launch repair: grant service unavailable', {
        host_id: hostId,
      });
      return null;
    }
    return (await grants.loadState(hostId)).state;
  } catch (error) {
    logger.warn('Assistant launch repair: grant unreadable', {
      host_id: hostId,
      error: error instanceof Error ? error.name : typeof error,
    });
    return null;
  }
}

/** The options with every seam the per-host steps use filled in. */
interface JobSeams {
  resolveEnv: () => RegisterAssistantEnv;
  notify: AssistantRepairNotifier;
  getGrantService: () => AssistantRepairGrantReader | null;
  getSkillSettings: () => SkillDeliverySettings | null;
}

/**
 * Claude Desktop: flag the uploaded skill when the one PersonalFLOW last
 * handed over is not the current one (or none was recorded). An unreadable
 * record leaves the flag alone.
 */
async function checkUploadedSkill(
  hostId: HostTableHostId,
  writer: AssistantRepairWriter,
  options: JobSeams
): Promise<void> {
  const settings = options.getSkillSettings();
  const delivered = settings
    ? await readDeliveredSkill(settings, hostId)
    : null;
  if (!delivered) {
    logger.warn('Assistant launch repair: delivered skill unknown', {
      host_id: hostId,
    });
    return;
  }
  const outdated = delivered.fingerprint !== writer.currentSkillFingerprint();
  setSkillOutdated(hostId, outdated);
  logger.info('Assistant launch repair: uploaded skill checked', {
    host_id: hostId,
    outdated,
  });
}

/** Codex: refresh the copied skill files that are still there. */
async function refreshSkills(
  hostId: HostTableHostId,
  writer: AssistantRepairWriter,
  options: JobSeams
): Promise<void> {
  const refresh = await writer.refreshAssistantSkills(
    hostId,
    options.resolveEnv()
  );
  if (refresh.status === 'failed') {
    logger.warn('Assistant launch repair: skills not refreshed', {
      host_id: hostId,
      code: refresh.code,
    });
    return;
  }
  logger.info('Assistant launch repair: skills checked', {
    host_id: hostId,
    result: refresh.status,
  });
}

/** After the entry: keep the host's skills current. Never throws. */
async function keepSkillsCurrent(
  hostId: HostTableHostId,
  writer: AssistantRepairWriter,
  options: JobSeams
): Promise<void> {
  try {
    if (UPLOADED_SKILL_HOSTS.has(hostId)) {
      await checkUploadedSkill(hostId, writer, options);
    } else {
      await refreshSkills(hostId, writer, options);
    }
  } catch (error) {
    logger.warn('Assistant launch repair: skills not checked', {
      host_id: hostId,
      error: error instanceof Error ? error.name : typeof error,
    });
  }
}

async function repairEnabled(
  hostId: HostTableHostId,
  writer: AssistantRepairWriter,
  options: JobSeams
): Promise<AssistantRepairHostOutcome> {
  const result = await writer.repairAssistantEntry(
    hostId,
    options.resolveEnv()
  );
  if (result.status === 'failed') {
    setAssistantRepairOutcome({
      host_id: hostId,
      status: 'repair_failed',
      code: result.code,
      path: result.path,
    });
    logger.warn('Assistant launch repair: entry not repaired', {
      host_id: hostId,
      code: result.code,
    });
    return 'failed';
  }
  if (result.status === 'repaired') {
    setAssistantRepairOutcome({ host_id: hostId, status: 'repaired' });
    options.notify(hostId);
  } else {
    clearAssistantRepairOutcome(hostId);
  }
  logger.info('Assistant launch repair', {
    host_id: hostId,
    result: result.status,
  });
  if (result.status === 'repaired' || result.status === 'current') {
    await keepSkillsCurrent(hostId, writer, options);
  }
  return result.status;
}

async function removeRevoked(
  hostId: HostTableHostId,
  writer: AssistantRepairWriter,
  options: JobSeams
): Promise<AssistantRepairHostOutcome> {
  const removal = await writer.unregisterAssistant(
    hostId,
    options.resolveEnv()
  );
  recordRemovalOutcome(removal);
  const { server, skills } = removal;
  const failed = server.status === 'failed' || skills.status === 'failed';
  const meta = {
    host_id: hostId,
    server: server.status === 'failed' ? server.code : server.status,
    skills: skills.status === 'failed' ? skills.code : skills.status,
  };
  if (failed) {
    logger.warn('Assistant launch repair: revoked entry not removed', meta);
  } else {
    logger.info('Assistant launch repair: revoked host checked', meta);
  }
  return failed ? 'removal_failed' : 'removal_done';
}

/** One host, inside its write chain: read the grant, then act on it. */
function checkHost(
  hostId: HostTableHostId,
  writer: () => Promise<AssistantRepairWriter>,
  options: JobSeams
): Promise<AssistantRepairHostOutcome> {
  return runForHost(hostId, async () => {
    const state = await readState(options.getGrantService, hostId);
    if (state === null) return 'unreadable';
    if (state === 'enabled') {
      return repairEnabled(hostId, await writer(), options);
    }
    if (state === 'revoked') {
      return removeRevoked(hostId, await writer(), options);
    }
    return 'nothing';
  }).catch((error: unknown) => {
    logger.warn('Assistant launch repair failed', {
      host_id: hostId,
      error: error instanceof Error ? error.name : typeof error,
    });
    return 'error' as const;
  });
}

/** The options' seams, each defaulted to production's. */
function jobSeams(options: StartAssistantRepairOptions): JobSeams {
  const { links } = options;
  return {
    resolveEnv: options.resolveEnv ?? resolveAssistantRegistrationEnv,
    notify:
      options.notify ??
      (links
        ? createAssistantRepairNotifier({
            links,
            notification: options.notification,
          })
        : () => undefined),
    getGrantService: options.getGrantService ?? defaultGrantService,
    getSkillSettings: options.getSkillSettings ?? defaultSkillSettings,
  };
}

/** Run the launch repair once. Fire and forget: never throws. */
export async function startAssistantRepair(
  options: StartAssistantRepairOptions
): Promise<AssistantRepairRun> {
  try {
    if (!(options.isPackaged ?? (() => app.isPackaged))()) {
      logger.info('Assistant launch repair skipped: unpackaged build');
      return { status: 'not_run', reason: 'unpackaged' };
    }
    if ((options.isTesting ?? (() => process.env.TESTING === 'true'))()) {
      logger.info('Assistant launch repair skipped: test run');
      return { status: 'not_run', reason: 'testing' };
    }
    let loaded: Promise<AssistantRepairWriter> | null = null;
    const writer = (): Promise<AssistantRepairWriter> => {
      loaded ??= (options.loadWriter ?? defaultLoadWriter)();
      return loaded;
    };
    const seams = jobSeams(options);
    const hostIds =
      options.hostIds ?? ASSISTANT_HOST_TABLE.map((row) => row.hostId);
    const outcomes = await Promise.all(
      hostIds.map(
        async (hostId) =>
          [hostId, await checkHost(hostId, writer, seams)] as const
      )
    );
    try {
      (options.broadcast ?? broadcastAgentHostGrantsChanged)();
    } catch (error) {
      logger.warn('Assistant launch repair: broadcast failed', {
        error: error instanceof Error ? error.name : typeof error,
      });
    }
    return { status: 'ran', hosts: Object.fromEntries(outcomes) };
  } catch (error) {
    logger.warn('Assistant launch repair failed', {
      error: error instanceof Error ? error.name : typeof error,
    });
    return { status: 'not_run', reason: 'error' };
  }
}
