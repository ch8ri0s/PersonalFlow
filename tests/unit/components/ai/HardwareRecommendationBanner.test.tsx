// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HardwareRecommendationBanner } from '../../../../src/renderer/src/components/ai/HardwareRecommendationBanner';

// Mock the hardware recommendation hook
const mockDismiss = vi.fn();
let mockShowRecommendation = true;

vi.mock(
  '../../../../src/renderer/src/hooks/ai/useHardwareRecommendation',
  () => ({
    useHardwareRecommendation: () => ({
      showRecommendation: mockShowRecommendation,
      dismiss: mockDismiss,
    }),
  })
);

// Mock window.kg for IPC invoke
const mockInvoke = vi.fn().mockResolvedValue(undefined);
vi.stubGlobal('kg', { invoke: mockInvoke });

describe('HardwareRecommendationBanner — CanIRun.ai link', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockShowRecommendation = true;
    mockInvoke.mockResolvedValue(undefined);
  });

  it('renders CanIRun.ai link alongside Download Ollama button', () => {
    render(<HardwareRecommendationBanner />);

    expect(
      screen.getByTestId('hardware-recommendation-canirun')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('hardware-recommendation-download')
    ).toBeInTheDocument();
  });

  it('opens the correct CanIRun.ai URL on click', () => {
    render(<HardwareRecommendationBanner />);

    const link = screen.getByTestId('hardware-recommendation-canirun');
    fireEvent.click(link);

    expect(mockInvoke).toHaveBeenCalledWith('system:openExternal', {
      url: 'https://www.canirun.ai/model/gemma3-1b',
    });
  });

  it('has accessible aria-label on the CanIRun.ai link', () => {
    render(<HardwareRecommendationBanner />);

    const link = screen.getByTestId('hardware-recommendation-canirun');
    expect(link).toHaveAttribute('aria-label');
    const ariaLabel = link.getAttribute('aria-label') ?? '';
    expect(ariaLabel.length).toBeGreaterThan(0);
  });

  it('does not render when showRecommendation is false', () => {
    mockShowRecommendation = false;
    render(<HardwareRecommendationBanner />);

    expect(
      screen.queryByTestId('hardware-recommendation-banner')
    ).not.toBeInTheDocument();
  });
});
