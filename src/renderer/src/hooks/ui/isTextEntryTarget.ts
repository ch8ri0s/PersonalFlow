// SPDX-License-Identifier: EUPL-1.2
/**
 * isTextEntryTarget — the one "is the user typing" check for keyboard
 * shortcuts (Story 86.2, AD-107, NFR-A1).
 *
 * True when the event target is an `Element` that is, or sits inside, a text
 * entry: a form field, an editable region, an ARIA textbox / combobox, or a
 * ProseMirror (TipTap) editor. Anything else — a plain element, `window`,
 * `document`, `null` — is not text entry.
 */

const TEXT_ENTRY_SELECTOR = [
  'input',
  'textarea',
  '[contenteditable="true"]',
  '[role="textbox"]',
  '[role="combobox"]',
  'select',
  '.ProseMirror',
].join(', ');

export function isTextEntryTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element && target.closest(TEXT_ENTRY_SELECTOR) !== null
  );
}
