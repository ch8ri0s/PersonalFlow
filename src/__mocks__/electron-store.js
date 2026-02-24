/**
 * Mock implementation of electron-store for testing
 */
class MockStore {
  constructor(options = {}) {
    this.store = new Map();
    this.options = options;
  }

  get(key, defaultValue) {
    if (this.store.has(key)) {
      return this.store.get(key);
    }
    return defaultValue;
  }

  set(key, value) {
    if (typeof key === 'object' && key !== null) {
      // Handle setting multiple keys at once
      Object.entries(key).forEach(([k, v]) => {
        this.store.set(k, v);
      });
    } else {
      this.store.set(key, value);
    }
  }

  has(key) {
    return this.store.has(key);
  }

  delete(key) {
    return this.store.delete(key);
  }

  clear() {
    this.store.clear();
  }

  size() {
    return this.store.size;
  }

  store() {
    const result = {};
    for (const [key, value] of this.store) {
      result[key] = value;
    }
    return result;
  }
}

module.exports = MockStore;
module.exports.default = MockStore;
