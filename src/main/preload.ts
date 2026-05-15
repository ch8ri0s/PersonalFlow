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
import { contextBridge } from 'electron';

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
import { activityAPI } from './preload/activity';
import { provenanceAPI } from './preload/provenance';
import { invokeAPI } from './preload/invoke';
import { eventAPI } from './preload/events';
import { log } from './preload/helpers/log';

// Knowledge Graph API for PersonalFlow CRM - TRUE KG-first architecture
contextBridge.exposeInMainWorld('kg', {
  isServicesReady: systemAPI.isServicesReady,
  system: systemAPI.system,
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
  activity: activityAPI, // Story 15.1: Activity Registry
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
