// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3 helpers for the headless MCP integration tests: the headless
 * server is the `legacy-unnamed` host, so a test that expects tools to run
 * seeds that host's grant (as the app would when agent access is turned on)
 * and builds the real headless host gate over the headless services.
 */
import type { SharedServices } from '../../../src/core/composition/types';
import { AuditLogService } from '../../../src/services/kg/privacy/AuditLogService';
import { ConsentService } from '../../../src/services/kg/privacy/ConsentService';
import { AgentHostGrantService } from '../../../src/services/kg/privacy/AgentHostGrantService';
import { AGENT_CATALOG } from '../../../src/mcp/catalog';
import { createHeadlessHostGateFromServices } from '../../../src/mcp/hostGrantGate';
import type { ServiceContainer } from '../../../src/mcp/types';

interface WriterParts {
  db: unknown;
  repositoryManager: SharedServices['infrastructure']['repositoryManager'];
  entityService: unknown;
}

function partsOf(source: SharedServices | ServiceContainer): WriterParts {
  return 'infrastructure' in source
    ? {
        db: source.infrastructure.db,
        repositoryManager: source.infrastructure.repositoryManager,
        entityService: source.kgCore.entityService,
      }
    : {
        db: source.db,
        repositoryManager: source.repositoryManager,
        entityService: source.entityService,
      };
}

/** A writer's AgentHostGrantService (a seeding registry or a writable headless). */
export function grantServiceFor(
  source: SharedServices | ServiceContainer
): AgentHostGrantService {
  const { db, repositoryManager } = partsOf(source);
  const entityService = partsOf(source).entityService as any;
  const auditLogService = new AuditLogService(db as any, entityService);
  return new AgentHostGrantService({
    repository: repositoryManager.getAgentHostGrantRepository(),
    consentService: new ConsentService(
      db as any,
      entityService,
      auditLogService
    ),
    auditLogService,
    tools: AGENT_CATALOG.map((e) => ({ name: e.name, class: e.class })),
  });
}

/**
 * Agent access turned on in the app: the legacy grant with its defaults.
 * `redaction` then changes its Story 72.4 settings through the audited
 * writer, as the 71.4 host matrix would (e.g. `{ redacted_fields: [] }` for
 * a test that pins a tool's full payload).
 */
export async function seedLegacyGrant(
  source: SharedServices | ServiceContainer,
  redaction?: {
    redacted_fields?: ('email' | 'phone' | 'notes' | 'observations')[];
    summaries_only?: boolean;
  }
): Promise<void> {
  const grants = grantServiceFor(source);
  const result = await grants.enableLegacyOnAgentAccess();
  if (!result.success) {
    throw new Error(`legacy grant not seeded: ${result.error}`);
  }
  if (redaction) {
    const updated = await grants.updateGrant({
      host_id: 'legacy-unnamed',
      ...redaction,
    });
    if (!updated.success) {
      throw new Error(`legacy grant not updated: ${updated.error}`);
    }
  }
}

/** The headless host gate exactly as `src/mcp/headlessServer.ts` builds it. */
export function headlessGate(services: ServiceContainer) {
  return createHeadlessHostGateFromServices({
    consentService: services.consentService,
    agentHostGrantRepository: {
      get: (hostId) =>
        services.repositoryManager.getAgentHostGrantRepository().get(hostId),
    },
  });
}
