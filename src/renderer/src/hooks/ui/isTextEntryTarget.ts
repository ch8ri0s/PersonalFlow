// SPDX-License-Identifier: EUPL-1.2
/**
 * isTextEntryTarget — the one "is the user typing" check for keyboard
 * shortcuts (Story 86.2, AD-107, NFR-A1).
 *
 * True when the event target is an `Element` that is, or sits inside, a text
 * entry: a form field, an editable region (any `contenteditable` other than
 * `false`, or `isContentEditable`), an ARIA textbox / combobox, or a
 * ProseMirror (TipTap) editor. Anything else — a plain element, `window`,
 * `document`, `null` — is not text entry.
 */

const TEXT_ENTRY_SELECTOR = [
  'input',
  'textarea',
  // Any editable value: `true`, `""`, `plaintext-only`.
  '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]',
  '[role="combobox"]',
  'select',
  '.ProseMirror',
].join(', ');

export function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  // `isContentEditable` also covers editability inherited from an ancestor.
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  return target.closest(TEXT_ENTRY_SELECTOR) !== null;
}
