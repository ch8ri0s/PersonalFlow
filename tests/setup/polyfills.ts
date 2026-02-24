import { webcrypto } from 'crypto';
import { TextEncoder, TextDecoder } from 'util';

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

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.TESTING = 'true';
process.env.LOG_LEVEL = 'error'; // Reduce log noise

// ES module compatibility helpers
if (typeof globalThis !== 'undefined') {
  if (!globalThis.__dirname) {
    globalThis.__dirname = process.cwd();
  }
  if (!globalThis.__filename) {
    globalThis.__filename = 'vitest-test-file';
  }
}
