// Mock for better-sqlite3 in tests
const mockDatabase = {
  prepare: jest.fn(() => ({
    run: jest.fn(),
    get: jest.fn(),
    all: jest.fn(),
    finalize: jest.fn(),
  })),
  exec: jest.fn(),
  close: jest.fn(),
  backup: jest.fn(),
  serialize: jest.fn(),
  function: jest.fn(),
  aggregate: jest.fn(),
  pragma: jest.fn(),
  checkpoint: jest.fn(),
  defaultSafeIntegers: jest.fn(),
  unsafeMode: jest.fn(),
  readonly: false,
  name: ':memory:',
  open: true,
  inTransaction: false,
  memory: true,
};

module.exports = jest.fn(() => mockDatabase);
module.exports.SqliteError = Error;
module.exports.default = module.exports;
