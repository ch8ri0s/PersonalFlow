/**
 * ConnectorAnalyticsDashboard Component Tests
 * Tests for connector analytics dashboard display component
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ConnectorAnalyticsDashboard } from '../../../../src/renderer/src/components/ConnectorAnalyticsDashboard';

// Mock window.kg.invoke
const mockInvoke = vi.fn();
global.window = {
  kg: {
    invoke: mockInvoke,
  },
} as any;

describe('ConnectorAnalyticsDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('rendering', () => {
    it('should render loading state initially', () => {
      mockInvoke.mockImplementation(
        () => new Promise(() => {}) // Never resolves
      );

      render(<ConnectorAnalyticsDashboard />);

      expect(screen.getByText(/loading/i)).toBeInTheDocument();
    });

    it('should render connector analytics after loading', async () => {
      const mockAnalytics = {
        gmail: {
          totalSyncs: 10,
          successfulSyncs: 8,
          failedSyncs: 2,
          successRate: 0.8,
          avgResponseTime: 1500,
          totalDataVolume: 2048,
          lastSync: new Date('2024-01-15T10:00:00Z'),
        },
        linkedin: {
          totalSyncs: 5,
          successfulSyncs: 5,
          failedSyncs: 0,
          successRate: 1.0,
          avgResponseTime: 2000,
          totalDataVolume: 1024,
          lastSync: new Date('2024-01-15T11:00:00Z'),
        },
      };

      const mockHealth = {
        gmail: {
          status: 'healthy',
          errorRate: 0.2,
          uptime: 0.9,
          lastError: null,
        },
        linkedin: {
          status: 'healthy',
          errorRate: 0,
          uptime: 1.0,
          lastError: null,
        },
      };

      mockInvoke
        .mockResolvedValueOnce({
          success: true,
          data: mockAnalytics,
        })
        .mockResolvedValueOnce({
          success: true,
          data: mockHealth,
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });

      // Should show connector names
      expect(screen.getByText('Gmail')).toBeInTheDocument();
      expect(screen.getByText('LinkedIn')).toBeInTheDocument();
    });

    it('should render error state when loading fails', async () => {
      mockInvoke.mockResolvedValue({
        success: false,
        error: 'Failed to load analytics',
      });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(
          screen.getByText(/failed to load analytics/i)
        ).toBeInTheDocument();
      });
    });
  });

  describe('analytics display', () => {
    it('should display total syncs metric', async () => {
      const mockAnalytics = {
        gmail: {
          totalSyncs: 42,
          successfulSyncs: 40,
          failedSyncs: 2,
          successRate: 0.95,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: { status: 'healthy', errorRate: 0.05, uptime: 0.95 },
          },
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.getByText('42')).toBeInTheDocument();
      });
    });

    it('should display success rate percentage', async () => {
      const mockAnalytics = {
        gmail: {
          totalSyncs: 100,
          successfulSyncs: 95,
          failedSyncs: 5,
          successRate: 0.95,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: { status: 'healthy', errorRate: 0.05, uptime: 0.95 },
          },
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.getByText(/95%/)).toBeInTheDocument();
      });
    });

    it('should display average response time', async () => {
      const mockAnalytics = {
        gmail: {
          totalSyncs: 10,
          successfulSyncs: 10,
          failedSyncs: 0,
          successRate: 1.0,
          avgResponseTime: 1500,
          totalDataVolume: 1024,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: { status: 'healthy', errorRate: 0, uptime: 1.0 },
          },
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.getByText(/1.5s/)).toBeInTheDocument();
      });
    });

    it('should display data volume in KB', async () => {
      const mockAnalytics = {
        gmail: {
          totalSyncs: 10,
          successfulSyncs: 10,
          failedSyncs: 0,
          successRate: 1.0,
          avgResponseTime: 1000,
          totalDataVolume: 2048, // 2 KB
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: { status: 'healthy', errorRate: 0, uptime: 1.0 },
          },
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.getByText(/2\.0 KB/)).toBeInTheDocument();
      });
    });
  });

  describe('health status display', () => {
    it('should show healthy status badge', async () => {
      const mockAnalytics = {
        gmail: {
          totalSyncs: 10,
          successfulSyncs: 10,
          failedSyncs: 0,
          successRate: 1.0,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: {
              status: 'healthy',
              errorRate: 0,
              uptime: 1.0,
              lastError: null,
            },
          },
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.getByText(/healthy/i)).toBeInTheDocument();
      });
    });

    it('should show degraded status badge', async () => {
      const mockAnalytics = {
        gmail: {
          totalSyncs: 10,
          successfulSyncs: 7,
          failedSyncs: 3,
          successRate: 0.7,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: {
              status: 'degraded',
              errorRate: 0.3,
              uptime: 0.7,
              lastError: 'Connection timeout',
            },
          },
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.getByText(/degraded/i)).toBeInTheDocument();
      });
    });

    it('should show unhealthy status badge', async () => {
      const mockAnalytics = {
        gmail: {
          totalSyncs: 10,
          successfulSyncs: 3,
          failedSyncs: 7,
          successRate: 0.3,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: {
              status: 'unhealthy',
              errorRate: 0.7,
              uptime: 0.3,
              lastError: 'API rate limit exceeded',
            },
          },
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.getByText(/unhealthy/i)).toBeInTheDocument();
      });
    });

    it('should display last error when present', async () => {
      const mockAnalytics = {
        gmail: {
          totalSyncs: 10,
          successfulSyncs: 8,
          failedSyncs: 2,
          successRate: 0.8,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: {
              status: 'degraded',
              errorRate: 0.2,
              uptime: 0.8,
              lastError: 'Connection timeout after 30s',
            },
          },
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(
          screen.getByText(/connection timeout after 30s/i)
        ).toBeInTheDocument();
      });
    });
  });

  describe('empty state', () => {
    it('should show empty state when no connectors have analytics', async () => {
      mockInvoke
        .mockResolvedValueOnce({ success: true, data: {} })
        .mockResolvedValueOnce({ success: true, data: {} });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(
          screen.getByText(/no analytics data available/i)
        ).toBeInTheDocument();
      });
    });
  });

  describe('auto-refresh', () => {
    it('should refresh analytics every 30 seconds', async () => {
      vi.useFakeTimers();

      const mockAnalytics = {
        gmail: {
          totalSyncs: 10,
          successfulSyncs: 10,
          failedSyncs: 0,
          successRate: 1.0,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValue({ success: true, data: mockAnalytics })
        .mockResolvedValue({
          success: true,
          data: {
            gmail: { status: 'healthy', errorRate: 0, uptime: 1.0 },
          },
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledTimes(2); // Initial load
      });

      // Fast-forward 30 seconds
      vi.advanceTimersByTime(30000);

      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledTimes(4); // Refreshed
      });

      vi.useRealTimers();
    });
  });

  describe('multiple connectors', () => {
    it('should display analytics for multiple connectors', async () => {
      const mockAnalytics = {
        gmail: {
          totalSyncs: 10,
          successfulSyncs: 10,
          failedSyncs: 0,
          successRate: 1.0,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          lastSync: new Date(),
        },
        linkedin: {
          totalSyncs: 5,
          successfulSyncs: 4,
          failedSyncs: 1,
          successRate: 0.8,
          avgResponseTime: 2000,
          totalDataVolume: 512,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: { status: 'healthy', errorRate: 0, uptime: 1.0 },
            linkedin: { status: 'healthy', errorRate: 0.2, uptime: 0.8 },
          },
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.getByText('Gmail')).toBeInTheDocument();
        expect(screen.getByText('LinkedIn')).toBeInTheDocument();
      });

      // Should show metrics for both
      expect(screen.getByText('10')).toBeInTheDocument(); // Gmail syncs
      expect(screen.getByText('5')).toBeInTheDocument(); // LinkedIn syncs
    });
  });
});
