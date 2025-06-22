import { IpcRendererEvent } from 'electron';
import { IpcCommands, IpcEvents } from './ipc';

// Add the new `invoke` and `on` methods to the window.api type definition
declare global {
  interface Window {
    api: {
      invoke<T extends keyof IpcCommands>(channel: T, ...args: Parameters<IpcCommands[T]>): ReturnType<IpcCommands[T]>;
      on<T extends keyof IpcEvents>(channel: T, listener: IpcEvents[T]): () => void;
    };
  }
}

// Re-export main types from database.ts for consistency
export type { Contact, ContactEmail, ContactPhone, ContactMeetingId, ContactCompany, Organization, Company } from './database'; 