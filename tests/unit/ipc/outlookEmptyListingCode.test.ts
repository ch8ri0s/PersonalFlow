// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 54.3 — the empty-listing failure `code` crosses IPC as a plain
 * string: the plugin defines it where the error is thrown, the renderer
 * defines its own copy (it must not import plugin code). This pins the two
 * literals together, so renaming one can never silently turn the card's
 * "nothing was changed" notice back into a generic failure.
 */
import { describe, it, expect } from 'vitest';
import { OUTLOOK_EMPTY_LISTING_CODE as PLUGIN_CODE } from '../../../src/plugins/outlook/sync/OutlookSyncConnector';
import { OUTLOOK_EMPTY_LISTING_CODE as RENDERER_CODE } from '../../../src/renderer/src/ipc/operations/outlookOperations';

describe('OUTLOOK_EMPTY_LISTING_CODE', () => {
  it('is the same literal on both sides of the IPC bridge', () => {
    expect(RENDERER_CODE).toBe(PLUGIN_CODE);
    expect(PLUGIN_CODE).toBe('OUTLOOK_EMPTY_LISTING');
  });
});
