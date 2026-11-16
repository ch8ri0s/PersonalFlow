// SPDX-License-Identifier: EUPL-1.2
/**
 * contactPhotoEncoder — Story 54.3: provider photo bytes become a ≤96 px
 * JPEG data URI (longest side, never upscaled); undecodable bytes are null.
 * Driven through an injected `nativeImage`-shaped factory.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  CONTACT_PHOTO_JPEG_QUALITY,
  CONTACT_PHOTO_MAX_SIDE,
  toJpegDataUri,
  type PhotoImage,
} from '../../../../src/electron/initialization/contactPhotoEncoder';

function fakeImage(
  width: number,
  height: number,
  jpeg: Buffer = Buffer.from('jpeg-bytes')
): PhotoImage & { resize: ReturnType<typeof vi.fn> } {
  const image = {
    isEmpty: () => width === 0 && height === 0,
    getSize: () => ({ width, height }),
    resize: vi.fn(() => image),
    toJPEG: vi.fn(() => jpeg),
  };
  return image;
}

describe('toJpegDataUri', () => {
  it('shrinks a landscape photo by width to 96 px and encodes it as a JPEG data URI', () => {
    const image = fakeImage(640, 480);
    const factory = vi.fn(() => image);

    const uri = toJpegDataUri(new Uint8Array([1, 2]), factory);

    expect(CONTACT_PHOTO_MAX_SIDE).toBe(96);
    expect(factory).toHaveBeenCalledWith(Buffer.from([1, 2]));
    expect(image.resize).toHaveBeenCalledWith({ width: 96, quality: 'good' });
    expect(image.toJPEG).toHaveBeenCalledWith(CONTACT_PHOTO_JPEG_QUALITY);
    expect(uri).toBe(
      `data:image/jpeg;base64,${Buffer.from('jpeg-bytes').toString('base64')}`
    );
  });

  it('shrinks a portrait photo by height', () => {
    const image = fakeImage(300, 900);
    toJpegDataUri(new Uint8Array([1]), () => image);
    expect(image.resize).toHaveBeenCalledWith({ height: 96, quality: 'good' });
  });

  it('never upscales a small photo', () => {
    const image = fakeImage(64, 48);
    expect(toJpegDataUri(new Uint8Array([1]), () => image)).toMatch(
      /^data:image\/jpeg;base64,/
    );
    expect(image.resize).not.toHaveBeenCalled();
  });

  it('is null for empty or undecodable bytes, or an empty encoding', () => {
    expect(
      toJpegDataUri(new Uint8Array([]), () => fakeImage(10, 10))
    ).toBeNull();
    expect(
      toJpegDataUri(new Uint8Array([1]), () => fakeImage(0, 0))
    ).toBeNull();
    expect(
      toJpegDataUri(new Uint8Array([1]), () =>
        fakeImage(10, 10, Buffer.alloc(0))
      )
    ).toBeNull();
  });
});
