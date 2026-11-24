// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared newline frame reader (Story 70.1): the 1 MiB cap applies to one
 * frame, not to a chunk that carries several complete frames, and it is
 * counted in UTF-8 bytes.
 */
import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import type { Socket } from 'node:net';
import {
  MAX_FRAME_BYTES,
  attachFrameReader,
  writeFrame,
} from '../../../../../src/electron/main/ipcSocket/frameReader';

function fakeSocket(): Socket & EventEmitter {
  const socket = new EventEmitter() as Socket & EventEmitter;
  (socket as unknown as { setEncoding: () => void }).setEncoding = vi.fn();
  return socket;
}

function read(maxFrameBytes?: number) {
  const socket = fakeSocket();
  const frames: string[] = [];
  const onOverflow = vi.fn();
  attachFrameReader(socket, {
    onFrame: (frame) => frames.push(frame),
    onOverflow,
    maxFrameBytes,
    flushOnEnd: true,
  });
  return { socket, frames, onOverflow };
}

describe('attachFrameReader', () => {
  it('serves a burst of small frames totalling more than 1 MiB in one chunk', () => {
    const { socket, frames, onOverflow } = read();
    const frame = JSON.stringify({ pad: 'a'.repeat(1000) });
    const count = Math.ceil((MAX_FRAME_BYTES * 1.5) / frame.length);
    socket.emit('data', `${frame}\n`.repeat(count));

    expect(onOverflow).not.toHaveBeenCalled();
    expect(frames).toHaveLength(count);
  });

  it('overflows on a single unterminated frame over 1 MiB', () => {
    const { socket, frames, onOverflow } = read();
    socket.emit('data', 'x'.repeat(MAX_FRAME_BYTES / 2));
    expect(onOverflow).not.toHaveBeenCalled();
    socket.emit('data', 'x'.repeat(MAX_FRAME_BYTES / 2 + 1));

    expect(onOverflow).toHaveBeenCalledTimes(1);
    socket.emit('data', '\n{"after":true}\n');
    socket.emit('end');
    expect(frames).toEqual([]);
  });

  it('overflows on a single terminated frame over 1 MiB, after serving the frames before it', () => {
    const { socket, frames, onOverflow } = read();
    socket.emit(
      'data',
      `{"a":1}\n${'x'.repeat(MAX_FRAME_BYTES + 1)}\n{"b":2}\n`
    );

    expect(frames).toEqual(['{"a":1}']);
    expect(onOverflow).toHaveBeenCalledTimes(1);
  });

  it('counts multibyte UTF-8: at the cap passes, one byte over overflows', () => {
    // 'é' is 2 bytes in UTF-8 but 1 UTF-16 unit.
    const atCap = 'é'.repeat(8);
    const fits = read(16);
    fits.socket.emit('data', `${atCap}\n`);
    expect(fits.frames).toEqual([atCap]);
    expect(fits.onOverflow).not.toHaveBeenCalled();

    const over = read(16);
    over.socket.emit('data', `${atCap}a\n`);
    expect(over.frames).toEqual([]);
    expect(over.onOverflow).toHaveBeenCalledTimes(1);

    const tail = read(16);
    tail.socket.emit('data', `${atCap}é`);
    expect(tail.onOverflow).toHaveBeenCalledTimes(1);
  });

  it('flushes a final unterminated frame on end', () => {
    const { socket, frames } = read();
    socket.emit('data', '{"last":1}');
    socket.emit('end');
    expect(frames).toEqual(['{"last":1}']);
  });
});

describe('writeFrame', () => {
  function writable(state: { destroyed: boolean; writableEnded: boolean }) {
    const write = vi.fn();
    return { socket: { ...state, write } as unknown as Socket, write };
  }

  it('writes one newline-terminated JSON frame on an open socket', () => {
    const { socket, write } = writable({
      destroyed: false,
      writableEnded: false,
    });
    writeFrame(socket, { a: 1 });
    expect(write).toHaveBeenCalledWith('{"a":1}\n');
  });

  it('drops the frame on an ended socket (Story 70.4) or a destroyed one', () => {
    for (const state of [
      { destroyed: false, writableEnded: true },
      { destroyed: true, writableEnded: false },
    ]) {
      const { socket, write } = writable(state);
      writeFrame(socket, { a: 1 });
      expect(write).not.toHaveBeenCalled();
    }
  });
});
