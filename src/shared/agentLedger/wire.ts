// SPDX-License-Identifier: EUPL-1.2
/**
 * Ledger wire and on-disk constants shared by the ledger in Electron main and
 * the stdio proxy (Stories 70.1, 70.5). Pure: no imports, so the proxy bundle
 * can take it without pulling in anything else.
 *
 * The wire is newline-delimited JSON-RPC 2.0, at most
 * {@link LEDGER_MAX_FRAME_BYTES} per frame, versioned by the `hello` protocol
 * number (`proof.ts`). It is neither MCP nor `kg:*` IPC.
 */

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

/** What a ledger-to-proxy `notify` frame can announce. */
export type LedgerNotifyType = 'revoked' | 'disabled' | 'shutdown';

/**
 * How long one proxy call (connection and `hello` included) may take. The
 * ledger caps its access-off drain at the same value (Story 70.6, D3).
 */
export const LEDGER_CALL_TIMEOUT_MS = 30_000;

/** Cap on one wire frame, both directions: 1 MiB. */
export const LEDGER_MAX_FRAME_BYTES = 1024 * 1024;

/** Descriptor format version. */
export const LEDGER_DESCRIPTOR_VERSION = 1;

/** Mode of the descriptor and of the disabled marker. */
export const DESCRIPTOR_FILE_MODE = 0o600;

/** On-disk descriptor shape. `key` is the per-launch key, hex encoded. */
export interface LedgerDescriptor {
  version: typeof LEDGER_DESCRIPTOR_VERSION;
  endpoint: string;
  key: string;
}

/**
 * File name of the "agent access is off" marker (Story 70.5, D2), written
 * beside the descriptor while the app runs with `mcp_enabled` off. It holds
 * no key, endpoint or other secret.
 */
export const LEDGER_DISABLED_MARKER_FILE_NAME = 'agent-ledger-disabled.json';

/** Disabled marker format version. */
export const LEDGER_DISABLED_MARKER_VERSION = 1;

/** On-disk disabled marker shape. */
export interface LedgerDisabledMarker {
  version: typeof LEDGER_DISABLED_MARKER_VERSION;
  pid: number;
}
