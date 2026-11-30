#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2
/**
 * pflow — PersonalFLOW CLI
 *
 * JSON-in/JSON-out CLI for automating PersonalFLOW workflows. Every command
 * is an agent tool call, gated exactly like the headless MCP server (host
 * `legacy-unnamed`): see src/cli/lib/agentCall.ts.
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

// MUST be first: sets PERSONALFLOW_MCP=1 before any module reads it, so pflow
// never writes the encryption key and never takes the writer lock from a
// running app. See src/cli/lib/headlessProcess.ts.
import './lib/headlessProcess.install';

// MUST come before every other import: stdout carries pflow's JSON envelope,
// so console output from any transitive import (service logs, dotenv's
// banner) is rerouted to stderr, as in src/mcp/headlessServer.ts.
// `writeAndExit` uses process.stdout.write, which the guard leaves alone.
import '../mcp/stdioGuard.install';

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
import { connectAgentSession, type AgentSession } from './lib/agentCall';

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
  status           Show version, mode, DB path and agent access (crm-summary)
  search           Search the knowledge graph (search-graph; --limit 1-25)
  create-contact   Create a contact (add-contact; duplicate check unless --force)
  add-note         Attach a note to a contact (add-note)
  network          Show a contact's connections (get-network; --depth 1 or 2)

Commands run as the AI agent host "legacy-unnamed": they need agent access
on (Settings → Integrations → AI Agent Access), see only what an assistant
may see, are audited, and writes are refused while PersonalFLOW is open.

Global flags:
  --help           Show this help
  --verbose        Debug logging to stderr
  --data '{...}'   JSON input (alternative to stdin)
  --standalone     Force standalone mode (skip app health check)
  --force          create-contact: create even when duplicates exist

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
  agent: AgentSession;
  mode: Mode;
  dbPath: string;
  force: boolean;
  dataFlag: string | undefined;
  stdinData: string | undefined;
  flagArgs: string[];
}

async function dispatchCommand(
  command: string,
  ctx: DispatchContext
): Promise<SuccessResponse | ErrorResponse> {
  const { agent, mode, dbPath, force, dataFlag, stdinData, flagArgs } = ctx;

  switch (command) {
    case 'status':
      return runStatus(agent, mode, dbPath);

    case 'search': {
      const input = parseInput<SearchInput>({
        dataFlag,
        stdinData,
        flagArgs,
        schema: searchInputSchema,
      });
      if (!input.success) {
        return errorEnvelope(ErrorCode.VALIDATION_ERROR, input.error);
      }
      return runSearch(agent, mode, input.data);
    }

    case 'create-contact': {
      const input = parseInput<CreateContactInput>({
        dataFlag,
        stdinData,
        flagArgs,
        schema: createContactInputSchema,
      });
      if (!input.success) {
        return errorEnvelope(ErrorCode.VALIDATION_ERROR, input.error);
      }
      return runCreateContact(agent, mode, input.data, force);
    }

    case 'add-note': {
      const input = parseInput<AddNoteInput>({
        dataFlag,
        stdinData,
        flagArgs,
        schema: addNoteInputSchema,
      });
      if (!input.success) {
        return errorEnvelope(ErrorCode.VALIDATION_ERROR, input.error);
      }
      return runAddNote(agent, mode, input.data);
    }

    case 'network': {
      const input = parseInput<NetworkInput>({
        dataFlag,
        stdinData,
        flagArgs,
        schema: networkInputSchema,
      });
      if (!input.success) {
        return errorEnvelope(ErrorCode.VALIDATION_ERROR, input.error);
      }
      return runNetwork(agent, mode, input.data);
    }

    default:
      return errorEnvelope(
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

  const dbPath = resolveDbPath();
  let agent: AgentSession;

  try {
    agent = await connectAgentSession(await getServices());
  } catch (error: unknown) {
    await shutdown();
    fail(
      ErrorCode.DB_UNAVAILABLE,
      `Failed to initialize: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  if (verbose) console.error(`[pflow] services initialized, db: ${dbPath}`);

  // `writeAndExit` exits the process, so close the session and the database
  // first (a `finally` around it would never run).
  let result: SuccessResponse | ErrorResponse;
  try {
    result = await dispatchCommand(command, {
      agent,
      mode,
      dbPath,
      force,
      dataFlag,
      stdinData: readStdin(),
      flagArgs: process.argv.slice(3),
    });
  } catch (error: unknown) {
    if (verbose) console.error('[pflow] error:', error);
    result = errorEnvelope(
      ErrorCode.INTERNAL_ERROR,
      (error instanceof Error && error.message) || 'Unexpected error'
    );
  }
  await agent.close();
  await shutdown();
  writeAndExit(result, result.ok ? 0 : exitCodeForError(result.error.code));
}

main().catch((error) => {
  console.error(`[pflow] Fatal: ${error.message}`);
  process.exit(2);
});
