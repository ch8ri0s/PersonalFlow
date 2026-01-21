import { webcrypto } from 'crypto';
import { TextEncoder, TextDecoder } from 'util';

/**
 * Setup polyfills for test environment.
 * Includes TextEncoder, TextDecoder, crypto, and ES module compatibility.
 */
export function setupPolyfills() {
  // Add TextEncoder/TextDecoder polyfill
  if (!global.TextEncoder) {
    global.TextEncoder = TextEncoder;
  }
  if (!global.TextDecoder) {
    global.TextDecoder = TextDecoder;
  }

  // Ensure crypto is available in test environment
  if (!global.crypto) {
    global.crypto = webcrypto as any;
  }

  // Polyfill crypto.randomUUID for tests
  if (!global.crypto.randomUUID) {
    global.crypto.randomUUID =
      (): `${string}-${string}-${string}-${string}-${string}` => {
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
          /[xy]/g,
          function (c) {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
          }
        ) as `${string}-${string}-${string}-${string}-${string}`;
      };
  }

  // ES module compatibility helpers
  if (typeof globalThis !== 'undefined') {
    if (!globalThis.__dirname) {
      globalThis.__dirname = process.cwd();
    }
    if (!globalThis.__filename) {
      globalThis.__filename = 'vitest-test-file';
    }
  }

  // Add Navigator clipboard polyfill for userEvent
  if (!global.navigator) {
    (global as any).navigator = {};
  }
  if (!global.navigator.clipboard) {
    (global as any).navigator.clipboard = {
      writeText: async (text: string) => {
        return Promise.resolve();
      },
      readText: async () => {
        return Promise.resolve('');
      },
      write: async () => {
        return Promise.resolve();
      },
      read: async () => {
        return Promise.resolve([]);
      },
    };
  }
}
