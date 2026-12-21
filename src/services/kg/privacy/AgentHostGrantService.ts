// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3 (AD-25): the single writer of per-host grants.
 *
 * Owns both halves of an Assistant Host's grant: the `agent_host_grants` row
 * (per-tool mode, merge line, redacted fields, Summaries Only) and, through
 * `ConsentService`'s host methods, the host's `Consent` lifecycle. Nothing
 * else writes either (pinned by
 * `tests/unit/architecture/agent-host-grants-single-writer.test.ts`). Its
 * callers are the privacy handlers, the ledger gate (`ensurePendingGrant`
 * only), the settings handler (`enableLegacyOnAgentAccess` only) and the
 * assistant connect handler (`connectHost`, Story 92.5, and `revokeHost`,
 * Story 92.8). There is no upgrade path (green field, 2026-11-20).
 *
 * Every write notifies its change listeners after it committed, so the
 * ledger gate's cache is cleared and the next call reads the new grant.
 *
 * Story 71.4: {@link AgentHostGrantService.listGrants} feeds the settings
 * host matrix, and a revoke on a pending host records a revoked Consent
 * (Ignore = revoke) instead of doing nothing.
 */
import { z } from 'zod';
import { logger } from '../../../utils/logger';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { AgentHostGrantRepository } from '../../../repositories/AgentHostGrantRepository';
import type { AgentHostGrantRow } from '../../../repositories/AgentHostGrantRepository.types';
import {
  ASSISTANT_HOST_IDS,
  LEGACY_UNNAMED_HOST_ID,
  isAssistantHostId,
  type AssistantHostId,
} from '../../../shared/agentSurface/agentSurfaceTypes';
import {
  DEFAULT_REDACTED_FIELDS,
  MERGE_MODES,
  REDACTION_FIELDS,
  isToolModeForClass,
  parseRedactionSettings,
  resolveToolMode,
  type RedactionField,
  type AgentHostState,
  type AgentMergeMode,
  type AgentToolClassName,
  type AgentToolClassRef,
} from '../../../shared/agentSurface/agentHostGrant';
import type { AuditLogService } from './AuditLogService';
import type { ConsentService } from './ConsentService';
import type { ConsentAuditAction } from './consentAuditMetadata';
import {
  loadAgentHostGrantState,
  type AgentHostGrantSnapshot,
} from './agentHostGrantState';

/** One tool's resolved mode on the bridge: an array item, never a map key. */
export interface AgentHostToolModeView {
  tool: string;
  mode: string;
  tool_class: AgentToolClassName;
}

/** The grant as the privacy bridge carries it (71.3 and 71.4). */
export interface AgentHostGrantView {
  host_id: AssistantHostId;
  state: AgentHostState;
  display_name: string | null;
  tool_modes: AgentHostToolModeView[];
  merge_mode: AgentMergeMode;
  redacted_fields: RedactionField[];
  summaries_only: boolean;
}

/** Input of {@link AgentHostGrantService.updateGrant}. */
export const UpdateAgentHostGrantSchema = z
  .object({
    host_id: z.enum(ASSISTANT_HOST_IDS),
    tool_modes: z
      .array(z.object({ tool: z.string(), mode: z.string() }).strict())
      .max(200)
      .optional(),
    merge_mode: z.enum(MERGE_MODES).optional(),
    // Story 72.4: only the closed redaction vocabulary.
    redacted_fields: z
      .array(z.enum(REDACTION_FIELDS))
      .max(REDACTION_FIELDS.length)
      .refine((fields) => new Set(fields).size === fields.length, {
        message: 'Each redaction kind may appear once',
      })
      .optional(),
    summaries_only: z.boolean().optional(),
  })
  .strict();

export type UpdateAgentHostGrantInput = z.infer<
  typeof UpdateAgentHostGrantSchema
>;

/** What {@link AgentHostGrantService.enableLegacyOnAgentAccess} did. */
export type LegacyGrantOutcome = 'created' | 'exists';

/**
 * What {@link AgentHostGrantService.connectHost} did (Story 92.5):
 * `created` (no row or a pending one: granted), `kept` (already enabled:
 * nothing written), `renewed` (revoked: reset to the defaults and granted).
 */
export type ConnectHostOutcome = 'created' | 'kept' | 'renewed';

export type AgentHostGrantChangeListener = (hostId: AssistantHostId) => void;

export interface AgentHostGrantServiceOptions {
  repository: AgentHostGrantRepository;
  consentService: ConsentService;
  /** Audits `updateGrant`; the lifecycle writes audit through ConsentService. */
  auditLogService: AuditLogService | null;
  /** Every catalog tool with its class (the catalog, injected). */
  tools: readonly AgentToolClassRef[];
  now?: () => string;
}

export class AgentHostGrantService {
  private readonly listeners = new Set<AgentHostGrantChangeListener>();
  private readonly classByTool: ReadonlyMap<string, AgentToolClassName>;
  private readonly now: () => string;

  constructor(private readonly options: AgentHostGrantServiceOptions) {
    this.classByTool = new Map(
      options.tools.map((tool) => [tool.name, tool.class])
    );
    this.now = options.now ?? (() => new Date().toISOString());
  }

  /** Subscribe to committed grant changes. Returns the unsubscribe. */
  onChange(listener: AgentHostGrantChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** A host's state and row. Throws when it cannot be read (fail closed). */
  loadState(hostId: AssistantHostId): Promise<AgentHostGrantSnapshot> {
    return loadAgentHostGrantState(
      {
        getRow: (id) => this.options.repository.get(id),
        getHostConsent: (id) => this.options.consentService.getHostConsent(id),
      },
      hostId
    );
  }

  /** The grant of `hostId` in its bridge shape (state `none` when no row). */
  async getGrant(
    hostId: AssistantHostId
  ): Promise<ServiceResult<AgentHostGrantView>> {
    return safeExecute(
      async () => this.toView(hostId, await this.loadState(hostId)),
      {
        service: 'AgentHostGrantService',
        operation: 'getGrant',
      }
    );
  }

  /**
   * Every known host (Story 71.4): each `agent_host_grants` row whose
   * `host_id` is an {@link AssistantHostId}, in the bridge shape, ordered by
   * `host_id`. Read-only. Fails (rather than dropping a row) when a host's
   * state cannot be read.
   */
  async listGrants(): Promise<ServiceResult<AgentHostGrantView[]>> {
    return safeExecute(
      async () => {
        const views: AgentHostGrantView[] = [];
        for (const row of this.options.repository.list()) {
          const hostId = row.host_id;
          if (!isAssistantHostId(hostId)) continue;
          views.push(this.toView(hostId, await this.loadState(hostId)));
        }
        return views;
      },
      { service: 'AgentHostGrantService', operation: 'listGrants' }
    );
  }

  /**
   * Enable a host: create its row with the enabled-host defaults when it has
   * none (an existing row keeps its configuration), then grant its Consent,
   * in one transaction.
   */
  async enableHost(
    hostId: AssistantHostId
  ): Promise<ServiceResult<AgentHostGrantView>> {
    const granted = await this.options.consentService.grantHostConsent(hostId, {
      prepare: () => this.insertDefaultRow(hostId),
    });
    if (!granted.success) return { success: false, error: granted.error };
    this.notify(hostId);
    return this.getGrant(hostId);
  }

  /**
   * Revoke a host: its next call is refused `CONSENT_REVOKED`. A pending
   * host (a row, no Consent) gets a revoked Consent recorded and audited, so
   * it moves to `revoked` (Story 71.4: Ignore = revoke). A host without a row
   * is refused: there is nothing to revoke.
   */
  async revokeHost(
    hostId: AssistantHostId
  ): Promise<ServiceResult<AgentHostGrantView>> {
    let row: AgentHostGrantRow | null;
    try {
      row = this.options.repository.get(hostId);
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    if (!row) {
      return { success: false, error: 'Unknown host', code: 'NOT_FOUND' };
    }
    const revoked = await this.options.consentService.revokeHostConsent(hostId);
    if (!revoked.success) return { success: false, error: revoked.error };
    this.notify(hostId);
    return this.getGrant(hostId);
  }

  /**
   * Change a host's configuration (tool modes, merge line, redacted fields,
   * Summaries Only). Given tool modes are merged into the stored ones; each
   * tool must be in the catalog and each mode valid for its class. `direct`
   * is refused until Story 79.2. The row and a `consent_change` audit commit
   * together. A host without a row is refused.
   */
  async updateGrant(
    input: unknown
  ): Promise<ServiceResult<AgentHostGrantView>> {
    const parsed = UpdateAgentHostGrantSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: 'Invalid grant update',
        code: 'VALIDATION_ERROR',
      };
    }
    const update = parsed.data;
    const invalid = this.invalidToolModes(update.tool_modes ?? []);
    if (invalid) {
      return { success: false, error: invalid, code: 'VALIDATION_ERROR' };
    }
    const written = await safeExecute(
      () =>
        this.options.consentService.runHostGrantWrite(update.host_id, () =>
          this.writeUpdate(update)
        ),
      { service: 'AgentHostGrantService', operation: 'updateGrant' }
    );
    if (!written.success) return { success: false, error: written.error };
    if (!written.data) {
      return { success: false, error: 'Unknown host', code: 'NOT_FOUND' };
    }
    this.notify(update.host_id);
    return this.getGrant(update.host_id);
  }

  /**
   * The ledger gate's first call from an unknown host: record a disabled
   * pending grant. Never touches an existing row. Throws on a failed write.
   */
  ensurePendingGrant(hostId: AssistantHostId): Promise<void> {
    return new Promise((resolve) => {
      if (this.insertDefaultRow(hostId)) this.notify(hostId);
      resolve();
    });
  }

  /**
   * Agent access was turned on (decision A): when no `legacy-unnamed` row
   * exists, create that grant, enabled, with the enabled-host defaults
   * (`remove-relation` off) and no display name, audited `consent_change`.
   * It is the only creator of that grant. An existing row, whatever its
   * state, is never touched.
   */
  async enableLegacyOnAgentAccess(): Promise<
    ServiceResult<LegacyGrantOutcome>
  > {
    const host = LEGACY_UNNAMED_HOST_ID;
    let existing: AgentHostGrantRow | null;
    try {
      existing = this.options.repository.get(host);
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    if (existing) return { success: true, data: 'exists' };

    const insert = { created: false };
    const granted = await this.options.consentService.grantHostConsent(host, {
      prepare: () => {
        insert.created = this.insertDefaultRow(host);
        // A row that appeared since the check above is not ours to enable.
        if (!insert.created) {
          throw new Error('legacy-unnamed grant already exists');
        }
      },
    });
    if (!granted.success) {
      if (!insert.created) {
        try {
          if (this.options.repository.get(host)) {
            return { success: true, data: 'exists' };
          }
        } catch {
          // fall through to the failure
        }
      }
      return { success: false, error: granted.error };
    }
    this.notify(host);
    return { success: true, data: 'created' };
  }

  /**
   * The guided connect (Story 92.5, AD-30): grant `hostId` its default
   * rights in one confirmation.
   *
   * - no row, or a pending one → the default row is inserted when missing (a
   *   pending row is kept as it is, like Settings Enable) and the Consent is
   *   granted → `created`;
   * - enabled → nothing is written or audited, the row's settings stay →
   *   `kept`;
   * - revoked → the row is reset to the enabled-host defaults and the
   *   Consent granted again → `renewed`.
   *
   * The insert or reset runs in `grantHostConsent`'s `prepare`, so the row
   * and the Consent commit or roll back together. `prepare` refuses when a
   * row appeared since the read (`none`) or the row vanished (`pending`,
   * `revoked`); it does not re-check the row's state. Never creates the
   * `legacy-unnamed` grant.
   */
  async connectHost(
    hostId: AssistantHostId
  ): Promise<ServiceResult<ConnectHostOutcome>> {
    let state: AgentHostState;
    try {
      state = (await this.loadState(hostId)).state;
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    if (state === 'enabled') return { success: true, data: 'kept' };

    const branch = state;
    const granted = await this.options.consentService.grantHostConsent(hostId, {
      prepare: () => this.prepareConnect(hostId, branch),
    });
    if (!granted.success) return { success: false, error: granted.error };
    this.notify(hostId);
    return {
      success: true,
      data: branch === 'revoked' ? 'renewed' : 'created',
    };
  }

  // ── internals ─────────────────────────────────────────────────────────────

  /**
   * `connectHost`'s row step, inside the grant transaction (synchronous: the
   * grant does not await it). Throws, rolling back, when a row appeared
   * (`none`) or the row vanished (`pending`, `revoked`) since the read.
   */
  private prepareConnect(
    hostId: AssistantHostId,
    branch: Exclude<AgentHostState, 'enabled'>
  ): void {
    if (branch === 'none') {
      if (!this.insertDefaultRow(hostId)) {
        throw new Error(`Agent host ${hostId} changed while connecting`);
      }
      return;
    }
    const row = this.options.repository.get(hostId);
    if (!row) throw new Error(`Agent host ${hostId} changed while connecting`);
    if (branch === 'pending') return;
    // Revoked: the fresh grant takes the enabled-host defaults.
    this.options.repository.upsert({
      ...this.defaultRowValues(hostId),
      created_at: row.created_at,
      updated_at: this.now(),
    });
  }

  /**
   * The enabled-host defaults for `hostId`: no stored modes (each tool takes
   * its default, so `remove-relation` resolves `off`), merge line off, the
   * default redacted fields, Summaries Only off, no display name (71.4 labels
   * hosts from i18n keys).
   */
  private defaultRowValues(hostId: AssistantHostId) {
    return {
      host_id: hostId,
      display_name: null,
      tool_modes: {},
      merge_mode: 'off' as const,
      redacted_fields: [...DEFAULT_REDACTED_FIELDS],
      summaries_only: false,
    };
  }

  /** Insert the enabled-host defaults for `hostId` unless it has a row. */
  private insertDefaultRow(hostId: AssistantHostId): boolean {
    return this.options.repository.insertPending({
      ...this.defaultRowValues(hostId),
      now: this.now(),
    });
  }

  private invalidToolModes(
    modes: readonly { tool: string; mode: string }[]
  ): string | null {
    for (const { tool, mode } of modes) {
      const toolClass = this.classByTool.get(tool);
      if (!toolClass) return 'Unknown tool in grant update';
      if (!isToolModeForClass(mode, toolClass)) {
        return 'Invalid mode for this tool';
      }
      if (mode === 'direct') return 'Direct mode is not available yet';
    }
    return null;
  }

  /** Row + audit; runs inside `runHostGrantWrite`. False when no row. */
  private async writeUpdate(
    update: UpdateAgentHostGrantInput
  ): Promise<boolean> {
    const row = this.options.repository.get(update.host_id);
    if (!row) return false;
    const toolModes = { ...row.tool_modes };
    for (const { tool, mode } of update.tool_modes ?? []) {
      toolModes[tool] = mode;
    }
    // A malformed stored value is rewritten as what it resolves to (72.4,
    // D7: default kinds / Summaries Only on), so the effective settings of
    // the columns this update leaves alone never widen.
    // The audit names each column repaired this way.
    const stored = parseRedactionSettings(row);
    const repaired = stored.malformed.filter(
      (column) => update[column] === undefined
    );
    this.options.repository.upsert({
      ...row,
      tool_modes: toolModes,
      merge_mode: update.merge_mode ?? row.merge_mode,
      // Stored in vocabulary order.
      redacted_fields: update.redacted_fields
        ? REDACTION_FIELDS.filter((field) =>
            update.redacted_fields?.includes(field)
          )
        : stored.redacted_fields,
      summaries_only: update.summaries_only ?? stored.summaries_only,
      updated_at: this.now(),
    });
    await this.auditUpdate(update, repaired);
    return true;
  }

  /**
   * A PII-free `consent_change`: tool names, modes and flags only, plus the
   * malformed columns this write repaired (72.4, D7), by name.
   */
  private async auditUpdate(
    update: UpdateAgentHostGrantInput,
    repaired: readonly string[]
  ): Promise<void> {
    const audit = this.options.auditLogService;
    if (!audit) throw new Error('AuditLogService is unavailable');
    const { host_id: hostId, ...changes } = update;
    const result = await audit.logEvent(
      'consent_change',
      `Assistant host grant updated for ${hostId}`,
      {
        integration: 'agent_host',
        processed_locally: true,
        metadata_json: JSON.stringify({
          // The consent audit decoder reads this action (Story 71.4).
          action: 'update' satisfies ConsentAuditAction,
          host_id: hostId,
          ...changes,
          ...(repaired.length > 0 ? { repaired } : {}),
        }),
      }
    );
    if (result?.success !== true) {
      throw new Error(
        `Failed to audit the grant update: ${result?.error ?? 'unknown'}`
      );
    }
  }

  private toView(
    hostId: AssistantHostId,
    snapshot: AgentHostGrantSnapshot
  ): AgentHostGrantView {
    const row = snapshot.row;
    const stored = row?.tool_modes ?? {};
    // Story 72.4 (D7): a malformed stored value shows as what it resolves to.
    const redaction = row
      ? parseRedactionSettings(row)
      : {
          redacted_fields: [...DEFAULT_REDACTED_FIELDS],
          summaries_only: false,
        };
    return {
      host_id: hostId,
      state: snapshot.state,
      display_name: row?.display_name ?? null,
      tool_modes: this.options.tools.map((tool) => ({
        tool: tool.name,
        mode: resolveToolMode(stored, tool.name, tool.class),
        tool_class: tool.class,
      })),
      merge_mode: row?.merge_mode ?? 'off',
      redacted_fields: redaction.redacted_fields,
      summaries_only: redaction.summaries_only,
    };
  }

  private notify(hostId: AssistantHostId): void {
    for (const listener of this.listeners) {
      try {
        listener(hostId);
      } catch (error) {
        logger.warn('Agent host grant listener failed', {
          error: error instanceof Error ? error.name : typeof error,
        });
      }
    }
  }
}
