// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import HardwareProfileCard from '../../../../../src/renderer/src/components/settings/panels/HardwareProfileCard';

// Mock aiClient IPC calls
vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  aiClient: {
    getHardwareProfile: vi.fn().mockResolvedValue({
      success: true,
      data: {
        verdict: 'local-capable',
        total_ram_gb: 16,
        cpu_arch: 'arm64',
        platform: 'darwin',
        gpu: { available: true, device: 'Apple M2' },
        verdict_reason: 'Sufficient RAM and Apple Silicon detected.',
      },
    }),
    getOllamaStatus: vi.fn().mockResolvedValue({ success: true, data: null }),
    resetHardwareProfile: vi.fn().mockResolvedValue({ success: true }),
    checkHardware: vi.fn().mockResolvedValue({ success: true }),
  },
}));

// Mock window.kg for IPC invoke
const mockInvoke = vi.fn().mockResolvedValue(undefined);
vi.stubGlobal('kg', { invoke: mockInvoke });

describe('HardwareProfileCard — CanIRun.ai link', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockInvoke.mockResolvedValue(undefined);
  });

  it('renders the CanIRun.ai link when profile is loaded', async () => {
    render(<HardwareProfileCard />);

    const link = await screen.findByTestId('hardware-canirun-link');
    expect(link).toBeInTheDocument();
    expect(link).toHaveTextContent('hardware.canirunLink');
  });

  it('opens the correct CanIRun.ai URL on click', async () => {
    render(<HardwareProfileCard />);

    const link = await screen.findByTestId('hardware-canirun-link');
    fireEvent.click(link);

    expect(mockInvoke).toHaveBeenCalledWith('system:openExternal', {
      url: 'https://www.canirun.ai/model/gemma3-1b',
    });
  });

  it('has accessible aria-label on the link', async () => {
    render(<HardwareProfileCard />);

    const link = await screen.findByTestId('hardware-canirun-link');
    expect(link).toHaveAttribute('aria-label');
    const ariaLabel = link.getAttribute('aria-label') ?? '';
    expect(ariaLabel.length).toBeGreaterThan(0);
  });
});
