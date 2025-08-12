import '../testSetup';
import { jest } from '@jest/globals';

// We will import the built preload bundle if available; otherwise, we simulate the exported api.
// For this codebase, we directly test the strict schemas by mocking ipcRenderer and calling the exposed functions.

describe('Preload strict validation', () => {
  const invokeMock = jest.fn();
  const sendMock = jest.fn();
  const onMock = jest.fn();

  beforeEach(() => {
    jest.resetModules();
    (global as any).window = {} as any;
    jest.doMock(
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
    await import('../../../src/preload');
    const api = (global as any).window.api;

    // valid payload
    invokeMock.mockResolvedValueOnce({ success: true });
    await expect(
      api.createContact({ firstName: 'Ada', lastName: 'Lovelace' })
    ).resolves.toBeDefined();

    // invalid payload with unknown key
    await expect(
      api.createContact({
        firstName: 'Ada',
        lastName: 'Lovelace',
        unknownKey: true,
      })
    ).rejects.toBeInstanceOf(Error);
  });

  test('updateContact enforces id and strict partial', async () => {
    await import('../../../src/preload');
    const api = (global as any).window.api;

    // invalid id
    await expect(
      api.updateContact('not-a-uuid', { firstName: 'Grace' })
    ).rejects.toBeInstanceOf(Error);

    // valid id but unknown field
    const id = '00000000-0000-0000-0000-000000000001';
    await expect(
      api.updateContact(id, { sneaky: true } as any)
    ).rejects.toBeInstanceOf(Error);
  });
});
