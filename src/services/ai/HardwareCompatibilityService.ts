// SPDX-License-Identifier: EUPL-1.2
/**
 * Hardware Compatibility Service
 * Detects hardware capabilities and produces a verdict for local LLM feasibility.
 *
 * Detection strategy (from spike findings):
 * - Main process: os.totalmem(), os.arch(), os.cpus(), os.platform()
 * - Main process: app.getGPUInfo('complete') for GPU vendor/device
 * - Verdict logic based on industry thresholds (LM Studio, Ollama, Jan.ai patterns)
 */

import os from 'node:os';
import { logger } from '../../utils/logger';

// ===== Types =====

export type HardwareVerdict =
  | 'local-capable'
  | 'ollama-recommended'
  | 'ai-limited';

export interface GpuInfo {
  available: boolean;
  vendor: string | null;
  device: string | null;
  is_discrete: boolean;
}

export interface HardwareProfile {
  total_ram_gb: number;
  cpu_arch: string;
  cpu_model: string;
  cpu_cores: number;
  platform: string;
  is_apple_silicon: boolean;
  gpu: GpuInfo | null;
  verdict: HardwareVerdict;
  verdict_reason: string;
  checked_at: string;
}

// ===== Constants =====

const RAM_LOCAL_CAPABLE_GB = 8;
/**
 * Tolerance for "nominal 8 GB" systems. `os.totalmem()` on a machine with
 * 8 GB physical RAM typically reports ~7.5–7.9 GB (firmware/iGPU reservation),
 * so we accept anything ≥ 7.5 GB as meeting the 8 GB class gate to avoid
 * downgrading real 8 GB machines to `ollama-recommended`.
 */
const RAM_LOCAL_CAPABLE_GATE_GB = 7.5;
const RAM_OLLAMA_MINIMUM_GB = 4;
const GPU_DETECTION_TIMEOUT_MS = 3000;

/**
 * Patterns for integrated GPU detection.
 * Intel UHD/Iris, AMD Radeon (non-RX/Pro) are integrated GPUs.
 * See LM Studio iGPU bug #1040 — shared memory must not be treated as VRAM.
 */
const IGPU_PATTERNS = [
  /\bintel\b.*\b(uhd|iris|hd graphics)\b/i,
  /\bintel\b.*\bintegrated\b/i,
  /\bamd radeon graphics\b/i, // AMD APU iGPU (no "RX" or "Pro")
  /\bamd radeon\(tm\) graphics\b/i,
];

const DISCRETE_GPU_PATTERNS = [
  /\bnvidia\b.*\b(geforce|quadro|tesla|rtx|gtx)\b/i,
  /\bamd\b.*\b(radeon rx|radeon pro|radeon vii)\b/i,
  /\bamd\b.*\bnavi\b/i,
  // Intel Arc discrete GPUs (A380/A580/A750/A770, Pro variants).
  // Distinct from Intel UHD/Iris iGPUs which are matched by IGPU_PATTERNS.
  /\bintel\b.*\barc\b.*\b(a\d{3}|pro)\b/i,
];

// ===== Service =====

export class HardwareCompatibilityService {
  private getGpuInfoFn: (() => Promise<any>) | null;

  constructor(options?: { getGpuInfoFn?: () => Promise<any> }) {
    this.getGpuInfoFn = options?.getGpuInfoFn ?? null;
  }

  /**
   * Run full hardware compatibility assessment.
   * Returns a structured HardwareProfile with verdict.
   */
  async assessCompatibility(): Promise<HardwareProfile> {
    const total_ram_gb = this.detectRam();
    const cpu_arch = os.arch();
    const cpu_model = this.detectCpuModel();
    const cpu_cores = os.cpus().length;
    const platform = os.platform();
    const is_apple_silicon = cpu_arch === 'arm64' && platform === 'darwin';

    let gpu: GpuInfo | null = null;
    try {
      gpu = await this.detectGpu();
    } catch (error) {
      logger.warn('GPU detection failed, continuing with CPU-only assessment', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const { verdict, verdict_reason } = this.computeVerdict({
      total_ram_gb,
      is_apple_silicon,
      gpu,
    });

    return {
      total_ram_gb,
      cpu_arch,
      cpu_model,
      cpu_cores,
      platform,
      is_apple_silicon,
      gpu,
      verdict,
      verdict_reason,
      checked_at: new Date().toISOString(),
    };
  }

  /**
   * Detect total system RAM in GB.
   */
  private detectRam(): number {
    const bytes = os.totalmem();
    return Math.round((bytes / (1024 * 1024 * 1024)) * 10) / 10;
  }

  /**
   * Detect CPU model string.
   */
  private detectCpuModel(): string {
    const cpus = os.cpus();
    return cpus.length > 0 ? cpus[0].model : 'Unknown';
  }

  /**
   * Detect GPU via app.getGPUInfo('complete') with timeout.
   * Wrapped in a timeout to prevent hanging on unsupported configs
   * (following Ollama's 5s CUDA init crash-protection pattern, we use 3s).
   */
  private async detectGpu(): Promise<GpuInfo | null> {
    if (!this.getGpuInfoFn) {
      return null;
    }

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const gpuData = await Promise.race([
        this.getGpuInfoFn(),
        new Promise<null>((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error('GPU detection timed out')),
            GPU_DETECTION_TIMEOUT_MS
          );
        }),
      ]);

      if (!gpuData) {
        return null;
      }

      return this.parseGpuInfo(gpuData);
    } catch (error) {
      logger.debug('GPU detection error', {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    } finally {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
    }
  }

  /**
   * Select the best active GPU device from the device array.
   * Filters out software renderers (vendor_id 0), prefers active devices.
   */
  private selectActiveDevice(devices: any[]): any {
    const isReal = (d: any) =>
      typeof d.vendor_id === 'number' && d.vendor_id !== 0;
    return (
      devices.find((d: any) => isReal(d) && d.active) ??
      devices.find((d: any) => isReal(d)) ??
      devices[0]
    );
  }

  /**
   * Extract auxiliary GPU description from Electron GPU info.
   */
  private extractAuxDescription(gpuData: any): string {
    return (
      gpuData?.auxAttributes?.glRenderer ??
      gpuData?.auxAttributes?.glVendor ??
      ''
    );
  }

  /**
   * Parse raw GPU info from Electron's app.getGPUInfo('complete').
   */
  private parseGpuInfo(gpuData: any): GpuInfo {
    const devices: any[] = gpuData?.gpuDevice ?? [];

    if (devices.length === 0) {
      return {
        available: false,
        vendor: null,
        device: null,
        is_discrete: false,
      };
    }

    const activeDevice = this.selectActiveDevice(devices);
    const vendor: string | null = activeDevice?.driver_vendor ?? null;
    const device: string | null = activeDevice?.driver_version
      ? `${vendor ?? ''} ${activeDevice.driver_version}`.trim()
      : null;

    const auxGpuDesc = this.extractAuxDescription(gpuData);
    const descriptiveString = [vendor, device, auxGpuDesc]
      .filter(Boolean)
      .join(' ');

    return {
      available: true,
      vendor: vendor ?? (auxGpuDesc || null),
      device: auxGpuDesc || device || null,
      is_discrete: this.classifyGpu(descriptiveString),
    };
  }

  /**
   * Classify GPU as discrete or integrated based on vendor/device strings.
   * Avoids LM Studio's iGPU shared memory double-counting bug.
   */
  private classifyGpu(descriptiveString: string): boolean {
    if (!descriptiveString) return false;

    // Check discrete patterns first (more specific)
    for (const pattern of DISCRETE_GPU_PATTERNS) {
      if (pattern.test(descriptiveString)) return true;
    }

    // Check iGPU patterns (these override any ambiguous match)
    for (const pattern of IGPU_PATTERNS) {
      if (pattern.test(descriptiveString)) return false;
    }

    // Unknown GPU — conservatively treat as not discrete
    return false;
  }

  /**
   * Compute verdict based on detected hardware.
   *
   * Thresholds (aligned with LM Studio/Ollama minimums for Gemma 3 1B IT q4):
   * - local-capable: ≥8 GB RAM AND (Apple Silicon OR discrete GPU)
   * - ollama-recommended: ≥4 GB RAM but fails local-capable test
   * - ai-limited: <4 GB RAM
   */
  private computeVerdict(params: {
    total_ram_gb: number;
    is_apple_silicon: boolean;
    gpu: GpuInfo | null;
  }): { verdict: HardwareVerdict; verdict_reason: string } {
    const { total_ram_gb, is_apple_silicon, gpu } = params;

    // ai-limited: <4 GB RAM
    if (total_ram_gb < RAM_OLLAMA_MINIMUM_GB) {
      return {
        verdict: 'ai-limited',
        verdict_reason: `System has ${total_ram_gb} GB RAM, below the ${RAM_OLLAMA_MINIMUM_GB} GB minimum for local LLM inference.`,
      };
    }

    // local-capable: ≥8 GB RAM (tolerant gate at 7.5 GB for nominal-8 GB
    // machines whose os.totalmem reports ~7.7 GB) AND (Apple Silicon OR discrete GPU)
    if (total_ram_gb >= RAM_LOCAL_CAPABLE_GATE_GB) {
      if (is_apple_silicon) {
        return {
          verdict: 'local-capable',
          verdict_reason: `Apple Silicon with ${total_ram_gb} GB unified memory — optimal for local Transformers.js inference.`,
        };
      }

      if (gpu?.available && gpu.is_discrete) {
        return {
          verdict: 'local-capable',
          verdict_reason: `${total_ram_gb} GB RAM with discrete GPU (${gpu.device ?? gpu.vendor ?? 'detected'}) — suitable for WebGPU-accelerated inference.`,
        };
      }
    }

    // ollama-recommended: ≥4 GB RAM but fails local-capable test
    const reasons: string[] = [];
    if (total_ram_gb < RAM_LOCAL_CAPABLE_GATE_GB) {
      reasons.push(
        `${total_ram_gb} GB RAM (${RAM_LOCAL_CAPABLE_GB} GB recommended for in-process inference)`
      );
    }
    if (!is_apple_silicon && !(gpu?.available && gpu.is_discrete)) {
      reasons.push('no Apple Silicon or discrete GPU detected');
    }

    return {
      verdict: 'ollama-recommended',
      verdict_reason: `Ollama recommended: ${reasons.join('; ')}. Ollama provides native GPU acceleration for better performance.`,
    };
  }
}
