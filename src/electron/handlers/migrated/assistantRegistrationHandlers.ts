// SPDX-License-Identifier: EUPL-1.2
/**
 * `kg:settings:registerAssistant` (Story 92.3, AD-30): place PersonalFLOW's
 * entry and skills in one named assistant's config, through the single
 * host-config writer in main.
 *
 * Thin: validate, resolve the user's folders, delegate. The result carries a
 * separate code per step (`server`, `skills`) plus `restart_required`, in
 * snake_case; the renderer words them. No consent state is read or written
 * here: granting access is the consent handler's job (Story 92.5).
 *
 * Story 92.9: the write runs in the host's write chain (`runForHost`), so
 * it never interleaves with a revoke or the launch repair; a server step
 * that did not fail clears the host's launch-repair outcome.
 *
 * The writer is loaded on first use, which keeps it (and the Skill Pack it
 * renders) off main's startup path.
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { schemas } from '../../validation/schemas';
import type { RegisterAssistantEnv } from '../../mcp/hostConfig/registerAssistant';
import { runForHost } from '../../mcp/hostConfig/hostWriteQueue';
import { clearAssistantRepairOutcome } from '../../mcp/hostConfig/assistantRepairStore';
import { resolveAssistantRegistrationEnv } from '../../mcp/hostConfig/assistantEnv';

/** The user's folders the writer may touch, resolved per call. */
export type AssistantRegistrationEnvProvider = () => RegisterAssistantEnv;

export { resolveAssistantRegistrationEnv };

export function registerAssistantRegistrationHandlers(
  factory: IPCHandlerFactory,
  _services?: unknown,
  resolveEnv: AssistantRegistrationEnvProvider = resolveAssistantRegistrationEnv
): void {
  factory.register({
    channel: 'kg:settings:registerAssistant',
    schema: schemas.settings.registerAssistant,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    // Story 92.9: one write chain per host (connect, revoke, launch repair).
    handler: (params) =>
      runForHost(params.host_id, async () => {
        const { registerAssistant } =
          await import('../../mcp/hostConfig/registerAssistant');
        const data = await registerAssistant(params.host_id, resolveEnv());
        // A placed (or current) entry makes a launch-repair line stale.
        if (data.server.status !== 'failed') {
          clearAssistantRepairOutcome(params.host_id);
        }
        return { success: true, data };
      }),
  });
}
