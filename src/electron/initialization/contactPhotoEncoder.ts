// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact photo downscaler for plugin contact sync (Story 54.3).
 *
 * Decodes provider photo bytes with Electron's `nativeImage`, shrinks the
 * longest side to `CONTACT_PHOTO_MAX_SIDE` px (never upscales) and re-encodes
 * as JPEG, returning a `data:image/jpeg;base64,…` URI small enough to live on
 * a raw source record. Bytes `nativeImage` cannot decode yield null.
 */

import { nativeImage } from 'electron';

/** Longest side of a stored contact photo, in pixels. */
export const CONTACT_PHOTO_MAX_SIDE = 96;

/** JPEG quality (0–100) of a stored contact photo. */
export const CONTACT_PHOTO_JPEG_QUALITY = 80;

/** The slice of `NativeImage` the encoder uses. */
export interface PhotoImage {
  isEmpty(): boolean;
  getSize(): { width: number; height: number };
  resize(options: {
    width?: number;
    height?: number;
    quality?: 'good' | 'better' | 'best';
  }): PhotoImage;
  toJPEG(quality: number): Buffer;
}

export type PhotoImageFactory = (bytes: Buffer) => PhotoImage;

/** `nativeImage.createFromBuffer`, resolved at call time. */
const nativeImageFactory: PhotoImageFactory = (bytes) =>
  nativeImage.createFromBuffer(bytes) as unknown as PhotoImage;

/** Resize options that cap the longer side at CONTACT_PHOTO_MAX_SIDE. */
function longSideResize(
  width: number,
  height: number
): Parameters<PhotoImage['resize']>[0] {
  return width >= height
    ? { width: CONTACT_PHOTO_MAX_SIDE, quality: 'good' }
    : { height: CONTACT_PHOTO_MAX_SIDE, quality: 'good' };
}

/** Downscale `bytes` to a ≤96 px JPEG data URI, or null when undecodable. */
export function toJpegDataUri(
  bytes: Uint8Array,
  createImage: PhotoImageFactory = nativeImageFactory
): string | null {
  if (bytes.length === 0) return null;
  const image = createImage(Buffer.from(bytes));
  if (image.isEmpty()) return null;
  const { width, height } = image.getSize();
  if (width <= 0 || height <= 0) return null;
  const scaled =
    Math.max(width, height) <= CONTACT_PHOTO_MAX_SIDE
      ? image
      : image.resize(longSideResize(width, height));
  const jpeg = scaled.toJPEG(CONTACT_PHOTO_JPEG_QUALITY);
  if (jpeg.length === 0) return null;
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
}
