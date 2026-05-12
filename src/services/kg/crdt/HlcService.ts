// SPDX-License-Identifier: EUPL-1.2
/**
 * Hybrid Logical Clock (HLC) service.
 *
 * Generates monotonic timestamps as `<wall_ms>:<logical>:<source_id>` strings
 * that sort lexicographically. Used by the CRDT observation pipeline to order
 * writes across multiple data sources without trusting physical clocks.
 *
 * Format: 16-digit zero-padded wall_ms + ':' + 4-digit logical counter + ':' + source_id
 * Example: "0001715500800000:0001:manual"
 */

const WALL_MS_WIDTH = 16;
const LOGICAL_WIDTH = 4;
const MAX_LOGICAL = 9999;

export interface HlcTimestamp {
  wall_ms: number;
  logical: number;
  source_id: string;
}

export function parseHlc(hlc: string): HlcTimestamp {
  const parts = hlc.split(':');
  if (parts.length < 3) {
    throw new Error(`Invalid HLC format: ${hlc}`);
  }
  return {
    wall_ms: parseInt(parts[0], 10),
    logical: parseInt(parts[1], 10),
    source_id: parts.slice(2).join(':'),
  };
}

export function formatHlc(ts: HlcTimestamp): string {
  const wall = ts.wall_ms.toString().padStart(WALL_MS_WIDTH, '0');
  const logical = ts.logical.toString().padStart(LOGICAL_WIDTH, '0');
  return `${wall}:${logical}:${ts.source_id}`;
}

export function compareHlc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export class HlcService {
  private last_wall_ms = 0;
  private logical = 0;
  private source_id: string;

  constructor(source_id: string) {
    this.source_id = source_id;
  }

  now(): string {
    const wall = Date.now();

    if (wall > this.last_wall_ms) {
      this.last_wall_ms = wall;
      this.logical = 0;
    } else {
      this.logical += 1;
      if (this.logical > MAX_LOGICAL) {
        this.last_wall_ms += 1;
        this.logical = 0;
      }
    }

    return formatHlc({
      wall_ms: this.last_wall_ms,
      logical: this.logical,
      source_id: this.source_id,
    });
  }

  /**
   * Receive an HLC from another source and update local state to maintain
   * the "happens-after" guarantee. Returns a new HLC that is strictly
   * greater than both the local clock and the received clock.
   */
  receive(remote_hlc: string): string {
    const remote = parseHlc(remote_hlc);
    const wall = Date.now();

    if (wall > this.last_wall_ms && wall > remote.wall_ms) {
      this.last_wall_ms = wall;
      this.logical = 0;
    } else if (remote.wall_ms > this.last_wall_ms) {
      this.last_wall_ms = remote.wall_ms;
      this.logical = remote.logical + 1;
    } else if (this.last_wall_ms > remote.wall_ms) {
      this.logical += 1;
    } else {
      this.logical = Math.max(this.logical, remote.logical) + 1;
    }

    if (this.logical > MAX_LOGICAL) {
      this.last_wall_ms += 1;
      this.logical = 0;
    }

    return formatHlc({
      wall_ms: this.last_wall_ms,
      logical: this.logical,
      source_id: this.source_id,
    });
  }

  get currentSourceId(): string {
    return this.source_id;
  }
}
