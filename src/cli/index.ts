#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2
/**
 * pflow — PersonalFLOW CLI
 *
 * JSON-in/JSON-out CLI for automating PersonalFLOW workflows.
 *
 * Usage:
 *   pflow <command> [options]
 *   pflow status
 *   pflow search --query "product manager"
 *   pflow create-contact --data '{"first_name":"Jane","last_name":"Doe"}'
 *   pflow add-note --entity-id <id> --content "Met at conference"
 *   pflow network --entity-id <id> --depth 2
 *
 * Global flags:
 *   --help         Show help
 *   --verbose      Debug logging to stderr
 *   --data '{}'    JSON input (alternative to stdin)
 *   --standalone   Force standalone mode
 *   --force        Skip safety checks (e.g. duplicate detection)
 */

/* eslint-disable no-console */

import { detectMode } from './lib/mode-detect';
import { getServices, shutdown } from './lib/bootstrap';
import { resolveDbPath } from '../mcp/headlessInit';
import { readStdin, parseInput } from './lib/input';
import {
  writeAndExit,
  errorEnvelope,
  ErrorCode,
  exitCodeForError,
} from './lib/output';
import type { Mode, SuccessResponse, ErrorResponse } from './lib/output';
import type { ServiceContainer } from '../mcp/types';

import { runStatus } from './commands/status';
import {
  runSearch,
  searchInputSchema,
  type SearchInput,
} from './commands/search';
import {
  runCreateContact,
  createContactInputSchema,
  type CreateContactInput,
} from './commands/create-contact';
import {
  runAddNote,
  addNoteInputSchema,
  type AddNoteInput,
} from './commands/add-note';
import {
  runNetwork,
  networkInputSchema,
  type NetworkInput,
} from './commands/network';

function getFlag(flag: string): boolean {
  return process.argv.includes(`--${flag}`);
}

function getFlagValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(`--${flag}`);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

function showHelp(): never {
  const help = `pflow — PersonalFLOW CLI

Usage: pflow <command> [options]

Commands:
  status           Show connection mode, DB stats, version
  search           Full-text search across the knowledge graph
  create-contact   Create a contact through the full workflow
  add-note         Attach a note to an entity
  network          Query entity connections and paths

Global flags:
  --help           Show this help
  --verbose        Debug logging to stderr
  --data '{...}'   JSON input (alternative to stdin)
  --standalone     Force standalone mode (skip app health check)
  --force          Skip safety checks (e.g. duplicate detection)

Examples:
  pflow status
  pflow search --query "product manager"
  echo '{"first_name":"Jane"}' | pflow create-contact
  pflow add-note --entity-id <id> --content "Met at conference"
  pflow network --entity-id <id> --depth 2
`;
  console.error(help);
  process.exit(0);
}

function fail(code: ErrorCode, message: string): never {
  writeAndExit(errorEnvelope(code, message), exitCodeForError(code));
}

interface DispatchContext {
  services: ServiceContainer;
  mode: Mode;
  dbPath: string;
  force: boolean;
  dataFlag: string | undefined;
  stdinData: string | undefined;
  flagArgs: string[];
}

function dispatchCommand(
  command: string,
  ctx: DispatchContext
): Promise<SuccessResponse | ErrorResponse> {
  const { services, mode, dbPath, force, dataFlag, stdinData, flagArgs } = ctx;

  switch (command) {
    case 'status':
      return runStatus(services, mode, dbPath);

    case 'search': {
      const input = parseInput<SearchInput>({
        dataFlag,
        stdinData,
        flagArgs,
        schema: searchInputSchema,
      });
      if (!input.success) fail(ErrorCode.VALIDATION_ERROR, input.error);
      return runSearch(services, mode, input.data);
    }

    case 'create-contact': {
      const input = parseInput<CreateContactInput>({
        dataFlag,
        stdinData,
        flagArgs,
        schema: createContactInputSchema,
      });
      if (!input.success) fail(ErrorCode.VALIDATION_ERROR, input.error);
      return runCreateContact(services, mode, input.data, force);
    }

    case 'add-note': {
      const input = parseInput<AddNoteInput>({
        dataFlag,
        stdinData,
        flagArgs,
        schema: addNoteInputSchema,
      });
      if (!input.success) fail(ErrorCode.VALIDATION_ERROR, input.error);
      return runAddNote(services, mode, input.data);
    }

    case 'network': {
      const input = parseInput<NetworkInput>({
        dataFlag,
        stdinData,
        flagArgs,
        schema: networkInputSchema,
      });
      if (!input.success) fail(ErrorCode.VALIDATION_ERROR, input.error);
      return runNetwork(services, mode, input.data);
    }

    default:
      fail(
        ErrorCode.VALIDATION_ERROR,
        `Unknown command: ${command}. Run "pflow --help" for usage.`
      );
  }
}

async function main(): Promise<void> {
  const command = process.argv[2];
  const verbose = getFlag('verbose');
  const forceStandalone = getFlag('standalone');
  const force = getFlag('force');
  const dataFlag = getFlagValue('data');

  if (!command || command === '--help' || getFlag('help')) {
    showHelp();
  }

  const mode: Mode = await detectMode({ forceStandalone });
  if (verbose) console.error(`[pflow] mode: ${mode}`);

  let services: ServiceContainer;
  const dbPath = resolveDbPath();

  try {
    services = await getServices();
  } catch (error: any) {
    fail(ErrorCode.DB_UNAVAILABLE, `Failed to initialize: ${error.message}`);
  }

  if (verbose) console.error(`[pflow] services initialized, db: ${dbPath}`);

  try {
    const stdinData = readStdin();
    const flagArgs = process.argv.slice(3);
    const result = await dispatchCommand(command, {
      services,
      mode,
      dbPath,
      force,
      dataFlag,
      stdinData,
      flagArgs,
    });
    writeAndExit(
      result,
      result.ok ? 0 : exitCodeForError((result as any).error.code)
    );
  } catch (error: any) {
    if (verbose) console.error('[pflow] error:', error);
    fail(ErrorCode.INTERNAL_ERROR, error.message || 'Unexpected error');
  } finally {
    await shutdown();
  }
}

main().catch((error) => {
  console.error(`[pflow] Fatal: ${error.message}`);
  process.exit(2);
});
