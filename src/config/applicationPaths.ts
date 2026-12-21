// SPDX-License-Identifier: EUPL-1.2
/**
 * Application filesystem paths.
 *
 * Lives in src/config (a cross-cutting, layer-neutral module) rather than in
 * src/electron so that service-layer code can read paths without importing the
 * Electron main-process layer. Depends only on the `electron` npm package (with
 * a headless fallback), not on any src/electron module.
 */
import { app } from 'electron';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { LEDGER_DISABLED_MARKER_FILE_NAME } from '../shared/agentLedger/wire';

// Define paths type
export interface ApplicationPaths {
  userDataPath: string;
  dbPath: string;
  encryptionKeyPath: string;
  modelsCachePath: string;
  exportsPath: string;
  backupsPath: string;
  logsPath: string;
  notesPath: string;
  /** Private (`0700`) directory of the agent ledger (Story 70.1). */
  agentLedgerDirPath: string;
  /** `0600` descriptor the agent proxy reads (`--descriptor`, Story 70.1). */
  agentLedgerDescriptorPath: string;
  /** "Agent access is off" marker beside the descriptor (Story 70.5, D2). */
  agentLedgerDisabledMarkerPath: string;
}

/** Directory under userData that holds the agent ledger's files. */
export const AGENT_LEDGER_DIR_NAME = 'agent-ledger';
/** File name of the agent ledger descriptor. */
export const AGENT_LEDGER_DESCRIPTOR_FILE_NAME = 'descriptor.json';

/** Agent ledger paths for a given userData directory (pure). */
export function agentLedgerPathsFor(userDataPath: string): {
  directory: string;
  descriptorPath: string;
  disabledMarkerPath: string;
} {
  const directory = join(userDataPath, AGENT_LEDGER_DIR_NAME);
  return {
    directory,
    descriptorPath: join(directory, AGENT_LEDGER_DESCRIPTOR_FILE_NAME),
    disabledMarkerPath: join(directory, LEDGER_DISABLED_MARKER_FILE_NAME),
  };
}

/**
 * Paths configuration for the application
 * Note: userDataPath is initialized lazily to avoid calling app.getPath before app is ready
 */
export const paths: ApplicationPaths = {
  get userDataPath() {
    // Allow E2E tests to override userData path
    if (process.env.ELECTRON_USER_DATA) {
      return process.env.ELECTRON_USER_DATA;
    }
    // Headless mode (MCP server, tests) — app is not available
    try {
      return app.getPath('userData');
    } catch {
      return join(homedir(), '.personalflow', 'data');
    }
  },
  get dbPath() {
    // Use separate database for development vs production
    const isDev = process.env.NODE_ENV === 'development';
    const dbName = isDev ? 'database-dev.db' : 'database.db';
    return join(this.userDataPath, dbName);
  },
  get encryptionKeyPath() {
    return join(this.userDataPath, 'encryption.key');
  },
  get modelsCachePath() {
    return join(this.userDataPath, 'models');
  },
  get exportsPath() {
    return join(this.userDataPath, 'exports');
  },
  get backupsPath() {
    return join(this.userDataPath, 'backups');
  },
  get logsPath() {
    return join(this.userDataPath, 'logs');
  },
  get notesPath() {
    return join(this.userDataPath, 'notes');
  },
  get agentLedgerDirPath() {
    return agentLedgerPathsFor(this.userDataPath).directory;
  },
  get agentLedgerDescriptorPath() {
    return agentLedgerPathsFor(this.userDataPath).descriptorPath;
  },
  get agentLedgerDisabledMarkerPath() {
    return agentLedgerPathsFor(this.userDataPath).disabledMarkerPath;
  },
};
