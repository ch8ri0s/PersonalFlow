// SPDX-License-Identifier: EUPL-1.2
/**
 * Key Press Hook
 * Detects keyboard shortcuts and key presses
 * Supports modifier keys (ctrl, alt, shift, meta)
 *
 * @example
 * const SearchDialog = () => {
 *   const [isOpen, setIsOpen] = useState(false)
 *
 *   // Ctrl+K or Cmd+K to open search
 *   useKeyPress('k', () => setIsOpen(true), { ctrlOrMeta: true })
 *
 *   // Escape to close
 *   useKeyPress('Escape', () => setIsOpen(false))
 *
 *   return isOpen ? <SearchModal onClose={() => setIsOpen(false)} /> : null
 * }
 *
 * @example
 * const Editor = () => {
 *   // Ctrl+S or Cmd+S to save
 *   useKeyPress('s', handleSave, { ctrlOrMeta: true, preventDefault: true })
 *
 *   // Ctrl+Z to undo
 *   useKeyPress('z', handleUndo, { ctrl: true, preventDefault: true })
 *
 *   return <textarea />
 * }
 */

import { useEffect } from 'react';

export interface UseKeyPressOptions {
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;
  ctrlOrMeta?: boolean;
  preventDefault?: boolean;
  enabled?: boolean;
}

export function useKeyPress(
  targetKey: string,
  handler: (event: KeyboardEvent) => void,
  options: UseKeyPressOptions = {}
): void {
  const {
    ctrl = false,
    alt = false,
    shift = false,
    meta = false,
    ctrlOrMeta = false,
    preventDefault = false,
    enabled = true,
  } = options;

  useEffect(() => {
    if (!enabled) return;

    const handleKeyPress = (event: KeyboardEvent) => {
      const keyMatch =
        event.key === targetKey ||
        event.key.toLowerCase() === targetKey.toLowerCase();

      if (!keyMatch) return;

      const ctrlMatch = ctrlOrMeta
        ? event.ctrlKey || event.metaKey
        : event.ctrlKey === ctrl;
      const altMatch = event.altKey === alt;
      const shiftMatch = event.shiftKey === shift;
      const metaMatch = ctrlOrMeta ? true : event.metaKey === meta;

      if (ctrlMatch && altMatch && shiftMatch && metaMatch) {
        if (preventDefault) {
          event.preventDefault();
        }
        handler(event);
      }
    };

    document.addEventListener('keydown', handleKeyPress);

    return () => {
      document.removeEventListener('keydown', handleKeyPress);
    };
  }, [
    targetKey,
    handler,
    ctrl,
    alt,
    shift,
    meta,
    ctrlOrMeta,
    preventDefault,
    enabled,
  ]);
}

export default useKeyPress;
