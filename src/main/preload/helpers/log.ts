// SPDX-License-Identifier: EUPL-1.2
/**
 * Preload-side console logger. Bypasses the main-process log system because
 * preload runs in the renderer's isolated world.
 */
/* eslint-disable no-console */
export const log = {
  error: (msg: string, args?: any) =>
    args
      ? console.error(`[PRELOAD-ERROR] ${msg}`, args)
      : console.error(`[PRELOAD-ERROR] ${msg}`),
  warn: (msg: string, args?: any) =>
    args
      ? console.warn(`[PRELOAD-WARN] ${msg}`, args)
      : console.warn(`[PRELOAD-WARN] ${msg}`),
  info: (msg: string, args?: any) =>
    args
      ? console.info(`[PRELOAD-INFO] ${msg}`, args)
      : console.info(`[PRELOAD-INFO] ${msg}`),
};
/* eslint-enable no-console */
