// SPDX-License-Identifier: EUPL-1.2
/**
 * analyticsContext - The `app_info` category disclosed in the telemetry
 * consent notice (TelemetryService.TELEMETRY_DATA_DESCRIPTION): app version,
 * OS type and Electron version, attached to every event so PostHog insights
 * can be broken down by release and platform.
 *
 * `environment` separates development runs from shipped builds so local
 * testing never pollutes production statistics.
 *
 * Lives in src/electron/ because services import no Electron (AD-28); it is
 * injected into PostHogService at construction (integration-services.ts).
 */
import { app } from 'electron';

const OS_NAMES: Readonly<Record<string, string>> = {
  darwin: 'Mac OS X',
  win32: 'Windows',
  linux: 'Linux',
};

/** Properties sent with every analytics event. Never contains user data. */
export function buildAnalyticsContext(): Record<string, string> {
  // `app` is undefined outside the Electron main process (unit tests, CLI).
  const electronApp = app as typeof app | undefined;
  return {
    $app_version: electronApp?.getVersion?.() ?? 'unknown',
    $os: OS_NAMES[process.platform] ?? process.platform,
    electron_version: process.versions.electron ?? 'unknown',
    environment: electronApp?.isPackaged ? 'production' : 'development',
  };
}
