// SPDX-License-Identifier: EUPL-1.2

import http from 'node:http';
import type { Mode } from './output';

/** Default port for the PersonalFLOW app HTTP server. */
export const DEFAULT_APP_PORT = 8080;

interface DetectModeOptions {
  port?: number;
  timeoutMs?: number;
  forceStandalone?: boolean;
}

/** Check if the Electron app is running by hitting its health endpoint. */
export function detectMode(options: DetectModeOptions = {}): Promise<Mode> {
  const {
    port = DEFAULT_APP_PORT,
    timeoutMs = 1500,
    forceStandalone = false,
  } = options;

  if (forceStandalone) return Promise.resolve('standalone');

  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port,
        path: '/api/linkedin/health',
        timeout: timeoutMs,
      },
      (res) => {
        res.resume(); // drain response
        resolve(res.statusCode === 200 ? 'connected' : 'standalone');
      }
    );

    req.on('error', () => resolve('standalone'));
    req.on('timeout', () => {
      req.destroy();
      resolve('standalone');
    });
  });
}
