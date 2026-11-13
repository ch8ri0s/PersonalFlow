// SPDX-License-Identifier: EUPL-1.2
/**
 * The ledger wire (Story 70.1, AD-21): newline-delimited JSON-RPC 2.0 frames,
 * at most 1 MiB each, versioned by the `hello` protocol number. Internal: it
 * is neither MCP nor `kg:*` IPC. Methods: `hello` (twice, see
 * `helloHandshake.ts`), `status`, `catalog`, `call`; ledger-to-proxy
 * notifications use the method `notify`.
 */
import type { AgentErrorCode } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { LedgerNotifyType } from './agentSessionRegistry';

export const LEDGER_METHODS = {
  HELLO: 'hello',
  STATUS: 'status',
  CATALOG: 'catalog',
  CALL: 'call',
  NOTIFY: 'notify',
} as const;

/** Numeric JSON-RPC codes on the ledger wire. */
export const LEDGER_RPC_ERRORS = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INTERNAL_ERROR: -32603,
  /** `hello` refused; `data.code` carries a typed agent code when one fits. */
  HELLO_REFUSED: -32001,
} as const;

export type LedgerRequestId = string | number | null;

export interface LedgerRequest {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
}

export interface LedgerErrorBody {
  code: number;
  message: string;
  data?: { code?: AgentErrorCode; reason?: string };
}

export function parseLedgerRequest(frame: string): LedgerRequest | null {
  try {
    const parsed: unknown = JSON.parse(frame);
    return typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as LedgerRequest)
      : null;
  } catch {
    return null;
  }
}

export function normalizeRequestId(id: unknown): LedgerRequestId {
  return typeof id === 'string' || typeof id === 'number' ? id : null;
}

export function resultFrame(id: LedgerRequestId, result: unknown): unknown {
  return { jsonrpc: '2.0', id, result };
}

export function errorFrame(
  id: LedgerRequestId,
  error: LedgerErrorBody
): unknown {
  return { jsonrpc: '2.0', id, error };
}

export function notifyFrame(type: LedgerNotifyType): unknown {
  return { jsonrpc: '2.0', method: LEDGER_METHODS.NOTIFY, params: { type } };
}
