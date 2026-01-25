/**
 * Architecture Validation Tests
 * Tests the actual Knowledge Graph architecture and handler structure
 * Uses file-based validation to avoid Electron dependency issues
 */
import { describe, it, expect, beforeAll } from 'vitest';
import path from 'path';
import { access, readFile } from 'fs/promises';

describe('Architecture Validation', () => {
  describe('File Structure Validation', () => {
    it('should have registerHandlers file', async () => {
      const handlersPath = path.join(process.cwd(), 'src/electron/handlers/registerHandlers.ts');
      await expect(access(handlersPath)).resolves.not.toThrow();
    });

    it('should have simplified preload file', async () => {
      const preloadPath = path.join(process.cwd(), 'src/main/preload.ts');
      await expect(access(preloadPath)).resolves.not.toThrow();
    });

    it('should have serviceManager', async () => {
      const serviceManagerPath = path.join(process.cwd(), 'src/electron/serviceManager.ts');
      await expect(access(serviceManagerPath)).resolves.not.toThrow();
    });
  });

  describe('Core KG Service Architecture', () => {
    it('should have EntityService facade file', async () => {
      const filePath = path.join(process.cwd(), 'src/services/kg/EntityServiceFacade.ts');
      await expect(access(filePath)).resolves.not.toThrow();
    });

    it('should have RelationshipService facade file', async () => {
      const filePath = path.join(process.cwd(), 'src/services/kg/RelationshipServiceFacade.ts');
      await expect(access(filePath)).resolves.not.toThrow();
    });

    it('should have SearchService facade file', async () => {
      const filePath = path.join(process.cwd(), 'src/services/kg/SearchServiceFacade.ts');
      await expect(access(filePath)).resolves.not.toThrow();
    });

    it('should have IntelligenceService facade file', async () => {
      const filePath = path.join(process.cwd(), 'src/services/kg/IntelligenceServiceFacade.ts');
      await expect(access(filePath)).resolves.not.toThrow();
    });

    it('should have CompanyDeduplicationService file', async () => {
      const filePath = path.join(process.cwd(), 'src/services/company/CompanyDeduplicationService.ts');
      await expect(access(filePath)).resolves.not.toThrow();
    });
  });

  describe('Handler Structure Validation', () => {
    it('should have migrated handler modules', async () => {
      const migratedHandlers = [
        'entityHandlers.ts',
        'relationHandlers.ts',
        'searchHandlers.ts',
        'settingsHandlers.ts',
        'contactWorkflowHandlers.ts',
        'intelligenceHandlers.ts',
        'userHandlers.ts',
      ];

      for (const handler of migratedHandlers) {
        const handlerPath = path.join(process.cwd(), 'src/electron/handlers/migrated', handler);
        await expect(access(handlerPath)).resolves.not.toThrow();
      }
    });

    it('should have registerHandlersWithFactory export', async () => {
      const filePath = path.join(process.cwd(), 'src/electron/handlers/registerHandlers.ts');
      const content = await readFile(filePath, 'utf-8');
      expect(content).toContain('export async function registerHandlersWithFactory');
    });

    it('should have shutdownHandlers export', async () => {
      const filePath = path.join(process.cwd(), 'src/electron/handlers/registerHandlers.ts');
      const content = await readFile(filePath, 'utf-8');
      expect(content).toContain('export async function shutdownHandlers');
    });
  });

  describe('Database Integration Readiness', () => {
    it('should have MainDatabaseService file', async () => {
      const filePath = path.join(process.cwd(), 'src/main/db/MainDatabaseService.ts');
      await expect(access(filePath)).resolves.not.toThrow();
    });

    it('should have initialize method in MainDatabaseService', async () => {
      const filePath = path.join(process.cwd(), 'src/main/db/MainDatabaseService.ts');
      const content = await readFile(filePath, 'utf-8');
      expect(content).toContain('async initialize');
    });
  });

  describe('Type System Validation', () => {
    it('should have service type interface file', async () => {
      const filePath = path.join(process.cwd(), 'src/types/serviceManager.ts');
      await expect(access(filePath)).resolves.not.toThrow();
    });

    it('should validate preload API structure', async () => {
      const preloadContent = await readFile(
        path.join(process.cwd(), 'src/main/preload.ts'),
        'utf-8'
      );
      expect(preloadContent).toContain('contextBridge.exposeInMainWorld');
    });
  });

  describe('Service Manager State', () => {
    it('should have required exports in serviceManager', async () => {
      const filePath = path.join(process.cwd(), 'src/electron/serviceManager.ts');
      const content = await readFile(filePath, 'utf-8');

      expect(content).toContain('export async function initializeServices');
      expect(content).toContain('export function getServices');
      expect(content).toContain('export async function shutdownServices');
      expect(content).toContain('export function getServiceManagerStatus');
    });
  });

  describe('Critical Path Validation', () => {
    it('should validate IPC channel structure in entity handlers', async () => {
      const filePath = path.join(process.cwd(), 'src/electron/handlers/migrated/entityHandlers.ts');
      const content = await readFile(filePath, 'utf-8');

      // Check for entity-related IPC channels
      expect(content).toMatch(/entity:create|kg:entity:create/);
      expect(content).toMatch(/entity:get|kg:entity:get/);
    });

    it('should validate entity operation structure in services', async () => {
      const filePath = path.join(process.cwd(), 'src/services/kg/EntityServiceFacade.ts');
      const content = await readFile(filePath, 'utf-8');

      // Check for standard CRUD methods
      expect(content).toMatch(/create|getById|update|delete/);
    });
  });

  describe('Repository Pattern Validation', () => {
    it('should have EntityRepository file', async () => {
      const filePath = path.join(process.cwd(), 'src/repositories/EntityRepository.ts');
      await expect(access(filePath)).resolves.not.toThrow();
    });

    it('should have RelationRepository file', async () => {
      const filePath = path.join(process.cwd(), 'src/repositories/RelationRepository.ts');
      await expect(access(filePath)).resolves.not.toThrow();
    });

    it('should have BaseRepository file', async () => {
      const filePath = path.join(process.cwd(), 'src/repositories/BaseRepository.ts');
      await expect(access(filePath)).resolves.not.toThrow();
    });
  });
});
