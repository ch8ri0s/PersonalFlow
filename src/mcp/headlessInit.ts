/* eslint-disable no-console, security/detect-non-literal-fs-filename */
// SPDX-License-Identifier: EUPL-1.2
/**
 * Headless Service Initialization for MCP Server
 *
 * Boots a trimmed PersonalFLOW service layer without Electron.
 * Initializes: DB → Repositories → Core KG services → Workflow services → Settings → NoteFileService
 * Skips: Electron window, OAuth server, LinkedIn HTTP server, AI subprocess, PostHog, etc.
 *
 * Story 30.1
 */

import { join } from 'path';
import { homedir } from 'os';
import { existsSync, mkdirSync } from 'fs';
import type { ServiceContainer } from './types';

// Import real services
import { MainDatabaseService } from '../main/db/MainDatabaseService';
import { RepositoryManager } from '../repositories/RepositoryManager';
import { TransactionManager } from '../services/kg/TransactionManager';
import { ValidationService } from '../services/kg/ValidationService';
import { SettingsService } from '../services/kg/SettingsService';
import { NoteFileService } from '../services/kg/NoteFileService';

// Core KG services init
import { initializeCoreKgServices } from '../electron/initialization/core-services';

// Workflow services (subset)
import { EntityMergeService } from '../services/kg/workflows/EntityMergeService';
import { ContactWorkflowService } from '../services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../services/kg/workflows/ContactRelationService';
import { DuplicateDetectionService } from '../services/kg/workflows/DuplicateDetectionService';
import { MergeHistoryRepository } from '../repositories/MergeHistoryRepository';
import { ContactSnapshotRepository } from '../repositories/ContactSnapshotRepository';

/**
 * Resolve the database path from multiple sources.
 * Priority: CLI arg → PERSONALFLOW_DB_PATH env → default location
 */
export function resolveDbPath(cliPath?: string): string {
  if (cliPath) return cliPath;
  if (process.env.PERSONALFLOW_DB_PATH) return process.env.PERSONALFLOW_DB_PATH;

  const defaultDir = join(homedir(), '.personalflow', 'data');
  if (!existsSync(defaultDir)) {
    mkdirSync(defaultDir, { recursive: true });
  }
  return join(defaultDir, 'personalflow.db');
}

/**
 * Resolve the notes directory.
 * Priority: PERSONALFLOW_NOTES_DIR env → default location
 */
export function resolveNotesDir(): string {
  if (process.env.PERSONALFLOW_NOTES_DIR) return process.env.PERSONALFLOW_NOTES_DIR;

  const defaultDir = join(homedir(), '.personalflow', 'notes');
  if (!existsSync(defaultDir)) {
    mkdirSync(defaultDir, { recursive: true });
  }
  return defaultDir;
}

/**
 * Initialize all services needed by MCP plugins — no Electron required.
 */
export async function headlessInit(dbPath?: string): Promise<ServiceContainer> {
  const resolvedDbPath = resolveDbPath(dbPath);
  const notesDir = resolveNotesDir();

  // Ensure parent directory exists for the database
  const dbDir = join(resolvedDbPath, '..');
  if (!existsSync(dbDir)) {
    mkdirSync(dbDir, { recursive: true });
  }

  const isNewDb = !existsSync(resolvedDbPath);

  // Phase 1: Database
  const db = new MainDatabaseService(resolvedDbPath);
  await db.initialize(); // Creates DB if missing, runs migrations, sets WAL mode + pragmas

  if (isNewDb) {
    console.error(`Database created and initialized at ${resolvedDbPath}`);
  }

  // Configure busy_timeout for concurrent access with Electron
  (db as any).db.pragma('busy_timeout = 5000');

  // Phase 1b: Supporting services
  const transactionManager = new TransactionManager(db as any);
  const validationService = new ValidationService();
  const repositoryManager = new RepositoryManager(db as any);
  await repositoryManager.initialize();

  // Phase 2: Core KG services (Entity, Relationship, Search)
  const { kgEntityService, kgRelationshipService, kgSearchService } =
    await initializeCoreKgServices(db, transactionManager);

  // Phase 3: Workflow services (subset — no AI, no Opik)
  const duplicateDetectionService = new DuplicateDetectionService(
    db as any,
    repositoryManager,
    kgSearchService
  );
  await duplicateDetectionService.initialize();

  const mergeHistoryRepo = new MergeHistoryRepository(db as any);
  const snapshotRepo = new ContactSnapshotRepository(db as any);

  const entityMergeService = new EntityMergeService(db as any, {
    entityService: kgEntityService,
    relationshipService: kgRelationshipService,
    searchService: kgSearchService,
    transactionManager,
    mergeHistoryRepo,
    snapshotRepo,
  });
  await entityMergeService.initialize();

  const contactRelationService = new ContactRelationService(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService
  );
  await contactRelationService.initialize();

  const contactWorkflowService = new ContactWorkflowService(
    db as any,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    validationService,
    transactionManager,
    contactRelationService
    // opikService omitted — optional, for telemetry only
  );
  await contactWorkflowService.initialize();

  // Phase 4: Settings
  const settingsService = new SettingsService(
    db as any,
    kgEntityService,
    transactionManager
  );
  await settingsService.initialize();

  // Phase 5: NoteFileService
  const noteFileService = new NoteFileService(notesDir);

  return {
    db,
    repositoryManager,
    transactionManager,
    entityService: kgEntityService,
    relationshipService: kgRelationshipService,
    searchService: kgSearchService,
    settingsService,
    noteFileService,
    duplicateDetectionService,
    entityMergeService,
    contactWorkflowService,
  };
}
