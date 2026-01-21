import { vi } from 'vitest';

/**
 * Setup DOM-related mocks for test environment.
 * Includes ResizeObserver, IntersectionObserver, window methods, and Radix UI requirements.
 */
export function setupDOMMocks() {
  // Mock DOM methods required by Radix UI components (only in DOM environment)
  if (typeof Element !== 'undefined' && Element.prototype) {
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      value: vi.fn(),
      writable: true,
      configurable: true,
    });
  }

  // Mock ResizeObserver
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as any;

  // Mock IntersectionObserver
  global.IntersectionObserver = class IntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as any;

  // Window-specific mocks (always set these up)
  // Mock getComputedStyle
  if (typeof window !== 'undefined') {
    window.getComputedStyle = vi.fn().mockReturnValue({
      getPropertyValue: vi.fn().mockReturnValue(''),
      width: '0px',
      height: '0px',
      paddingLeft: '0px',
      paddingRight: '0px',
      paddingTop: '0px',
      paddingBottom: '0px',
      marginLeft: '0px',
      marginRight: '0px',
      marginTop: '0px',
      marginBottom: '0px',
      borderLeftWidth: '0px',
      borderRightWidth: '0px',
      borderTopWidth: '0px',
      borderBottomWidth: '0px',
      overflow: 'visible',
      overflowX: 'visible',
      overflowY: 'visible',
      position: 'static',
      display: 'block',
    });

    // Mock matchMedia
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  }

  // Mock Clipboard API (for userEvent and other components)
  // userEvent accesses clipboard via document.defaultView.navigator.clipboard
  // so we need to ensure window.navigator.clipboard is set
  if (typeof window !== 'undefined' && window.navigator) {
    Object.defineProperty(window.navigator, 'clipboard', {
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
        readText: vi.fn().mockResolvedValue(''),
        write: vi.fn().mockResolvedValue(undefined),
        read: vi.fn().mockResolvedValue([]),
      },
      writable: true,
      configurable: true,
    });
  }

  // Also set on global.navigator for non-window contexts
  if (typeof navigator !== 'undefined' && !navigator.clipboard) {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
        readText: vi.fn().mockResolvedValue(''),
        write: vi.fn().mockResolvedValue(undefined),
        read: vi.fn().mockResolvedValue([]),
      },
      writable: true,
      configurable: true,
    });
  }

  // Mock Image constructor for Radix UI Avatar
  // Fix: Extend EventTarget to support addEventListener/removeEventListener
  const ImageMock = class extends EventTarget {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    src: string = '';
    alt: string = '';
    width: number = 0;
    height: number = 0;

    constructor(width?: number, height?: number) {
      super(); // Call EventTarget constructor
      if (width !== undefined) this.width = width;
      if (height !== undefined) this.height = height;

      // Simulate async image loading
      setTimeout(() => {
        if (this.onload) this.onload();
      }, 0);
    }
  };

  if (typeof window !== 'undefined') {
    Object.defineProperty(window, 'Image', {
      value: ImageMock,
      writable: true,
      configurable: true,
    });
  }

  // Also set it on global for non-window contexts
  (global as any).Image = ImageMock;
}
