// SPDX-License-Identifier: EUPL-1.2
/**
 * Read a stored timestamp as epoch milliseconds.
 *
 * SQLite `CURRENT_TIMESTAMP` writes UTC with no zone (`YYYY-MM-DD HH:MM:SS`);
 * `new Date()` reads that shape as LOCAL time, which shifts it by the
 * machine's UTC offset (DW-1314). This reads it as UTC; any other string
 * (ISO with a zone, …) and `Date` values go through `Date` unchanged.
 *
 * @module utils/storedTimestamp
 */

/** `YYYY-MM-DD HH:MM:SS` — SQLite `CURRENT_TIMESTAMP`, which is UTC. */
const SQLITE_UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/;

/** Epoch ms, or null when the value is absent or unparseable. */
export function storedTimestampToMs(
  value: string | Date | null | undefined
): number | null {
  if (value === null || value === undefined || value === '') return null;
  const normalized =
    typeof value === 'string' && SQLITE_UTC_TIMESTAMP.test(value)
      ? `${value.replace(' ', 'T')}Z`
      : value;
  const ms = new Date(normalized).getTime();
  return Number.isNaN(ms) ? null : ms;
}
