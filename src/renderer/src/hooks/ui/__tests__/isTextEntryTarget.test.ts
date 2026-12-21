// SPDX-License-Identifier: EUPL-1.2
/**
 * isTextEntryTarget — the one "is the user typing" check (Story 86.2): the
 * target or an ancestor matches `input, textarea, [contenteditable]` (any
 * value but `false`), `[role="textbox"], [role="combobox"], select,
 * .ProseMirror`, or the target is `isContentEditable` (Story 87.8).
 */
import { afterEach, describe, expect, it } from 'vitest';

import { isTextEntryTarget } from '../isTextEntryTarget';

/** Mount markup and return the element marked `data-target`. */
const mount = (html: string): Element => {
  const host = document.createElement('div');
  host.innerHTML = html;
  document.body.appendChild(host);
  const target = host.querySelector('[data-target]');
  if (!target) throw new Error('fixture has no [data-target]');
  return target;
};

describe('isTextEntryTarget', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  describe('matches each text-entry selector', () => {
    it.each([
      ['input', '<input data-target />'],
      ['textarea', '<textarea data-target></textarea>'],
      [
        '[contenteditable="true"]',
        '<div contenteditable="true" data-target></div>',
      ],
      ['[contenteditable=""]', '<div contenteditable="" data-target></div>'],
      [
        '[contenteditable="plaintext-only"]',
        '<div contenteditable="plaintext-only" data-target></div>',
      ],
      ['[role="textbox"]', '<div role="textbox" data-target></div>'],
      ['[role="combobox"]', '<div role="combobox" data-target></div>'],
      ['select', '<select data-target><option>a</option></select>'],
      ['.ProseMirror', '<div class="ProseMirror" data-target></div>'],
    ])('%s', (_selector, html) => {
      expect(isTextEntryTarget(mount(html))).toBe(true);
    });
  });

  describe('matches a descendant of a text entry', () => {
    it.each([
      [
        'a span inside .ProseMirror',
        '<div class="ProseMirror"><p><span data-target>hi</span></p></div>',
      ],
      [
        'a child of a contenteditable region',
        '<div contenteditable="true"><b data-target>bold</b></div>',
      ],
      [
        'a child of a role="textbox"',
        '<div role="textbox"><span data-target>x</span></div>',
      ],
      [
        'an option of a select',
        '<select><option data-target>a</option></select>',
      ],
    ])('%s', (_label, html) => {
      expect(isTextEntryTarget(mount(html))).toBe(true);
    });
  });

  it('matches an element whose isContentEditable is true', () => {
    const target = mount('<span data-target>x</span>');
    Object.defineProperty(target, 'isContentEditable', { value: true });
    expect(isTextEntryTarget(target)).toBe(true);
  });

  describe('rejects everything else', () => {
    it.each([
      ['a plain div', '<div data-target></div>'],
      ['a button', '<button data-target>Go</button>'],
      [
        'a contenteditable="false" region',
        '<div contenteditable="false" data-target></div>',
      ],
      [
        'a button next to (not inside) an input',
        '<div><input /><button data-target>Go</button></div>',
      ],
    ])('%s', (_label, html) => {
      expect(isTextEntryTarget(mount(html))).toBe(false);
    });

    it('null', () => {
      expect(isTextEntryTarget(null)).toBe(false);
    });

    it('non-Element targets (window, document, a text node)', () => {
      expect(isTextEntryTarget(window)).toBe(false);
      expect(isTextEntryTarget(document)).toBe(false);
      expect(isTextEntryTarget(document.createTextNode('typed'))).toBe(false);
    });
  });
});
