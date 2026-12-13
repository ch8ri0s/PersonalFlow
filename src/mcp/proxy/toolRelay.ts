// SPDX-License-Identifier: EUPL-1.2
/**
 * What the proxy answers to `tools/list` and `tools/call` (Story 70.5).
 *
 * - `tools/list` is the build-time snapshot of the ledger `catalog` for the
 *   declared profile, plus the proxy-side `start-personalflow`. It is served
 *   whether or not the app runs. The snapshot's `instructions` for the
 *   profile go out with `initialize`.
 * - `tools/call` is relayed as one ledger `call`, whatever the name: an
 *   unknown name is forwarded so the ledger refuses and audits it. The proxy
 *   adds no rights; the ledger re-validates and gates every call.
 * - A ledger result goes back unchanged (its `_meta.via` included). Every
 *   error the proxy creates itself is a typed `agentErrorResult` carrying the
 *   same `_meta: { via: "PersonalFLOW" }` marker.
 * - One stderr line per call: a fixed English sentence with the tool name
 *   (only a name the proxy knows; anything else reads "unknown tool") and the
 *   outcome. Never the arguments, the result, the key or the descriptor.
 */
import {
  agentErrorResult,
  readAgentErrorCode,
  type AgentErrorCode,
} from '../../shared/agentSurface/agentSurfaceTypes';
import { withAgentMarker } from '../catalog/responseFilter/envelope';
import type { AgentProfile } from '../catalog/types';
import catalogSnapshot from './catalogSnapshot.json';
import type { LedgerCallOutcome, LedgerRefusalCode } from './ledgerClient';
import {
  MCP_DISABLED_MESSAGE,
  START_PERSONALFLOW_TOOL,
  START_PERSONALFLOW_TOOL_NAME,
} from './startPersonalflow';

/** One `tools/list` entry, as the ledger `catalog` describes it. */
export interface ProxyToolDefinition {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
}

type CatalogSnapshot = Record<
  AgentProfile,
  { tools: ProxyToolDefinition[]; instructions: string }
>;

const SNAPSHOT = catalogSnapshot as unknown as CatalogSnapshot;

/** The proxy's `tools/list` for `profile`. */
export function proxyToolList(profile: AgentProfile): ProxyToolDefinition[] {
  const entry = profile === 'slim' ? SNAPSHOT.slim : SNAPSHOT.full;
  return [...entry.tools, START_PERSONALFLOW_TOOL];
}

/** The proxy's MCP `instructions` for `profile` (from the snapshot). */
export function proxyInstructions(profile: AgentProfile): string {
  return (profile === 'slim' ? SNAPSHOT.slim : SNAPSHOT.full).instructions;
}

/** Messages of the refusals the proxy creates itself. */
export const PROXY_REFUSAL_MESSAGES: Record<LedgerRefusalCode, string> = {
  LEDGER_NOT_RUNNING:
    'PersonalFLOW is not running, so its tools cannot answer. Open PersonalFLOW (or call start-personalflow), then try again.',
  MCP_DISABLED: MCP_DISABLED_MESSAGE,
  PROTOCOL_MISMATCH:
    "PersonalFLOW was updated and its agent connection changed. Restart your assistant so it picks up PersonalFLOW's updated connection.",
  TIMEOUT:
    'PersonalFLOW did not answer within 30 seconds. The call was not retried; check PersonalFLOW before trying again.',
};

/** A typed proxy error with the "via PersonalFLOW" marker. */
export function proxyError(
  code: AgentErrorCode,
  message: string
): Record<string, unknown> {
  return { ...withAgentMarker(agentErrorResult(code, message)) };
}

export interface ToolRelayDeps {
  profile: AgentProfile;
  /** Relays one ledger `call`. */
  callLedger: (params: {
    name: string;
    arguments?: unknown;
  }) => Promise<LedgerCallOutcome>;
  /** Runs `start-personalflow`. */
  startPersonalflow: () => Promise<object>;
  log: (line: string) => void;
}

export interface ToolRelay {
  /** The MCP `instructions` for the declared profile. */
  instructions(): string;
  listTools(): ProxyToolDefinition[];
  callTool(name: string, args: unknown): Promise<Record<string, unknown>>;
}

function outcomeOf(result: Record<string, unknown>): string {
  const code = readAgentErrorCode(result);
  if (code) return code;
  return result.isError === true ? 'error' : 'ok';
}

export function createToolRelay(deps: ToolRelayDeps): ToolRelay {
  const known = new Set(proxyToolList(deps.profile).map((tool) => tool.name));
  const label = (name: string): string =>
    known.has(name) ? name : 'unknown tool';

  return {
    instructions: () => proxyInstructions(deps.profile),
    listTools: () => proxyToolList(deps.profile),

    async callTool(name, args) {
      let result: Record<string, unknown>;
      if (name === START_PERSONALFLOW_TOOL_NAME) {
        result = { ...withAgentMarker(await deps.startPersonalflow()) };
      } else {
        const outcome = await deps.callLedger(
          args === undefined ? { name } : { name, arguments: args }
        );
        result =
          outcome.kind === 'result'
            ? outcome.result
            : proxyError(outcome.code, PROXY_REFUSAL_MESSAGES[outcome.code]);
      }
      deps.log(
        `PersonalFLOW proxy: tool ${label(name)} answered ${outcomeOf(result)}.`
      );
      return result;
    },
  };
}
