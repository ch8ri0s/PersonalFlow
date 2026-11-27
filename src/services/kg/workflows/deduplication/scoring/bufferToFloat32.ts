// SPDX-License-Identifier: EUPL-1.2
/**
 * The one helper that turns a stored embedding BLOB into the numeric vector
 * the matchers compare.
 *
 * @module deduplication/scoring/bufferToFloat32
 */

/**
 * Reinterprets a SQLite BLOB-as-Buffer as a Float32Array view over the same
 * underlying bytes (zero-copy). Null when there is no buffer or its length
 * is not a whole number of floats.
 */
export function bufferToFloat32(
  buf: Buffer | null | undefined
): Float32Array | null {
  if (!buf || buf.byteLength % 4 !== 0) return null;
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}
