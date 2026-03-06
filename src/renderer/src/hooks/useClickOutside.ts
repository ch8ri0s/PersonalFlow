// SPDX-License-Identifier: EUPL-1.2
/**
 * Click Outside Hook
 * Detects clicks outside of a specified element
 * Useful for dropdowns, modals, and popover components
 *
 * @example
 * const Dropdown = () => {
 *   const [isOpen, setIsOpen] = useState(false)
 *   const dropdownRef = useRef<HTMLDivElement>(null)
 *
 *   useClickOutside(dropdownRef, () => {
 *     setIsOpen(false)
 *   })
 *
 *   return (
 *     <div ref={dropdownRef}>
 *       <button onClick={() => setIsOpen(!isOpen)}>Toggle</button>
 *       {isOpen && (
 *         <div className="dropdown-menu">
 *           <div>Option 1</div>
 *           <div>Option 2</div>
 *         </div>
 *       )}
 *     </div>
 *   )
 * }
 */

import { useEffect, RefObject } from 'react';

export function useClickOutside<T extends HTMLElement = HTMLElement>(
  ref: RefObject<T>,
  handler: (event: MouseEvent | TouchEvent) => void,
  enabled: boolean = true
): void {
  useEffect(() => {
    if (!enabled) return;

    const listener = (event: MouseEvent | TouchEvent) => {
      const element = ref.current;
      if (!element || element.contains(event.target as Node)) {
        return;
      }

      handler(event);
    };

    document.addEventListener('mousedown', listener);
    document.addEventListener('touchstart', listener);

    return () => {
      document.removeEventListener('mousedown', listener);
      document.removeEventListener('touchstart', listener);
    };
  }, [ref, handler, enabled]);
}

export default useClickOutside;
