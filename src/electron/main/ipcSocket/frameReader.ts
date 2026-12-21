// SPDX-License-Identifier: EUPL-1.2
/**
 * Newline-delimited frame reader shared by Electron main's local sockets.
 *
 * Each `\n`-terminated line is one frame. The buffer of a connection is capped
 * so a peer cannot grow it without bound by never sending a newline.
 */
import type { Socket } from 'node:net';

/** Default cap on one frame: 1 MiB. */
export const MAX_FRAME_BYTES = 1024 * 1024;

export interface FrameReaderOptions {
  /** Called once per non-empty frame, in arrival order. */
  onFrame: (frame: string) => void;
  /**
   * Called when the buffered bytes exceed the cap. The reader stops reading;
   * the caller answers (if it wants to) and destroys the socket.
   */
  onOverflow: () => void;
  /** Cap on the buffered bytes; defaults to {@link MAX_FRAME_BYTES}. */
  maxFrameBytes?: number;
  /**
   * Serve a final unterminated frame when the peer ends the stream, so a
   * client that closes without a trailing newline still gets its answer.
   */
  flushOnEnd?: boolean;
}

/** Wires the frame reader onto `socket` (sets utf8 encoding). */
export function attachFrameReader(
  socket: Socket,
  options: FrameReaderOptions
): void {
  const maxFrameBytes = options.maxFrameBytes ?? MAX_FRAME_BYTES;
  let buffer = '';
  let overflowed = false;

  socket.setEncoding('utf8');
  const overflow = (): void => {
    overflowed = true;
    buffer = '';
    options.onOverflow();
  };
  const tooLarge = (text: string): boolean =>
    // Cheap test first: a string never has more UTF-16 units than bytes.
    text.length > maxFrameBytes ||
    (text.length * 3 > maxFrameBytes &&
      Buffer.byteLength(text, 'utf8') > maxFrameBytes);

  socket.on('data', (chunk: string) => {
    if (overflowed) return;
    buffer += chunk;

    // Split out complete frames first: the cap applies to one frame, not to a
    // chunk carrying several small ones.
    let newline = buffer.indexOf('\n');
    while (newline !== -1) {
      const raw = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      if (tooLarge(raw)) {
        overflow();
        return;
      }
      const frame = raw.trim();
      if (frame) options.onFrame(frame);
      newline = buffer.indexOf('\n');
    }

    // What is left is one unterminated frame in progress.
    if (tooLarge(buffer)) overflow();
  });

  if (options.flushOnEnd) {
    socket.on('end', () => {
      const frame = buffer.trim();
      buffer = '';
      if (frame && !overflowed) options.onFrame(frame);
    });
  }
}

/** Writes one newline-terminated JSON frame unless the socket is gone. */
export function writeFrame(socket: Socket, payload: unknown): void {
  // An ended socket (a call that completes after its connection closed)
  // would raise "write after end"; the reply has no reader, so it is dropped.
  if (socket.destroyed || socket.writableEnded) return;
  socket.write(`${JSON.stringify(payload)}\n`);
}
