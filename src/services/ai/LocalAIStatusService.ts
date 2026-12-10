// SPDX-License-Identifier: EUPL-1.2
/**
 * Local AI status read (AD-29, Story 91.2, FR-L18).
 *
 * The ONLY code that probes Ollama (`/api/version`, `/api/tags`,
 * `/api/show`) and the only poller. One read returns one of eight states,
 * evaluated in this order, with the facts behind it:
 *
 *   os_unsupported → below_memory_floor (no network at all) →
 *   not_running / not_installed (`/api/version` fails; install on disk?) →
 *   ollama_outdated → ready (`ai.model` pulled) →
 *   other_model_available (another pulled model with `tools` that fits) →
 *   model_missing.
 *
 * Owned by `AIProviderManager`; capability reporting, the provider's
 * availability and the delete-local-model fallback check derive from it.
 * Every dependency (fetch, file existence, os facts, env, clock) is
 * injectable so tests run against a fake Ollama.
 */

import * as nodeFs from 'node:fs';
import * as nodeOs from 'node:os';
import * as path from 'node:path';
import { logger } from '../../utils/logger';
import {
  LOCAL_AI_MEMORY_FLOOR_GB,
  LOCAL_AI_MIN_DARWIN_MAJOR,
  LOCAL_AI_MIN_WINDOWS_BUILD,
  OLLAMA_ALTERNATIVE_MODEL,
  OLLAMA_BASE_URL,
  OLLAMA_HOST_IGNORED,
  OLLAMA_MAX_SHOW_PROBES,
  OLLAMA_MIN_VERSION,
  OLLAMA_PROBE_TIMEOUT_MS,
  resolveOllamaModel,
} from './ollamaConfig';
import type { OllamaHostIgnored } from './ollamaConfig';

/** The eight FR-L18 states. */
export type LocalAIState =
  | 'os_unsupported'
  | 'below_memory_floor'
  | 'not_installed'
  | 'not_running'
  | 'ollama_outdated'
  | 'model_missing'
  | 'other_model_available'
  | 'ready';

/** One status read (snake_case: main process / IPC payload). */
export interface LocalAIStatus {
  state: LocalAIState;
  /** Model in use when `ready`; the required tag (`ai.model`) otherwise. */
  model: string;
  /** The usable installed model; set only for `other_model_available`. */
  found_model: string | null;
  /** Reported by `/api/version`; null when Ollama did not answer. */
  ollama_version: string | null;
  min_version: string;
  /** Nominal installed memory in GB (`ceil(totalmem / GiB)`). */
  total_memory_gb: number;
  memory_floor_gb: number;
  base_url: string;
  host_override_ignored: OllamaHostIgnored | null;
  /** ISO timestamp of the read. */
  checked_at: string;
}

export type LocalAIStatusListener = (status: LocalAIStatus) => void;

/** Why a model is offered in the Settings picker (Story 91.10). */
export type LocalModelChoiceKind = 'default' | 'alternative' | 'installed';

export interface LocalModelChoice {
  model: string;
  kind: LocalModelChoiceKind;
}

/** `ai:getLocalModelChoices`: the model in use and the models offered. */
export interface LocalModelChoices {
  /** `ai.model`, resolved and normalized (the model in use). */
  current: string;
  /** Default first, then the alternative (16 GB+), then eligible installed. */
  choices: LocalModelChoice[];
}

/** The part of `node:os` the read uses. */
export interface LocalAIOsFacts {
  platform(): string;
  release(): string;
  arch(): string;
  totalmem(): number;
  cpus(): ReadonlyArray<{ model: string }>;
  homedir(): string;
}

export interface LocalAIStatusServiceOptions {
  /** Ollama tag the app is set to use (reads `ai.model` in production). */
  resolveModel?: () => Promise<string>;
  /** Defaults to `globalThis.fetch`, resolved at CALL time (network guard). */
  fetch?: typeof globalThis.fetch;
  /** Defaults to `fs.existsSync`. */
  exists?: (filePath: string) => boolean;
  os?: LocalAIOsFacts;
  env?: Readonly<Record<string, string | undefined>>;
  now?: () => number;
  baseUrl?: string;
  hostOverrideIgnored?: OllamaHostIgnored | null;
  /** Cache lifetime of one read. */
  ttlMs: number;
  /** Background refresh period (the only Ollama poller). */
  refreshIntervalMs: number;
}

const GIB = 1024 ** 3;

interface TagModel {
  name: string;
  size: number;
}

/** A bare tag (no `:`) means `<name>:latest` in Ollama. */
export function normalizeOllamaTag(tag: string): string {
  const trimmed = tag.trim();
  return trimmed.includes(':') ? trimmed : `${trimmed}:latest`;
}

/** Numeric segments of a version, ignoring any `-rc`/build suffix. */
function versionParts(version: string): number[] {
  const core = version.trim().replace(/^v/i, '').split(/[-+]/)[0] ?? '';
  return core.split('.').map((part) => {
    const n = Number.parseInt(part, 10);
    return Number.isFinite(n) ? n : 0;
  });
}

/** True when `version` is at least `minimum` (numeric segment compare). */
export function isVersionAtLeast(version: string, minimum: string): boolean {
  const a = versionParts(version);
  const b = versionParts(minimum);
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y;
  }
  return true;
}

export class LocalAIStatusService {
  private readonly resolveModel: () => Promise<string>;
  private readonly fetchOverride?: typeof globalThis.fetch;
  private readonly exists: (filePath: string) => boolean;
  private readonly os: LocalAIOsFacts;
  private readonly env: Readonly<Record<string, string | undefined>>;
  private readonly now: () => number;
  private readonly baseUrl: string;
  private readonly hostOverrideIgnored: OllamaHostIgnored | null;
  private readonly ttlMs: number;
  private readonly refreshIntervalMs: number;

  private last: LocalAIStatus | null = null;
  private lastReadAt = 0;
  private stale = true;
  private inFlight: Promise<LocalAIStatus> | null = null;
  private readonly listeners = new Set<LocalAIStatusListener>();
  private intervalId: NodeJS.Timeout | null = null;
  /** Bumped by invalidate(); a read only clears `stale` if it is unchanged. */
  private epoch = 0;
  /** Epoch at which the in-flight read started. */
  private inFlightEpoch = 0;

  constructor(options: LocalAIStatusServiceOptions) {
    this.resolveModel =
      options.resolveModel ?? (async () => resolveOllamaModel(undefined));
    this.fetchOverride = options.fetch;
    this.exists = options.exists ?? ((p) => nodeFs.existsSync(p));
    this.os = options.os ?? nodeOs;
    this.env = options.env ?? process.env;
    this.now = options.now ?? Date.now;
    this.baseUrl = options.baseUrl ?? OLLAMA_BASE_URL;
    this.hostOverrideIgnored =
      options.hostOverrideIgnored === undefined
        ? OLLAMA_HOST_IGNORED
        : options.hostOverrideIgnored;
    this.ttlMs = options.ttlMs;
    this.refreshIntervalMs = options.refreshIntervalMs;
  }

  /**
   * The current status. Served from the cache while it is fresh; a stale
   * cache (TTL elapsed or invalidated) triggers one read, shared by every
   * concurrent caller. `recheck` forces a fresh read. Never throws.
   */
  async getStatus(options?: { recheck?: boolean }): Promise<LocalAIStatus> {
    if (this.inFlight) {
      // A read that started before the latest invalidate() is outdated:
      // wait for it, then read again.
      if (this.inFlightEpoch === this.epoch) return this.inFlight;
      return this.inFlight.then(() => this.getStatus(options));
    }
    if (!options?.recheck && this.last && !this.isStale()) return this.last;
    this.inFlightEpoch = this.epoch;
    const read = this.read().finally(() => {
      if (this.inFlight === read) this.inFlight = null;
    });
    this.inFlight = read;
    return read;
  }

  /** The last read without triggering one (null before the first read). */
  getCachedStatus(): LocalAIStatus | null {
    return this.last;
  }

  /**
   * Mark the cache stale (a generation call failed after `ready`): the next
   * `getStatus()` reads again. The last status is kept for the flap guard
   * and change detection.
   */
  invalidate(): void {
    this.stale = true;
    this.epoch++;
  }

  /** Subscribe to state / model / found-model / version changes. Returns unsubscribe. */
  onChange(listener: LocalAIStatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Start the background refresh (the only Ollama interval). Idempotent. */
  start(): void {
    if (this.intervalId) return;
    this.intervalId = setInterval(() => {
      this.getStatus({ recheck: true }).catch(() => undefined);
    }, this.refreshIntervalMs);
    this.intervalId.unref?.();
  }

  /** Stop the background refresh. */
  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private isStale(): boolean {
    return this.stale || this.now() - this.lastReadAt >= this.ttlMs;
  }

  private async read(): Promise<LocalAIStatus> {
    const previous = this.last;
    const startEpoch = this.epoch;
    let status: LocalAIStatus;
    try {
      status = await this.evaluate(previous?.state ?? null);
    } catch (error) {
      // evaluate() catches every probe; this is a last-resort guard.
      logger.warn('[LocalAIStatus] status read failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      status = this.build({
        state: 'not_running',
        model: normalizeOllamaTag(
          previous?.model ?? resolveOllamaModel(undefined)
        ),
        ...this.safeMemoryFacts(),
      });
    }
    this.last = status;
    this.lastReadAt = this.now();
    // An invalidate() during this read keeps the cache stale.
    if (this.epoch === startEpoch) this.stale = false;
    if (
      previous?.state !== status.state ||
      previous.model !== status.model ||
      previous.found_model !== status.found_model ||
      previous.ollama_version !== status.ollama_version
    ) {
      this.emit(status);
    }
    return status;
  }

  private emit(status: LocalAIStatus): void {
    for (const listener of this.listeners) {
      try {
        listener(status);
      } catch (error) {
        logger.warn('[LocalAIStatus] change listener threw', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  private async evaluate(
    previousState: LocalAIState | null
  ): Promise<LocalAIStatus> {
    const model = normalizeOllamaTag(await this.safeResolveModel());
    const memory = this.memoryFacts();
    const base = { model, ...memory };

    if (!this.isOsSupported())
      return this.build({ ...base, state: 'os_unsupported' });
    if (memory.total_memory_gb < memory.memory_floor_gb) {
      return this.build({ ...base, state: 'below_memory_floor' });
    }

    let version = await this.probeVersion();
    if (version === null && previousState === 'ready') {
      // Flap guard: one failed probe right after `ready` is retried once.
      version = await this.probeVersion();
    }
    if (version === null) {
      return this.build({
        ...base,
        state: this.isInstalledOnDisk() ? 'not_running' : 'not_installed',
      });
    }
    const withVersion = { ...base, ollama_version: version };
    if (!isVersionAtLeast(version, OLLAMA_MIN_VERSION)) {
      return this.build({ ...withVersion, state: 'ollama_outdated' });
    }

    const tags = await this.probeTags();
    if (tags === null) {
      // Answered /api/version but not /api/tags: not serving yet.
      return this.build({ ...withVersion, state: 'not_running' });
    }
    if (tags.some((t) => t.name === model)) {
      return this.build({ ...withVersion, state: 'ready' });
    }

    const found = await this.findUsableModel(
      tags.filter((t) => t.name !== model),
      memory.total_memory_gb
    );
    if (found) {
      return this.build({
        ...withVersion,
        state: 'other_model_available',
        found_model: found,
      });
    }
    return this.build({ ...withVersion, state: 'model_missing' });
  }

  private build(fields: {
    state: LocalAIState;
    model: string;
    total_memory_gb: number;
    memory_floor_gb: number;
    ollama_version?: string;
    found_model?: string;
  }): LocalAIStatus {
    return {
      state: fields.state,
      model: fields.model,
      found_model: fields.found_model ?? null,
      ollama_version: fields.ollama_version ?? null,
      min_version: OLLAMA_MIN_VERSION,
      total_memory_gb: fields.total_memory_gb,
      memory_floor_gb: fields.memory_floor_gb,
      base_url: this.baseUrl,
      host_override_ignored: this.hostOverrideIgnored,
      checked_at: new Date(this.now()).toISOString(),
    };
  }

  private async safeResolveModel(): Promise<string> {
    try {
      return await this.resolveModel();
    } catch {
      return resolveOllamaModel(undefined);
    }
  }

  // ── Machine facts ──

  private isOsSupported(): boolean {
    const platform = this.os.platform();
    const release = this.os.release();
    if (platform === 'darwin') {
      const major = Number.parseInt(release.split('.')[0] ?? '', 10);
      return Number.isFinite(major) && major >= LOCAL_AI_MIN_DARWIN_MAJOR;
    }
    if (platform === 'win32') {
      const build = Number.parseInt(release.split('.')[2] ?? '', 10);
      return Number.isFinite(build) && build >= LOCAL_AI_MIN_WINDOWS_BUILD;
    }
    return platform === 'linux';
  }

  private isAppleSilicon(): boolean {
    if (this.os.platform() !== 'darwin') return false;
    // Under Rosetta, arch reports x64 but the CPU model still says "Apple".
    if (this.os.arch() === 'arm64') return true;
    const cpuModel = this.os.cpus()[0]?.model ?? '';
    return cpuModel.includes('Apple');
  }

  /** memoryFacts() that never throws (last-resort fallback only). */
  private safeMemoryFacts(): {
    total_memory_gb: number;
    memory_floor_gb: number;
  } {
    try {
      return this.memoryFacts();
    } catch {
      return {
        total_memory_gb: 0,
        memory_floor_gb: LOCAL_AI_MEMORY_FLOOR_GB.other,
      };
    }
  }

  private memoryFacts(): { total_memory_gb: number; memory_floor_gb: number } {
    return {
      // Reported memory is always at or below installed (firmware and iGPU
      // reservations), so rounding up gives the nominal size: 7.9 GiB → 8.
      total_memory_gb: Math.ceil(this.os.totalmem() / GIB),
      memory_floor_gb: this.isAppleSilicon()
        ? LOCAL_AI_MEMORY_FLOOR_GB.apple_silicon
        : LOCAL_AI_MEMORY_FLOOR_GB.other,
    };
  }

  private installCandidates(): string[] {
    const platform = this.os.platform();
    const isWindows = platform === 'win32';
    const p = isWindows ? path.win32 : path.posix;
    const candidates: string[] = [];
    if (platform === 'darwin') {
      candidates.push(
        '/Applications/Ollama.app',
        p.join(this.os.homedir(), 'Applications', 'Ollama.app'),
        '/usr/local/bin/ollama',
        '/opt/homebrew/bin/ollama'
      );
    } else if (isWindows) {
      const localAppData = this.env['LOCALAPPDATA'];
      if (localAppData) {
        candidates.push(
          p.join(localAppData, 'Programs', 'Ollama', 'ollama.exe')
        );
      }
    } else {
      candidates.push('/usr/local/bin/ollama', '/usr/bin/ollama');
    }
    const pathValue = this.env['PATH'] ?? this.env['Path'] ?? '';
    const binary = isWindows ? 'ollama.exe' : 'ollama';
    for (const entry of pathValue.split(isWindows ? ';' : ':')) {
      // Windows PATH entries may be quoted ("C:\Program Files\Ollama").
      const dir = entry.trim().replace(/^"(.*)"$/, '$1');
      if (dir !== '') candidates.push(p.join(dir, binary));
    }
    return candidates;
  }

  private isInstalledOnDisk(): boolean {
    return this.installCandidates().some((candidate) => {
      try {
        return this.exists(candidate);
      } catch {
        return false;
      }
    });
  }

  // ── Probes (2 s each) ──

  private async request(
    endpoint: string,
    init?: { method: 'POST'; body: string }
  ): Promise<unknown> {
    const doFetch = this.fetchOverride ?? globalThis.fetch;
    try {
      const response = await doFetch(`${this.baseUrl}${endpoint}`, {
        method: init?.method ?? 'GET',
        ...(init
          ? {
              body: init.body,
              headers: { 'content-type': 'application/json' },
            }
          : {}),
        signal: AbortSignal.timeout(OLLAMA_PROBE_TIMEOUT_MS),
      });
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    }
  }

  private async probeVersion(): Promise<string | null> {
    const body = (await this.request('/api/version')) as {
      version?: unknown;
    } | null;
    return typeof body?.version === 'string' ? body.version : null;
  }

  private async probeTags(): Promise<TagModel[] | null> {
    const body = (await this.request('/api/tags')) as {
      models?: unknown;
    } | null;
    if (!body || !Array.isArray(body.models)) return null;
    const models: TagModel[] = [];
    for (const entry of body.models as Array<Record<string, unknown>>) {
      const rawName = entry?.['name'] ?? entry?.['model'];
      if (typeof rawName !== 'string' || rawName.trim() === '') continue;
      const size =
        typeof entry['size'] === 'number' ? entry['size'] : Number.NaN;
      models.push({ name: normalizeOllamaTag(rawName), size });
    }
    return models;
  }

  private async hasToolsCapability(name: string): Promise<boolean> {
    const body = (await this.request('/api/show', {
      method: 'POST',
      body: JSON.stringify({ model: name }),
    })) as { capabilities?: unknown } | null;
    // Older daemons report no capabilities: treat as "no tools".
    return (
      Array.isArray(body?.capabilities) && body.capabilities.includes('tools')
    );
  }

  /**
   * Installed models that fit memory (`size` at most half the nominal
   * memory) and support tool calls, in candidate order: the alternative tag
   * first, then the rest by name. At most {@link OLLAMA_MAX_SHOW_PROBES}
   * parallel `/api/show` calls. The one eligibility rule shared by the status
   * read and the Settings model picker.
   */
  private async usableModels(
    installed: TagModel[],
    totalMemoryGb: number
  ): Promise<string[]> {
    const maxBytes = (totalMemoryGb * GIB) / 2;
    const alternative = normalizeOllamaTag(OLLAMA_ALTERNATIVE_MODEL);
    const fitting = installed
      .filter((m) => Number.isFinite(m.size) && m.size <= maxBytes)
      .sort((a, b) => {
        if (a.name === alternative) return -1;
        if (b.name === alternative) return 1;
        if (a.name < b.name) return -1;
        return a.name > b.name ? 1 : 0;
      })
      .slice(0, OLLAMA_MAX_SHOW_PROBES);
    const withTools = await Promise.all(
      fitting.map((m) => this.hasToolsCapability(m.name))
    );
    return fitting.filter((_m, i) => withTools[i]).map((m) => m.name);
  }

  /** First of {@link usableModels}, or null. */
  private async findUsableModel(
    installed: TagModel[],
    totalMemoryGb: number
  ): Promise<string | null> {
    const usable = await this.usableModels(installed, totalMemoryGb);
    return usable[0] ?? null;
  }

  /**
   * On demand (Settings model picker, Story 91.10): the installed models
   * that pass the same rule as the status read's found model. Tags in
   * `exclude` are skipped before the probe cap. `[]` on an unsupported OS,
   * below the memory floor (no network) or when Ollama does not answer.
   * Leaves the status cache and listeners untouched. Never throws.
   */
  async listUsableModels(exclude: readonly string[] = []): Promise<string[]> {
    try {
      if (!this.isOsSupported()) return [];
      const memory = this.memoryFacts();
      if (memory.total_memory_gb < memory.memory_floor_gb) return [];
      const tags = await this.probeTags();
      if (tags === null) return [];
      const skip = new Set(exclude.map(normalizeOllamaTag));
      return await this.usableModels(
        tags.filter((t) => !skip.has(t.name)),
        memory.total_memory_gb
      );
    } catch (error) {
      logger.warn('[LocalAIStatus] model listing failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }
  }
}
