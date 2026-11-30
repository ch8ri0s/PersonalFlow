// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent ledger (Story 70.1, AD-21): Electron main listens for agent proxies
 * on a private Unix domain socket. See `agentLedgerLifecycle.ts` for when it
 * binds, `agentLedgerServer.ts` for the listener and `helloHandshake.ts` for
 * the mutual HMAC `hello`.
 */
export {
  ENDPOINT_REFUSED_NOTICE,
  WINDOWS_NOT_SUPPORTED_NOTICE,
  discardAgentLedgerFilesSync,
  getAgentLedgerStatus,
  isAgentAccessOn,
  notifyMcpEnabledChanged,
  restoreHost,
  revokeHost,
  setAgentLedgerCallHandler,
  startAgentLedger,
  stopAgentLedger,
} from './agentLedgerLifecycle';
export type {
  AgentLedgerState,
  AgentLedgerStatus,
  StartAgentLedgerOptions,
} from './agentLedgerLifecycle';
export type {
  AgentLedgerCallContext,
  AgentLedgerCallHandler,
} from './ledgerCallHandler';
export { notServedYetCallHandler } from './ledgerCallHandler';
export { AgentLedgerServer } from './agentLedgerServer';
