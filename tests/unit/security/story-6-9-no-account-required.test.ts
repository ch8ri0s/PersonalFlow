/**
 * Story 6-9: No Account Required
 *
 * Comprehensive tests verifying that PersonalFlow does not require any account
 * creation, login, or authentication for core features. This is an audit and
 * architectural guard test suite.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import { registerEntityHandlers } from '../../../src/electron/handlers/migrated/entityHandlers';
import { registerRelationHandlers } from '../../../src/electron/handlers/migrated/relationHandlers';
import { registerSearchHandlers } from '../../../src/electron/handlers/migrated/searchHandlers';
import { registerSettingsHandlers } from '../../../src/electron/handlers/migrated/settingsHandlers';
import { registerContactWorkflowHandlers } from '../../../src/electron/handlers/migrated/contactWorkflowHandlers';
import { registerIntelligenceHandlers } from '../../../src/electron/handlers/migrated/intelligenceHandlers';
import { registerUserHandlers } from '../../../src/electron/handlers/migrated/userHandlers';
import type { Services } from '../../../src/types/serviceManager';
import path from 'path';

// Use the real fs module (bypassing global mock from vitest.setup.ts)
const realFs = await vi.importActual<typeof import('fs')>('fs');

/** Read a source file using the real (unmocked) fs */
function readSourceFile(relativePath: string): string {
  const fullPath = path.resolve(__dirname, relativePath);
  return realFs.readFileSync(fullPath, 'utf-8');
}

// --- Helper: create mock factory and services ---

function createMockFactory() {
  const registeredHandlers = new Map<string, any>();

  const factory = {
    register: vi.fn((config: any) => {
      registeredHandlers.set(config.channel, config);
    }),
    handle: vi.fn(),
    unregister: vi.fn(),
    unregisterAll: vi.fn(),
    getMetrics: vi.fn(() => ({ totalHandlers: registeredHandlers.size })),
    resetMetrics: vi.fn(),
  } as unknown as IPCHandlerFactory;

  return { factory, registeredHandlers };
}

function createMockServices(): Services {
  return {
    kgEntityService: {
      createEntity: vi.fn(),
      getEntity: vi.fn(),
      updateEntity: vi.fn(),
      deleteEntity: vi.fn(),
      searchEntities: vi.fn(),
      getEntitiesByIds: vi.fn(),
      queryEntities: vi.fn(),
    },
    kgRelationshipService: {
      createRelation: vi.fn(),
      getRelation: vi.fn(),
      traverseGraph: vi.fn(),
      getRelationsByEntity: vi.fn(),
      deleteRelation: vi.fn(),
      getNetwork: vi.fn(),
    },
    kgSearchService: {
      search: vi.fn(),
      searchEntities: vi.fn(),
      semanticSearch: vi.fn(),
    },
    kgSettingsService: {
      getPreferences: vi.fn(),
      setPreferences: vi.fn(),
      getSetting: vi.fn(),
      setSetting: vi.fn(),
      getConsent: vi.fn(),
      recordConsent: vi.fn(),
      getConsentHistory: vi.fn(),
      getConsents: vi.fn(),
    },
    kgIntelligenceService: {
      analyzeDuplicates: vi.fn(),
      extractEntities: vi.fn(),
    },
    kgUserService: {
      createUser: vi.fn(),
      getUser: vi.fn(),
      findUserByUsername: vi.fn(),
      queryUsers: vi.fn(),
      getUserById: vi.fn(),
    },
    contactWorkflowService: {
      createContactWithRelations: vi.fn(),
    },
    db: {
      all: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockResolvedValue(null),
      run: vi.fn().mockResolvedValue({ changes: 0 }),
    },
  } as any;
}

// ---  Tests ---

describe('Story 6-9: No Account Required', () => {
  describe('AC #1: No account creation during onboarding', () => {
    it('should not have any login or signup routes in AppRoutes', () => {
      const routesContent = readSourceFile(
        '../../../src/renderer/src/layout/AppRoutes.tsx'
      );

      // No login, signup, register, or auth guard routes
      expect(routesContent).not.toMatch(/path=["']\/login["']/i);
      expect(routesContent).not.toMatch(/path=["']\/signup["']/i);
      expect(routesContent).not.toMatch(/path=["']\/register["']/i);
      expect(routesContent).not.toMatch(/path=["']\/sign-in["']/i);
      expect(routesContent).not.toMatch(/path=["']\/sign-up["']/i);

      // No ProtectedRoute or AuthGuard wrapping
      expect(routesContent).not.toMatch(/ProtectedRoute/);
      expect(routesContent).not.toMatch(/AuthGuard/);
      expect(routesContent).not.toMatch(/RequireAuth/);
    });

    it('should route directly to Dashboard on first launch (no login gate)', () => {
      const routesContent = readSourceFile(
        '../../../src/renderer/src/layout/AppRoutes.tsx'
      );

      // Root path "/" goes to Dashboard, not to a login page
      expect(routesContent).toMatch(/path=["']\/["']/);
      expect(routesContent).toMatch(/Dashboard/);
      // Story 86.3: "/" renders the Dashboard element as a child of the one
      // shell layout route; the only gate before it is the onboarding
      // redirect to the resume step (Story 93.1), never a login page.
      expect(routesContent).toMatch(/<Route\s+element=\{<AppShell\b/);
      expect(routesContent).toMatch(/path=["']\/["'] element=\{dashboard\}/);
      // No redirect from "/" to "/login"
      expect(routesContent).not.toMatch(/Navigate\s+to=["']\/login["']/);

      // The onboarding gate lives in onboardingRoutes.tsx: "/" goes to the
      // resume step's route, which is always an onboarding step route.
      const onboardingContent = readSourceFile(
        '../../../src/renderer/src/layout/onboardingRoutes.tsx'
      );
      expect(onboardingContent).toMatch(
        /path=["']\/["'] element=\{<Navigate to=\{resumeRoute\} replace \/>\}/
      );
      expect(onboardingContent).toMatch(
        /const resumeRoute = routeForStep\(resumeStep\)/
      );
      expect(onboardingContent).not.toMatch(/Navigate\s+to=["']\/login["']/);
    });
  });

  describe('AC #2: Core IPC handlers work without authentication', () => {
    let registeredHandlers: Map<string, any>;
    let mockServices: Services;

    beforeEach(() => {
      const mock = createMockFactory();
      registeredHandlers = mock.registeredHandlers;
      mockServices = createMockServices();

      // Register all core handler groups
      registerEntityHandlers(mock.factory, mockServices);
      registerRelationHandlers(mock.factory, mockServices);
      registerSearchHandlers(mock.factory, mockServices);
      registerSettingsHandlers(mock.factory, mockServices);
      registerContactWorkflowHandlers(mock.factory, mockServices);
      registerIntelligenceHandlers(mock.factory, mockServices);
      registerUserHandlers(mock.factory, mockServices);
    });

    it('should register core handlers without requireAuth flag', () => {
      for (const [_channel, config] of registeredHandlers) {
        expect(config.requireAuth).not.toBe(true);
      }
    });

    it('should register entity handlers without auth gates', () => {
      const entityChannels = Array.from(registeredHandlers.keys()).filter(
        (ch) => ch.startsWith('kg:entity:')
      );
      expect(entityChannels.length).toBeGreaterThan(0);

      for (const channel of entityChannels) {
        const config = registeredHandlers.get(channel);
        expect(config.requireAuth).not.toBe(true);
      }
    });

    it('should register relation handlers without auth gates', () => {
      const relationChannels = Array.from(registeredHandlers.keys()).filter(
        (ch) => ch.startsWith('kg:relation:')
      );
      expect(relationChannels.length).toBeGreaterThan(0);

      for (const channel of relationChannels) {
        const config = registeredHandlers.get(channel);
        expect(config.requireAuth).not.toBe(true);
      }
    });

    it('should register search handlers without auth gates', () => {
      const searchChannels = Array.from(registeredHandlers.keys()).filter(
        (ch) => ch.startsWith('kg:search:')
      );
      expect(searchChannels.length).toBeGreaterThan(0);

      for (const channel of searchChannels) {
        const config = registeredHandlers.get(channel);
        expect(config.requireAuth).not.toBe(true);
      }
    });

    it('should register settings handlers without auth gates', () => {
      const settingsChannels = Array.from(registeredHandlers.keys()).filter(
        (ch) => ch.startsWith('kg:settings:') || ch.startsWith('settings:')
      );
      expect(settingsChannels.length).toBeGreaterThan(0);

      for (const channel of settingsChannels) {
        const config = registeredHandlers.get(channel);
        expect(config.requireAuth).not.toBe(true);
      }
    });
  });

  describe('AC #2: UserService creates default user without sign-up', () => {
    it('should auto-create a local user via initializeDefaultAdminUser', async () => {
      const { initializeDefaultAdminUser } =
        await import('../../../src/services/kg/helpers/UserServiceHelpers');

      const createUserFn = vi.fn().mockResolvedValue({ success: true });
      const findUserByUsernameFn = vi.fn().mockResolvedValue({ data: null });

      await initializeDefaultAdminUser(createUserFn, findUserByUsernameFn);

      expect(findUserByUsernameFn).toHaveBeenCalledWith('admin');
      expect(createUserFn).toHaveBeenCalledWith(
        expect.objectContaining({
          username: 'admin',
          email: 'admin@localhost',
        })
      );
    });

    it('should not create duplicate user if one already exists', async () => {
      const { initializeDefaultAdminUser } =
        await import('../../../src/services/kg/helpers/UserServiceHelpers');

      const createUserFn = vi.fn();
      const findUserByUsernameFn = vi.fn().mockResolvedValue({
        data: {
          id: 'existing-user-id',
          properties: { username: 'admin' },
        },
      });

      await initializeDefaultAdminUser(createUserFn, findUserByUsernameFn);

      expect(createUserFn).not.toHaveBeenCalled();
    });
  });

  describe('AC #2: IpcHandlerFactory isAuthenticated validates origin', () => {
    it('should have isAuthenticated method that validates senderFrame URL', () => {
      const factoryContent = readSourceFile(
        '../../../src/electron/handlers/ipcHandlerFactory.ts'
      );

      expect(factoryContent).toMatch(/private isAuthenticated\(.*\).*boolean/);
      // Verify it checks senderFrame.url against app:// and file:// origins
      expect(factoryContent).toMatch(/senderFrame/);
      expect(factoryContent).toMatch(/app:/);
      expect(factoryContent).toMatch(/file:/);
    });
  });

  describe('AC #3: Optional cloud features clearly labeled', () => {
    it('should have i18n keys for privacy assurance in en.json', () => {
      const enContent = readSourceFile(
        '../../../src/renderer/src/i18n/locales/en.json'
      );
      const en = JSON.parse(enContent);

      expect(en.settings.noAccountRequired).toBeDefined();
      expect(en.settings.noAccountRequiredDesc).toBeDefined();
      expect(en.settings.privacyAssuranceDesc).toBeDefined();
    });

    it('should have French translations for privacy assurance keys', () => {
      const frContent = readSourceFile(
        '../../../src/renderer/src/i18n/locales/fr.json'
      );
      const fr = JSON.parse(frContent);

      expect(fr.settings.noAccountRequired).toBeDefined();
      expect(fr.settings.noAccountRequiredDesc).toBeDefined();
      expect(fr.settings.privacyAssuranceDesc).toBeDefined();
    });
  });

  describe('Audit: No external auth services in codebase', () => {
    it('should not have Auth0, Firebase Auth, or similar auth SDKs', () => {
      const pkgContent = readSourceFile('../../../package.json');
      const pkg = JSON.parse(pkgContent);
      const allDeps = {
        ...pkg.dependencies,
        ...pkg.devDependencies,
      };

      expect(allDeps).not.toHaveProperty('auth0');
      expect(allDeps).not.toHaveProperty('@auth0/auth0-spa-js');
      expect(allDeps).not.toHaveProperty('firebase');
      expect(allDeps).not.toHaveProperty('firebase-admin');
      expect(allDeps).not.toHaveProperty('@firebase/auth');
      expect(allDeps).not.toHaveProperty('passport');
      expect(allDeps).not.toHaveProperty('next-auth');
      expect(allDeps).not.toHaveProperty('@clerk/clerk-sdk-node');
      expect(allDeps).not.toHaveProperty('supertokens-node');
    });
  });

  describe('Audit: Architectural guard documentation exists', () => {
    it('should have no-account-required policy in registerHandlers.ts', () => {
      const content = readSourceFile(
        '../../../src/electron/handlers/registerHandlers.ts'
      );

      expect(content).toMatch(/NO ACCOUNT REQUIRED/);
      expect(content).toMatch(/local-first/i);
    });

    it('should have no-account-required policy in UserService.ts', () => {
      const content = readSourceFile('../../../src/services/kg/UserService.ts');

      expect(content).toMatch(/NO ACCOUNT REQUIRED/);
      expect(content).toMatch(/auto-provisions/i);
    });
  });

  describe('Audit: UserSessionManager auto-provisions user', () => {
    it('should auto-create default user when no users exist', () => {
      const content = readSourceFile(
        '../../../src/utils/userSessionManager.ts'
      );

      expect(content).toMatch(/findOrCreateUser/);
      expect(content).toMatch(/createDefaultUser/);
      expect(content).toMatch(/os\.userInfo\(\)\.username/);
    });

    it('should not block app startup if user creation fails', () => {
      const content = readSourceFile(
        '../../../src/utils/userSessionManager.ts'
      );

      // Verify graceful failure: sets initialized=true even on error
      expect(content).toMatch(/Don't throw.*allow app to continue/i);
      expect(content).toMatch(/this\.initialized\s*=\s*true/);
    });
  });

  describe('Audit: Privacy settings panel renders collapsible privacy sections', () => {
    it('should render privacy-related collapsible sections', () => {
      const content = readSourceFile(
        '../../../src/renderer/src/components/settings/panels/PrivacySettingsPanel.tsx'
      );

      // The refactored panel uses collapsible sections for privacy sub-panels.
      // Per-integration consent is NOT one of them — it lives on the
      // Integrations tab (IntegrationDetailDialog), which owns both the
      // consent state and the data-access manifest for each integration.
      expect(content).toMatch(/privacy-settings-panel/);
      expect(content).toMatch(/DataStoragePanel/);
      expect(content).toMatch(/TelemetrySettings/);
      expect(content).toMatch(/AuditLogView/);
      expect(content).not.toMatch(/ConsentToggle/);
    });
  });
});
