// SPDX-License-Identifier: EUPL-1.2
/**
 * Static-content guard for the extension popup's "Update Existing"
 * capture affordance (Story 50.4).
 *
 * The popup's DOM logic is not exercised via happy-dom here — the
 * suite instead asserts on the raw file contents of popup.html and
 * popup.js, mirroring the approach the LinkedIn extension's other
 * structural guards use.
 *
 * Uses `node:fs/promises` rather than `node:fs` to dodge the global
 * `vi.mock('fs')` in `tests/setup/vitest.setup.base.ts` (Phase 10 mock
 * stubs `existsSync`/`readFileSync` to always return false / a literal
 * string). Same pattern as `extension-service-worker-wiring.test.ts`
 * and `extension-bundle-sync.test.ts`.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const ROOT = resolve(__dirname, '../../..');
const POPUP_HTML = resolve(ROOT, 'extensions/linkedin/popup/popup.html');
const POPUP_JS = resolve(ROOT, 'extensions/linkedin/popup/popup.js');

describe('popup markup (Story 50.4 — update existing capture affordance)', () => {
  let popupHtml = '';
  let popupJs = '';

  beforeAll(async () => {
    popupHtml = await readFile(POPUP_HTML, 'utf8');
    popupJs = await readFile(POPUP_JS, 'utf8');
  });

  describe('popup.html', () => {
    it('has the update-preview list element', () => {
      expect(popupHtml).toContain('id="update-preview"');
    });

    it('no longer has the removed Duplicate State markup', () => {
      expect(popupHtml).not.toContain('btn-merge');
      expect(popupHtml).not.toContain('btn-save-anyway');
      expect(popupHtml).not.toContain('state-duplicate');
    });
  });

  describe('popup.js', () => {
    it('no longer references the removed duplicate-decision UI', () => {
      expect(popupJs).not.toContain('btn-merge');
      expect(popupJs).not.toContain('showDuplicateState');
      expect(popupJs).not.toContain('merge = create_anyway');
    });

    it('uses checkDuplicate for the URL-first existing-contact match', () => {
      expect(popupJs).toContain('checkDuplicate(');
    });

    it('builds an "Update {name}" save-button label', () => {
      expect(popupJs).toContain('Update ${');
    });

    it('routes to create_anyway exactly once (the Save as New Contact path)', () => {
      const occurrences = popupJs.split("'create_anyway'").length - 1;
      expect(occurrences).toBe(1);
    });
  });

  describe('popup.js — robustness guards (Epic 50 patch)', () => {
    it('guards handleSaveContact against a double-submit while loading', () => {
      expect(popupJs).toContain(
        "if (btn.classList.contains('loading')) return;"
      );
    });

    it('null-guards result.data in the create-result handler', () => {
      expect(popupJs).toContain('result.data?.is_new');
      expect(popupJs).toContain('result.data?.duplicates_found');
      expect(popupJs).toContain('result.data?.was_merged');
    });

    it('guards an undefined sendMessage response (shows notLinkedin, no TypeError)', () => {
      expect(popupJs).toContain('if (!result) {');
    });

    it('clears existingContactId after a successful update so update mode is not re-armed', () => {
      // The update success branch must null the match before the finally
      // block runs setUpdateMode(!!existingContactId) on the success screen.
      const fnStart = popupJs.indexOf('async function saveExistingContact');
      const updateSuccessBlock = popupJs.slice(fnStart, fnStart + 700);
      expect(updateSuccessBlock).toContain('existingContactId = null;');
    });
  });
});
