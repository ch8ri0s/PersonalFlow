// SPDX-License-Identifier: EUPL-1.2
/**
 * The proxy's MCP side (Story 70.5): one low-level `Server` per connection
 * (and per era: `serveStdio` builds one for a `server/discover` probe too),
 * all sharing one relay and one ledger client, so a host process holds at
 * most one ledger session.
 *
 * Kept apart from `main.ts` so it is importable (and testable) without
 * starting the process.
 */
import {
  ProtocolError,
  ProtocolErrorCode,
  Server,
} from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { MCP_SERVER_INFO } from '../serverInfo';
import { parseSkillCommand, runSkillCommand } from '../skill/skillCli';
import { LedgerClient } from './ledgerClient';
import { parseProxyArgs, type ProxyArgs } from './proxyArgs';
import { startPersonalflow } from './startPersonalflow';
import { createToolRelay, type ToolRelay } from './toolRelay';
import {
  checkPromptArguments,
  findPromptDefinition,
  PROMPT_DEFINITIONS,
  promptMessages,
  type PromptResult,
} from '../prompts/definitions';

/** Writes one diagnostic line to stderr (never stdout: it carries JSON-RPC). */
export function logLine(line: string): void {
  process.stderr.write(`${line}\n`);
}

/** The `prompts/list` entries: every prompt, served from the proxy itself. */
export function proxyPromptList() {
  return PROMPT_DEFINITIONS.map((prompt) => ({
    name: prompt.name,
    title: prompt.title,
    description: prompt.description,
    arguments: prompt.arguments.map(({ name, description, required }) => ({
      name,
      description,
      required,
    })),
  }));
}

/**
 * The `prompts/get` result. A prompt renders text and reads no data, so it
 * is answered here, without the ledger, whether or not PersonalFLOW runs.
 * An unknown name or a bad argument is an Invalid Params error.
 */
export function proxyGetPrompt(name: string, rawArgs: unknown): PromptResult {
  const prompt = findPromptDefinition(name);
  if (!prompt) {
    throw new ProtocolError(
      ProtocolErrorCode.InvalidParams,
      `Unknown prompt: ${name}`
    );
  }
  const checked = checkPromptArguments(prompt, rawArgs);
  if (!checked.ok) {
    throw new ProtocolError(ProtocolErrorCode.InvalidParams, checked.message);
  }
  return promptMessages(prompt, checked.args);
}

/**
 * One MCP server instance over the shared relay. `initialize` carries the
 * profile's `instructions`: guidance as current as the installed app.
 */
export function createProxyServer(relay: ToolRelay): Server {
  const server = new Server(
    { ...MCP_SERVER_INFO },
    {
      capabilities: { tools: {}, prompts: {} },
      instructions: relay.instructions(),
    }
  );
  server.setRequestHandler('prompts/list', () => ({
    prompts: proxyPromptList(),
  }));
  server.setRequestHandler('prompts/get', (request) => {
    const { name, arguments: args } = request.params;
    return proxyGetPrompt(name, args);
  });
  server.setRequestHandler('tools/list', () => ({
    tools: relay.listTools() as never,
  }));
  server.setRequestHandler('tools/call', async (request) => {
    const { name, arguments: args } = request.params;
    return (await relay.callTool(name, args)) as never;
  });
  return server;
}

/** Wires the relay to a ledger client and `start-personalflow`. */
export function createProxyRelay(
  args: ProxyArgs,
  client: Pick<LedgerClient, 'call' | 'isRunning' | 'isDisabled'>,
  log: (line: string) => void = logLine
): ToolRelay {
  return createToolRelay({
    profile: args.profile,
    callLedger: (params) => client.call(params),
    startPersonalflow: () =>
      startPersonalflow({
        isRunning: () => client.isRunning(),
        isDisabled: () => client.isDisabled(),
      }),
    log,
  });
}

export interface RunProxyDeps {
  log?: (line: string) => void;
  /** Starts serving MCP over stdio; defaults to the SDK's `serveStdio`. */
  serve?: (factory: () => Server) => void;
  /** Called on stdin end and on SIGTERM / SIGINT; defaults to `process.exit`. */
  exit?: (code: number) => void;
}

/**
 * Runs the proxy for `argv` (the process's full argv). Returns the exit code
 * for an argument error, or null once it serves (or ran a skill command).
 */
export function runProxy(
  argv: string[],
  deps: RunProxyDeps = {}
): number | null {
  const log = deps.log ?? logLine;
  const skillCommand = parseSkillCommand(argv);
  if (skillCommand) {
    try {
      runSkillCommand(skillCommand);
    } catch {
      log('PersonalFLOW proxy: the agent skill could not be written.');
      return 1;
    }
    return null;
  }

  const parsed = parseProxyArgs(argv.slice(2));
  if (!parsed.ok) {
    log(parsed.message);
    return 1;
  }
  const { args } = parsed;
  const client = new LedgerClient({
    descriptorPath: args.descriptorPath,
    host: args.host,
    profile: args.profile,
    log,
  });
  const relay = createProxyRelay(args, client, log);
  const serve =
    deps.serve ??
    ((factory: () => Server) => {
      serveStdio(factory, {
        onerror: () =>
          log('PersonalFLOW proxy: an MCP message could not be handled.'),
      });
    });
  serve(() => createProxyServer(relay));
  log(
    `PersonalFLOW proxy ${MCP_SERVER_INFO.version} ready (host ${args.host}, profile ${args.profile}).`
  );

  const exit = deps.exit ?? ((code: number) => process.exit(code));
  const shutdown = (): void => {
    client.close();
    exit(0);
  };
  process.stdin.once('end', shutdown);
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  return null;
}
