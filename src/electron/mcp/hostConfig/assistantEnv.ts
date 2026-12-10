// SPDX-License-Identifier: EUPL-1.2
/**
 * The user's folders the host-config writer may touch (Story 92.3), resolved
 * per call from Electron. Shared by the IPC handlers and the launch repair
 * (Story 92.9). Imports no writer code, so it stays cheap on main's startup
 * path.
 */
import { app } from 'electron';
import type { RegisterAssistantEnv } from './registerAssistant';

export function resolveAssistantRegistrationEnv(): RegisterAssistantEnv {
  return {
    platform: process.platform,
    homeDir: app.getPath('home'),
    appDataDir: app.getPath('appData'),
    downloadsDir: app.getPath('downloads'),
  };
}
