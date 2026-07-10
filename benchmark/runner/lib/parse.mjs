// SPDX-License-Identifier: EUPL-1.2
/**
 * Robust parser for model responses.
 *
 * Models are instructed to return each changed/created file as:
 *
 *   === FILE: <path> ===
 *   ```ts
 *   <full file content>
 *   ```
 *
 * A response that yields no parseable file block is a task FAILURE (recorded as
 * such — an unparseable answer is a real signal about the model).
 */

const FILE_HEADER = /^={2,}\s*FILE:\s*(.+?)\s*={2,}\s*$/;

/**
 * Extract { filename -> content } from a raw model response.
 *
 * Strategy:
 *  1. Prefer explicit `=== FILE: name ===` headers followed by a fenced block.
 *  2. If no headers exist but there is exactly one fenced code block and the
 *     task expects exactly one file, fall back to that block (lenient).
 *
 * @param {string} raw
 * @param {string[]} [expectedFiles] - editable filenames from meta, used for
 *        the single-block fallback and basename normalization.
 * @returns {{ files: Record<string,string>, ok: boolean, reason?: string }}
 */
export function parseFileBlocks(raw, expectedFiles = []) {
  if (!raw || typeof raw !== 'string') {
    return { files: {}, ok: false, reason: 'empty response' };
  }

  const lines = raw.split('\n');
  const files = {};
  let i = 0;
  let currentName = null;
  let inFence = false;
  let buffer = [];

  const flush = () => {
    if (currentName !== null) {
      files[basename(currentName)] = buffer.join('\n');
    }
    currentName = null;
    buffer = [];
  };

  while (i < lines.length) {
    const line = lines[i];
    const header = line.match(FILE_HEADER);

    if (header && !inFence) {
      flush();
      currentName = header[1].trim();
      // Skip an immediately-following opening fence if present.
      if (i + 1 < lines.length && /^```/.test(lines[i + 1].trim())) {
        i += 2;
        inFence = true;
        continue;
      }
      i += 1;
      continue;
    }

    if (currentName !== null) {
      if (/^```\s*$/.test(line) && inFence) {
        inFence = false;
        flush();
        i += 1;
        continue;
      }
      if (/^```/.test(line.trim()) && !inFence) {
        // opening fence for this file
        inFence = true;
        i += 1;
        continue;
      }
      buffer.push(line);
    }
    i += 1;
  }
  flush();

  if (Object.keys(files).length > 0) {
    return { files, ok: true };
  }

  // Fallback: single fenced block for a single expected file.
  if (expectedFiles.length === 1) {
    const fence = extractSingleFence(raw);
    if (fence !== null) {
      return { files: { [basename(expectedFiles[0])]: fence }, ok: true };
    }
  }

  return { files: {}, ok: false, reason: 'no FILE block found' };
}

function extractSingleFence(raw) {
  const m = raw.match(/```(?:[a-zA-Z]*)\n([\s\S]*?)\n```/);
  return m ? m[1] : null;
}

function basename(p) {
  const parts = p.replace(/\\/g, '/').split('/');
  return parts[parts.length - 1];
}
