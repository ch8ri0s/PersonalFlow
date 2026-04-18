import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  HardwareCompatibilityService,
  type HardwareProfile,
  type HardwareVerdict,
} from '../../../../src/services/ai/HardwareCompatibilityService';

// Mock os module
vi.mock('os', () => ({
  default: {
    totalmem: vi.fn(),
    arch: vi.fn(),
    platform: vi.fn(),
    cpus: vi.fn(),
  },
  totalmem: vi.fn(),
  arch: vi.fn(),
  platform: vi.fn(),
  cpus: vi.fn(),
}));

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import os from 'os';

// ===== Helpers =====

function setupOsMocks(config: {
  totalRamGb: number;
  arch?: string;
  platform?: string;
  cpuModel?: string;
  cpuCores?: number;
}) {
  const {
    totalRamGb,
    arch = 'x64',
    platform = 'darwin',
    cpuModel = 'Intel Core i7',
    cpuCores = 8,
  } = config;

  vi.mocked(os.totalmem).mockReturnValue(totalRamGb * 1024 * 1024 * 1024);
  vi.mocked(os.arch).mockReturnValue(arch);
  vi.mocked(os.platform).mockReturnValue(platform as NodeJS.Platform);
  vi.mocked(os.cpus).mockReturnValue(
    Array(cpuCores).fill({
      model: cpuModel,
      speed: 2400,
      times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 },
    })
  );
}

function createGpuInfoResponse(options?: {
  vendorId?: number;
  driverVendor?: string;
  driverVersion?: string;
  glRenderer?: string;
  active?: boolean;
}) {
  const {
    vendorId = 4318, // NVIDIA
    driverVendor = 'NVIDIA',
    driverVersion = '535.129.03',
    glRenderer = 'NVIDIA GeForce RTX 3080',
    active = true,
  } = options ?? {};

  return {
    gpuDevice: [
      {
        vendor_id: vendorId,
        device_id: 8710,
        active,
        driver_vendor: driverVendor,
        driver_version: driverVersion,
      },
    ],
    auxAttributes: {
      glRenderer,
      glVendor: driverVendor,
    },
  };
}

// ===== Tests =====

describe('HardwareCompatibilityService', () => {
  let service: HardwareCompatibilityService;
  let mockGetGpuInfo: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetGpuInfo = vi.fn();
    service = new HardwareCompatibilityService({
      getGpuInfoFn: mockGetGpuInfo,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('assessCompatibility', () => {
    it('returns a complete HardwareProfile', async () => {
      setupOsMocks({
        totalRamGb: 16,
        arch: 'arm64',
        platform: 'darwin',
        cpuModel: 'Apple M2',
      });
      mockGetGpuInfo.mockResolvedValue(null);

      const profile = await service.assessCompatibility();

      expect(profile).toMatchObject({
        total_ram_gb: expect.any(Number),
        cpu_arch: 'arm64',
        cpu_model: 'Apple M2',
        cpu_cores: 8,
        platform: 'darwin',
        is_apple_silicon: true,
        verdict: expect.any(String),
        verdict_reason: expect.any(String),
        checked_at: expect.any(String),
      });
    });

    it('handles GPU detection failure gracefully', async () => {
      setupOsMocks({ totalRamGb: 16, arch: 'arm64', platform: 'darwin' });
      mockGetGpuInfo.mockRejectedValue(new Error('GPU crashed'));

      const profile = await service.assessCompatibility();

      // Should still return a profile with null gpu
      expect(profile.gpu).toBeNull();
      expect(profile.verdict).toBe('local-capable'); // Apple Silicon 16GB
    });
  });

  describe('verdict logic', () => {
    describe('local-capable', () => {
      it('Apple Silicon 8GB → local-capable', async () => {
        setupOsMocks({
          totalRamGb: 8,
          arch: 'arm64',
          platform: 'darwin',
          cpuModel: 'Apple M1',
        });
        mockGetGpuInfo.mockResolvedValue(null);

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('local-capable');
        expect(profile.is_apple_silicon).toBe(true);
        expect(profile.verdict_reason).toContain('Apple Silicon');
      });

      it('Apple Silicon 16GB → local-capable', async () => {
        setupOsMocks({
          totalRamGb: 16,
          arch: 'arm64',
          platform: 'darwin',
          cpuModel: 'Apple M2 Pro',
        });
        mockGetGpuInfo.mockResolvedValue(null);

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('local-capable');
      });

      it('Intel 16GB with discrete NVIDIA GPU → local-capable', async () => {
        setupOsMocks({
          totalRamGb: 16,
          arch: 'x64',
          platform: 'win32',
          cpuModel: 'Intel Core i9-13900K',
        });
        mockGetGpuInfo.mockResolvedValue(
          createGpuInfoResponse({
            driverVendor: 'NVIDIA',
            glRenderer: 'NVIDIA GeForce RTX 4090',
          })
        );

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('local-capable');
        expect(profile.gpu?.is_discrete).toBe(true);
      });

      it('Apple Silicon nominal-8GB (7.7 GB reported) → local-capable', async () => {
        // Regression: os.totalmem() on a machine with 8 GB physical RAM
        // typically reports ~7.5–7.9 GB. The gate must tolerate this.
        setupOsMocks({
          totalRamGb: 7.7,
          arch: 'arm64',
          platform: 'darwin',
          cpuModel: 'Apple M1',
        });
        mockGetGpuInfo.mockResolvedValue(null);

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('local-capable');
        expect(profile.is_apple_silicon).toBe(true);
      });

      it('Intel nominal-8GB (7.8 GB reported) with discrete GPU → local-capable', async () => {
        setupOsMocks({
          totalRamGb: 7.8,
          arch: 'x64',
          platform: 'win32',
          cpuModel: 'Intel Core i7',
        });
        mockGetGpuInfo.mockResolvedValue(
          createGpuInfoResponse({
            driverVendor: 'NVIDIA',
            glRenderer: 'NVIDIA GeForce RTX 3060',
          })
        );

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('local-capable');
      });

      it('Intel 16GB with discrete Intel Arc A770 GPU → local-capable', async () => {
        setupOsMocks({
          totalRamGb: 16,
          arch: 'x64',
          platform: 'win32',
          cpuModel: 'Intel Core i7-13700K',
        });
        mockGetGpuInfo.mockResolvedValue(
          createGpuInfoResponse({
            driverVendor: 'Intel',
            glRenderer: 'Intel(R) Arc(TM) A770 Graphics',
          })
        );

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('local-capable');
        expect(profile.gpu?.is_discrete).toBe(true);
      });

      it('AMD 8GB with discrete AMD RX GPU → local-capable', async () => {
        setupOsMocks({
          totalRamGb: 8,
          arch: 'x64',
          platform: 'linux',
          cpuModel: 'AMD Ryzen 7',
        });
        mockGetGpuInfo.mockResolvedValue(
          createGpuInfoResponse({
            driverVendor: 'AMD',
            glRenderer: 'AMD Radeon RX 7900 XTX',
          })
        );

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('local-capable');
        expect(profile.gpu?.is_discrete).toBe(true);
      });
    });

    describe('ollama-recommended', () => {
      it('Intel 8GB no GPU → ollama-recommended', async () => {
        setupOsMocks({
          totalRamGb: 8,
          arch: 'x64',
          platform: 'win32',
          cpuModel: 'Intel Core i5-10400',
        });
        mockGetGpuInfo.mockResolvedValue(null);

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('ollama-recommended');
      });

      it('Intel 8GB with iGPU only → ollama-recommended', async () => {
        setupOsMocks({
          totalRamGb: 8,
          arch: 'x64',
          platform: 'win32',
          cpuModel: 'Intel Core i5-12400',
        });
        mockGetGpuInfo.mockResolvedValue(
          createGpuInfoResponse({
            driverVendor: 'Intel',
            glRenderer: 'Intel UHD Graphics 730',
          })
        );

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('ollama-recommended');
        expect(profile.gpu?.is_discrete).toBe(false);
      });

      it('AMD 8GB with integrated Radeon Graphics → ollama-recommended', async () => {
        setupOsMocks({
          totalRamGb: 8,
          arch: 'x64',
          platform: 'linux',
          cpuModel: 'AMD Ryzen 5 5600G',
        });
        mockGetGpuInfo.mockResolvedValue(
          createGpuInfoResponse({
            driverVendor: 'AMD',
            glRenderer: 'AMD Radeon Graphics',
          })
        );

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('ollama-recommended');
        expect(profile.gpu?.is_discrete).toBe(false);
      });

      it('4GB RAM → ollama-recommended', async () => {
        setupOsMocks({
          totalRamGb: 4,
          arch: 'x64',
          platform: 'win32',
          cpuModel: 'Intel Core i3',
        });
        mockGetGpuInfo.mockResolvedValue(null);

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('ollama-recommended');
      });

      it('6GB RAM with no discrete GPU → ollama-recommended', async () => {
        setupOsMocks({
          totalRamGb: 6,
          arch: 'x64',
          platform: 'linux',
          cpuModel: 'Intel Core i5',
        });
        mockGetGpuInfo.mockResolvedValue(null);

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('ollama-recommended');
        expect(profile.verdict_reason).toContain('Ollama recommended');
      });
    });

    describe('ai-limited', () => {
      it('<4GB RAM → ai-limited', async () => {
        setupOsMocks({
          totalRamGb: 2,
          arch: 'x64',
          platform: 'win32',
          cpuModel: 'Intel Celeron',
        });
        mockGetGpuInfo.mockResolvedValue(null);

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('ai-limited');
        expect(profile.verdict_reason).toContain('below the 4 GB minimum');
      });

      it('3GB RAM even with GPU → ai-limited', async () => {
        setupOsMocks({
          totalRamGb: 3,
          arch: 'x64',
          platform: 'win32',
        });
        mockGetGpuInfo.mockResolvedValue(
          createGpuInfoResponse({
            driverVendor: 'NVIDIA',
            glRenderer: 'NVIDIA GeForce GTX 1060',
          })
        );

        const profile = await service.assessCompatibility();
        expect(profile.verdict).toBe('ai-limited');
      });
    });
  });

  describe('GPU detection', () => {
    it('returns null when no getGpuInfoFn provided', async () => {
      const serviceNoGpu = new HardwareCompatibilityService();
      const result = await serviceNoGpu.detectGpu();
      expect(result).toBeNull();
    });

    it('parses NVIDIA discrete GPU correctly', async () => {
      mockGetGpuInfo.mockResolvedValue(
        createGpuInfoResponse({
          driverVendor: 'NVIDIA',
          glRenderer: 'NVIDIA GeForce RTX 3080',
        })
      );

      const gpu = await service.detectGpu();
      expect(gpu).not.toBeNull();
      expect(gpu!.available).toBe(true);
      expect(gpu!.is_discrete).toBe(true);
      expect(gpu!.vendor).toBe('NVIDIA');
    });

    it('detects Intel iGPU as non-discrete', async () => {
      mockGetGpuInfo.mockResolvedValue(
        createGpuInfoResponse({
          vendorId: 32902, // Intel
          driverVendor: 'Intel',
          glRenderer: 'Intel Iris Xe Graphics',
        })
      );

      const gpu = await service.detectGpu();
      expect(gpu).not.toBeNull();
      expect(gpu!.available).toBe(true);
      expect(gpu!.is_discrete).toBe(false);
    });

    it('detects Intel UHD as non-discrete', async () => {
      mockGetGpuInfo.mockResolvedValue(
        createGpuInfoResponse({
          vendorId: 32902,
          driverVendor: 'Intel',
          glRenderer: 'Intel UHD Graphics 630',
        })
      );

      const gpu = await service.detectGpu();
      expect(gpu!.is_discrete).toBe(false);
    });

    it('detects AMD Radeon RX as discrete', async () => {
      mockGetGpuInfo.mockResolvedValue(
        createGpuInfoResponse({
          driverVendor: 'AMD',
          glRenderer: 'AMD Radeon RX 6800 XT',
        })
      );

      const gpu = await service.detectGpu();
      expect(gpu!.is_discrete).toBe(true);
    });

    it('detects AMD Radeon Graphics (APU) as non-discrete', async () => {
      mockGetGpuInfo.mockResolvedValue(
        createGpuInfoResponse({
          driverVendor: 'AMD',
          glRenderer: 'AMD Radeon Graphics',
        })
      );

      const gpu = await service.detectGpu();
      expect(gpu!.is_discrete).toBe(false);
    });

    it('handles empty gpuDevice array', async () => {
      mockGetGpuInfo.mockResolvedValue({ gpuDevice: [], auxAttributes: {} });

      const gpu = await service.detectGpu();
      expect(gpu).not.toBeNull();
      expect(gpu!.available).toBe(false);
    });

    it('handles GPU detection timeout', async () => {
      mockGetGpuInfo.mockImplementation(
        () =>
          new Promise((resolve) => {
            // Never resolves within timeout
            setTimeout(() => resolve(createGpuInfoResponse()), 10000);
          })
      );

      const gpu = await service.detectGpu();
      expect(gpu).toBeNull();
    }, 5000);

    it('handles GPU detection throwing error', async () => {
      mockGetGpuInfo.mockRejectedValue(new Error('GPU access denied'));

      const gpu = await service.detectGpu();
      expect(gpu).toBeNull();
    });

    it('skips devices with undefined vendor_id', async () => {
      mockGetGpuInfo.mockResolvedValue({
        gpuDevice: [
          {
            device_id: 1,
            active: true,
            driver_vendor: 'Unknown',
            driver_version: '1.0',
          },
          {
            vendor_id: 4318,
            device_id: 8710,
            active: false,
            driver_vendor: 'NVIDIA',
            driver_version: '535.0',
          },
        ],
        auxAttributes: {
          glRenderer: 'NVIDIA GeForce RTX 3070',
          glVendor: 'NVIDIA',
        },
      });

      const gpu = await service.detectGpu();
      expect(gpu!.available).toBe(true);
      expect(gpu!.vendor).toBe('NVIDIA');
    });

    it('skips software renderer devices (vendor_id 0)', async () => {
      mockGetGpuInfo.mockResolvedValue({
        gpuDevice: [
          {
            vendor_id: 0,
            device_id: 0,
            active: true,
            driver_vendor: 'Software',
            driver_version: '1.0',
          },
          {
            vendor_id: 4318,
            device_id: 8710,
            active: false,
            driver_vendor: 'NVIDIA',
            driver_version: '535.0',
          },
        ],
        auxAttributes: {
          glRenderer: 'NVIDIA GeForce RTX 3070',
          glVendor: 'NVIDIA',
        },
      });

      const gpu = await service.detectGpu();
      expect(gpu!.available).toBe(true);
      expect(gpu!.vendor).toBe('NVIDIA');
    });
  });

  describe('graceful degradation', () => {
    it('defaults to auto verdict when GPU detection fails completely', async () => {
      setupOsMocks({ totalRamGb: 8, arch: 'x64', platform: 'win32' });
      mockGetGpuInfo.mockRejectedValue(new Error('WebGPU crashed'));

      const profile = await service.assessCompatibility();

      // 8GB Intel without GPU → ollama-recommended (not a crash)
      expect(profile.gpu).toBeNull();
      expect(profile.verdict).toBe('ollama-recommended');
      expect(profile.total_ram_gb).toBe(8);
    });

    it('works without GPU info function', async () => {
      setupOsMocks({ totalRamGb: 16, arch: 'arm64', platform: 'darwin' });
      const serviceNoGpu = new HardwareCompatibilityService();

      const profile = await serviceNoGpu.assessCompatibility();

      expect(profile.verdict).toBe('local-capable');
      expect(profile.gpu).toBeNull();
    });
  });

  describe('RAM detection', () => {
    it('rounds to 1 decimal place', async () => {
      // 15.7 GB
      setupOsMocks({ totalRamGb: 15.7, arch: 'x64', platform: 'win32' });
      mockGetGpuInfo.mockResolvedValue(null);

      const profile = await service.assessCompatibility();
      expect(profile.total_ram_gb).toBe(15.7);
    });
  });

  describe('CPU detection', () => {
    it('detects CPU model and core count', async () => {
      setupOsMocks({
        totalRamGb: 16,
        arch: 'arm64',
        platform: 'darwin',
        cpuModel: 'Apple M3 Max',
        cpuCores: 16,
      });
      mockGetGpuInfo.mockResolvedValue(null);

      const profile = await service.assessCompatibility();
      expect(profile.cpu_model).toBe('Apple M3 Max');
      expect(profile.cpu_cores).toBe(16);
    });
  });
});
