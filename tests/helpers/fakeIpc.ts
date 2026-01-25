/**
 * Minimal fake IPC harness for testing handlers without the UI/preload.
 * Captures ipcMain.handle registrations and provides an invoke helper.
 */

export type IpcHandler = (event: unknown, ...args: any[]) => any | Promise<any>;

export function createFakeIpc() {
  const handlers = new Map<string, IpcHandler>();

  const ipcMain = {
    handle: (channel: string, handler: IpcHandler) => {
      handlers.set(channel, handler);
    },
    removeHandler: (channel: string) => {
      handlers.delete(channel);
    },
  } as unknown as Electron.IpcMain;

  // Create a mock event that matches what Electron provides
  const mockEvent = {
    sender: {
      id: 1,
      send: () => {},
    },
    frameId: 1,
    processId: 1,
  };

  const invoke = async (channel: string, ...args: any[]) => {
    const handler = handlers.get(channel);
    if (!handler) throw new Error(`No handler registered for ${channel}`);
    return await handler(mockEvent, ...args);
  };

  return { ipcMain, invoke, handlers };
}


