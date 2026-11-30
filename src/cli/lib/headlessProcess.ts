// SPDX-License-Identifier: EUPL-1.2
/**
 * Marks pflow as a headless guest of the database, like the headless MCP
 * server that `scripts/start-mcp-server.cjs` spawns with `PERSONALFLOW_MCP=1`.
 *
 * Without the flag a process boots as the `electron` holder: it may generate
 * or overwrite the encryption key (SecureStorageService,
 * DatabaseEncryptionService) and it takes the AD-2 writer lock
 * unconditionally, even from a running app (writer-lock-helpers). With it,
 * pflow refuses every key write, takes the writer lock only when it is free
 * and opens read-only otherwise.
 *
 * Always forced: a caller's `PERSONALFLOW_MCP=0` must not turn pflow back
 * into a key writer.
 */
export function markHeadlessProcess(env: NodeJS.ProcessEnv): void {
  env.PERSONALFLOW_MCP = '1';
}
