// SPDX-License-Identifier: EUPL-1.2
/**
 * Open at login IPC handlers (Settings → General).
 *
 * - `kg:settings:getOpenAtLogin` reads the login item from the OS.
 * - `kg:settings:setOpenAtLogin` adds or removes it, then answers with what
 *   the OS now holds (it can differ from the request when the OS refused).
 *   It is refused with `NOT_SUPPORTED` on Linux and in an unpackaged build,
 *   where the row is not shown.
 *
 * The OS is the only store (no settings key); the logic lives in
 * `appLifecycle/openAtLogin.ts`. No service, no contact data.
 */
import { app } from 'electron';
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import { schemas } from '../../validation/schemas';
import {
  isOpenAtLoginSupported,
  readOpenAtLogin,
  writeOpenAtLogin,
  type OpenAtLoginDeps,
} from '../../main/appLifecycle/openAtLogin';

function electronDeps(): OpenAtLoginDeps {
  return { app, platform: process.platform, execPath: process.execPath };
}

export function registerOpenAtLoginHandlers(
  factory: IPCHandlerFactory,
  deps: () => OpenAtLoginDeps = electronDeps
): void {
  factory.register({
    channel: 'kg:settings:getOpenAtLogin',
    schema: schemas.settings.getOpenAtLogin,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: () =>
      Promise.resolve({ success: true, data: readOpenAtLogin(deps()) }),
  });

  factory.register({
    channel: 'kg:settings:setOpenAtLogin',
    schema: schemas.settings.setOpenAtLogin,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: (params) => {
      const current = deps();
      if (!isOpenAtLoginSupported(current)) {
        return Promise.resolve({
          success: false,
          error: 'Open at login is not available on this system',
          code: 'NOT_SUPPORTED',
        });
      }
      return Promise.resolve({
        success: true,
        data: writeOpenAtLogin(params.enabled, current),
      });
    },
  });
}
