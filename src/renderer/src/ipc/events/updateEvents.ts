// SPDX-License-Identifier: EUPL-1.2

/**
 * Update lifecycle event payloads.
 * Channels: update-available, download-progress, update-downloaded, update-error
 */
export interface UpdateEvents {
  'update-available': {
    version: string;
    releaseNotes?: string;
    releaseDate?: string;
  };
  'download-progress': {
    percent: number;
    bytesPerSecond: number;
    transferred?: number;
    total?: number;
  };
  'update-downloaded': {
    version: string;
  };
  'update-error': {
    error: string;
  };
}
