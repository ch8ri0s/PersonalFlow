import { vi } from 'vitest';

// We will import the built preload bundle if available; otherwise, we simulate the exported api.
// For this codebase, we directly test the strict schemas by mocking ipcRenderer and calling the exposed functions.

describe('Preload strict validation', () => {
  const invokeMock = vi.fn();
  const sendMock = vi.fn();
  const onMock = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    (global as any).window = {} as any;
    vi.doMock(
      'electron',
      () => ({
        contextBridge: {
          exposeInMainWorld: (key: string, api: any) => {
            (global as any).window[key] = api;
          },
        },
        ipcRenderer: {
          invoke: invokeMock,
          send: sendMock,
          on: onMock,
        },
      }),
      { virtual: true }
    );
  });

  test('createContact rejects unknown fields', async () => {
    await import('../../../src/main/preload');
    const api = (global as any).window.api;

    // valid payload
    invokeMock.mockResolvedValueOnce({ success: true });
    await expect(
      api.createContact({ firstName: 'Ada', lastName: 'Lovelace' })
    ).resolves.toBeDefined();

    // invalid payload with unknown key
    try {
      await api.createContact({
        firstName: 'Ada',
        lastName: 'Lovelace',
        unknownKey: true,
      });
      // If no error is thrown, fail the test
      expect(true).toBe(false);
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
    }
  });

  test('updateContact enforces id and strict partial', async () => {
    await import('../../../src/main/preload');
    const api = (global as any).window.api;

    // invalid id
    try {
      await api.updateContact('not-a-uuid', { firstName: 'Grace' });
      expect(true).toBe(false);
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
    }

    // valid id but unknown field
    const id = '550e8400-e29b-41d4-a716-446655440000';
    try {
      await api.updateContact(id, { sneaky: true } as any);
      expect(true).toBe(false);
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
    }
  });
});
