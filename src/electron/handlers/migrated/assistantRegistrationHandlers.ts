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
 * The writer is loaded on first use, which keeps it (and the Skill Pack it
 * renders) off main's startup path.
 */
import { app } from 'electron';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { schemas } from '../../validation/schemas';
import type { RegisterAssistantEnv } from '../../mcp/hostConfig/registerAssistant';

/** The user's folders the writer may touch, resolved per call. */
export type AssistantRegistrationEnvProvider = () => RegisterAssistantEnv;

export function resolveAssistantRegistrationEnv(): RegisterAssistantEnv {
  return {
    platform: process.platform,
    homeDir: app.getPath('home'),
    appDataDir: app.getPath('appData'),
    downloadsDir: app.getPath('downloads'),
  };
}

export function registerAssistantRegistrationHandlers(
  factory: IPCHandlerFactory,
  _services?: unknown,
  resolveEnv: AssistantRegistrationEnvProvider = resolveAssistantRegistrationEnv
): void {
  factory.register({
    channel: 'kg:settings:registerAssistant',
    schema: schemas.settings.registerAssistant,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      const { registerAssistant } =
        await import('../../mcp/hostConfig/registerAssistant');
      const data = await registerAssistant(params.host_id, resolveEnv());
      return { success: true, data };
    },
  });
}
