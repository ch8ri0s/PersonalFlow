// SPDX-License-Identifier: EUPL-1.2
/**
 * Preload composition root for PersonalFlow CRM.
 *
 * Single-user desktop app — no complex security abstractions needed.
 * This file assembles per-domain sub-APIs from src/main/preload/* and exposes
 * them to the renderer via Electron's contextBridge.
 *
 * IPC channel allowlists, snake→camel transforms, the listener registry, and
 * each per-domain sub-API live in src/main/preload/* (split in Phase 2.7a from
 * the original 946-LOC monolith).
 */
import { contextBridge, ipcRenderer } from 'electron';

import { entityAPI } from './preload/entity';
import { relationAPI } from './preload/relation';
import { searchAPI } from './preload/search';
import { workflowAPI } from './preload/workflow';
import { intelligenceAPI } from './preload/intelligence';
import { settingsAPI } from './preload/settings';
import { userAPI } from './preload/user';
import { systemAPI } from './preload/system';
import { duplicateAPI } from './preload/duplicate';
import { mergeAPI } from './preload/merge';
import { contactDetailAPI } from './preload/contact';
import { versionAPI } from './preload/version';
import { navigationAPI } from './preload/navigation';
import { bookmarkAPI } from './preload/bookmark';
import { gmailScanAPI } from './preload/gmailScan';
import { macContactsAPI } from './preload/macContacts';
import { imessageAPI } from './preload/imessage';
import { activityAPI } from './preload/activity';
import { provenanceAPI } from './preload/provenance';
import { invokeAPI } from './preload/invoke';
import { eventAPI } from './preload/events';
import { log } from './preload/helpers/log';

// Chat API (Story 38-1: Extraction Engine + Fast Confirmation, Story 38-2: Batch, Story 38-3: Enrichment + Session, Story 38-4: NL Query)
const chatAPI = {
  extract: (params: { message: string }) =>
    ipcRenderer.invoke('kg:chat:extract', params),
  query: (params: { message: string; session_id?: string }) =>
    ipcRenderer.invoke('kg:chat:query', params),
  confirmSuggestion: (params: {
    suggestion_id: string;
    action: 'confirm' | 'dismiss';
  }) => ipcRenderer.invoke('kg:chat:confirm-suggestion', params),
  confirmBatch: (params: {
    items: Array<{
      suggestion_id: string;
      action: 'confirm' | 'dismiss';
    }>;
    tags?: Array<{
      name: string;
      action: 'apply-existing' | 'create-new' | 'dismiss';
      existing_entity_id?: string;
    }>;
    create_event_note?: boolean;
    event_title?: string;
    event_date?: string;
    contacts?: Array<{ name: string; entity_id: string }>;
  }) => ipcRenderer.invoke('kg:chat:confirm-batch', params),
  enrich: (params: {
    message: string;
    target_entity_id: string;
    session_id: string;
  }) => ipcRenderer.invoke('kg:chat:enrich', params),
  confirmEnrichment: (params: {
    enrichment_id: string;
    target_entity_id: string;
    action: 'confirm' | 'dismiss';
    session_id?: string;
  }) => ipcRenderer.invoke('kg:chat:confirm-enrichment', params),
  session: {
    saveMessage: (params: {
      session_id: string;
      message: {
        id: string;
        type:
          | 'user'
          | 'assistant'
          | 'preview-card'
          | 'batch-preview-card'
          | 'enrichment-preview-card';
        content: string;
        created_at?: string;
        // P-21: persist entity ids referenced by preview/batch/enrichment
        // cards so the renderer can rebuild pronoun-resolution context
        // on session restore.
        confirmed_entity_ids?: string[];
      };
    }) => ipcRenderer.invoke('kg:chat:session:save-message', params),
    loadHistory: (params: { session_id: string }) =>
      ipcRenderer.invoke('kg:chat:session:load-history', params),
    // P-35: most recent session id for the current user, or null if
    // this is a first-run / fresh-install scenario.
    latest: () => ipcRenderer.invoke('kg:chat:session:latest', {}),
  },
};

// Knowledge Graph API for PersonalFlow CRM - TRUE KG-first architecture
//
// Dev troubleshooting (issue #242): if `globalThis.kg.chat` (or any
// other sub-API) is missing in the renderer, the symptom is almost
// always a stale preload build, not a wiring bug. Fully quit Electron
// and reset the bundle:
//
//   pkill -f "Electron.app.*PersonalFlow" && \
//     rm -rf dist-electron/preload && \
//     APP_DATA_DIR="$HOME/Library/Application Support/PersonalFlow-epic38" \
//       npm run dev
//
// Verify in DevTools: `Object.keys(globalThis.kg).sort()` should list
// every sub-API below. See docs/05-implementation/ai-chat-entry-points.md
// for the full troubleshooting recipe.
contextBridge.exposeInMainWorld('kg', {
  isServicesReady: systemAPI.isServicesReady,
  system: systemAPI.system,
  storageStats: systemAPI.storageStats,
  invoke: invokeAPI.invoke,
  query: invokeAPI.query,
  entity: entityAPI,
  relation: relationAPI,
  search: searchAPI,
  workflow: workflowAPI,
  intelligence: intelligenceAPI,
  settings: settingsAPI,
  user: userAPI,
  duplicate: duplicateAPI, // Feature: 002-dedup-merge-optimization
  merge: mergeAPI, // Feature: 002-dedup-merge-optimization
  contact: contactDetailAPI, // Feature: 006-contact-details-page
  navigation: navigationAPI, // Story 3.8: Recent and Frequent Navigation
  bookmark: bookmarkAPI, // Story 3.9: Save Relationship Paths
  gmailScan: gmailScanAPI, // Story 5.2: Discover Contacts from Gmail
  macContacts: macContactsAPI, // Epic 9: Mac Contacts Change Detection
  imessage: imessageAPI, // Mobile sync Phase 1: iMessage contact discovery
  activity: activityAPI, // Story 15.1: Activity Registry
  chat: chatAPI, // Story 38-1: Chat Extraction + Confirmation
  provenance: provenanceAPI, // Epic 39: Visible Provenance
  version: versionAPI,
  on: eventAPI.on,
  off: eventAPI.off,
  removeAllListeners: eventAPI.removeAllListeners,
});

// Expose electron platform information for conditional feature rendering
contextBridge.exposeInMainWorld('electron', {
  platform: process.platform,
});

log.info('Knowledge Graph preload API loaded');
