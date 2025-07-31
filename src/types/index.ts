import { IpcRendererEvent } from 'electron';
import { IpcCommands, IpcEvents } from './ipc';

// Window.api interface is already declared in src/renderer/src/types/electron.d.ts
// This provides the comprehensive ElectronAPI interface with all methods

// Re-export main types from database.ts for consistency
export type { Contact, ContactEmail, ContactPhone, ContactMeetingId, ContactCompany, Organization } from './database';
export type { Company } from '../services/company/CompanyService'; 