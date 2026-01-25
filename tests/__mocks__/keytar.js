// Mock for keytar library
import { vi } from 'vitest';

const keyStore = new Map();

export default {
  getPassword: vi.fn().mockImplementation((service, account) => {
    const key = `${service}:${account}`;
    return Promise.resolve(keyStore.get(key) || null);
  }),

  setPassword: vi.fn().mockImplementation((service, account, password) => {
    const key = `${service}:${account}`;
    keyStore.set(key, password);
    return Promise.resolve();
  }),

  deletePassword: vi.fn().mockImplementation((service, account) => {
    const key = `${service}:${account}`;
    const existed = keyStore.has(key);
    keyStore.delete(key);
    return Promise.resolve(existed);
  }),

  // Helper for tests to manipulate the mock store
  __mockStore: keyStore,
  __clearStore: () => keyStore.clear()
}; 