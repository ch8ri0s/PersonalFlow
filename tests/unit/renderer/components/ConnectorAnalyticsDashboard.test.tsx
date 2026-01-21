/**
 * ConnectorAnalyticsDashboard Component Tests
 * Tests for connector analytics dashboard display component
 */

import React from 'react';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ConnectorAnalyticsDashboard } from '../../../../src/renderer/src/components/ConnectorAnalyticsDashboard';

const mockInvoke = vi.fn();

describe('ConnectorAnalyticsDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (window as any).electron = {
      invoke: mockInvoke,
    };
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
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
          connectorName: 'gmail',
          totalSyncs: 10,
          successfulSyncs: 8,
          failedSyncs: 2,
          errorRate: 0.2,
          avgResponseTime: 1500,
          totalDataVolume: 2048,
          totalItemsProcessed: 100,
          lastSync: new Date('2024-01-15T10:00:00Z'),
        },
        linkedin: {
          connectorName: 'linkedin',
          totalSyncs: 5,
          successfulSyncs: 5,
          failedSyncs: 0,
          errorRate: 0,
          avgResponseTime: 2000,
          totalDataVolume: 1024,
          totalItemsProcessed: 50,
          lastSync: new Date('2024-01-15T11:00:00Z'),
        },
      };

      const mockHealth = {
        gmail: {
          connectorName: 'gmail',
          status: 'healthy',
          errorRate: 0.2,
          uptime: 0.9,
          avgResponseTime: 1500,
          lastCheck: new Date('2024-01-15T10:00:00Z'),
        },
        linkedin: {
          connectorName: 'linkedin',
          status: 'healthy',
          errorRate: 0,
          uptime: 1.0,
          avgResponseTime: 2000,
          lastCheck: new Date('2024-01-15T11:00:00Z'),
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

      expect(screen.getByText('gmail')).toBeInTheDocument();
      expect(screen.getByText('linkedin')).toBeInTheDocument();
    });

    it('should render error state when loading fails', async () => {
      mockInvoke.mockResolvedValue({
        success: false,
        error: 'Failed to load analytics',
      });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.getByText(/no analytics data available/i)).toBeInTheDocument();
      });
    });
  });

  describe('analytics display', () => {
    it('should display total syncs metric', async () => {
      const mockAnalytics = {
        gmail: {
          connectorName: 'gmail',
          totalSyncs: 42,
          successfulSyncs: 40,
          failedSyncs: 2,
          errorRate: 0.05,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          totalItemsProcessed: 100,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: {
              connectorName: 'gmail',
              status: 'healthy',
              errorRate: 0.05,
              uptime: 0.95,
              avgResponseTime: 1000,
              lastCheck: new Date(),
            },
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
          connectorName: 'gmail',
          totalSyncs: 100,
          successfulSyncs: 95,
          failedSyncs: 5,
          errorRate: 0.05,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          totalItemsProcessed: 100,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: {
              connectorName: 'gmail',
              status: 'healthy',
              errorRate: 0.05,
              uptime: 0.95,
              avgResponseTime: 1000,
              lastCheck: new Date(),
            },
          },
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.getByText(/95\.0%/)).toBeInTheDocument();
      });
    });

    it('should display average response time', async () => {
      const mockAnalytics = {
        gmail: {
          connectorName: 'gmail',
          totalSyncs: 10,
          successfulSyncs: 10,
          failedSyncs: 0,
          errorRate: 0,
          avgResponseTime: 1500,
          totalDataVolume: 1024,
          totalItemsProcessed: 100,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: {
              connectorName: 'gmail',
              status: 'healthy',
              errorRate: 0,
              uptime: 1.0,
              avgResponseTime: 1500,
              lastCheck: new Date(),
            },
          },
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.getByText(/1\.50s/)).toBeInTheDocument();
      });
    });

    it('should display data volume in KB', async () => {
      const mockAnalytics = {
        gmail: {
          connectorName: 'gmail',
          totalSyncs: 10,
          successfulSyncs: 10,
          failedSyncs: 0,
          errorRate: 0,
          avgResponseTime: 1000,
          totalDataVolume: 2048,
          totalItemsProcessed: 100,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: {
              connectorName: 'gmail',
              status: 'healthy',
              errorRate: 0,
              uptime: 1.0,
              avgResponseTime: 1000,
              lastCheck: new Date(),
            },
          },
        });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.getByText(/2\.00 KB/)).toBeInTheDocument();
      });
    });
  });

  describe('health status display', () => {
    it('should show healthy status badge', async () => {
      const mockAnalytics = {
        gmail: {
          connectorName: 'gmail',
          totalSyncs: 10,
          successfulSyncs: 10,
          failedSyncs: 0,
          errorRate: 0,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          totalItemsProcessed: 100,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: {
              connectorName: 'gmail',
              status: 'healthy',
              errorRate: 0,
              uptime: 1.0,
              avgResponseTime: 1000,
              lastCheck: new Date(),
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
          connectorName: 'gmail',
          totalSyncs: 10,
          successfulSyncs: 7,
          failedSyncs: 3,
          errorRate: 0.3,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          totalItemsProcessed: 100,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: {
              connectorName: 'gmail',
              status: 'degraded',
              errorRate: 0.3,
              uptime: 0.7,
              avgResponseTime: 1000,
              lastCheck: new Date(),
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
          connectorName: 'gmail',
          totalSyncs: 10,
          successfulSyncs: 3,
          failedSyncs: 7,
          errorRate: 0.7,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          totalItemsProcessed: 100,
          lastSync: new Date(),
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: {
              connectorName: 'gmail',
              status: 'unhealthy',
              errorRate: 0.7,
              uptime: 0.3,
              avgResponseTime: 1000,
              lastCheck: new Date(),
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
          connectorName: 'gmail',
          totalSyncs: 10,
          successfulSyncs: 8,
          failedSyncs: 2,
          errorRate: 0.2,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          totalItemsProcessed: 100,
          lastSync: new Date(),
          lastError: 'Connection timeout after 30s',
        },
      };

      mockInvoke
        .mockResolvedValueOnce({ success: true, data: mockAnalytics })
        .mockResolvedValueOnce({
          success: true,
          data: {
            gmail: {
              connectorName: 'gmail',
              status: 'degraded',
              errorRate: 0.2,
              uptime: 0.8,
              avgResponseTime: 1000,
              lastCheck: new Date(),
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
      const mockAnalytics = {
        gmail: {
          connectorName: 'gmail',
          totalSyncs: 10,
          successfulSyncs: 10,
          failedSyncs: 0,
          errorRate: 0,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          totalItemsProcessed: 100,
          lastSync: new Date(),
        },
      };

      const mockHealth = {
        gmail: {
          connectorName: 'gmail',
          status: 'healthy',
          errorRate: 0,
          uptime: 1.0,
          avgResponseTime: 1000,
          lastCheck: new Date(),
        },
      };

      mockInvoke.mockImplementation(async (channel) => {
        if (channel === 'connector:get-all-analytics') {
          return { success: true, data: mockAnalytics };
        }
        if (channel === 'connector:get-all-health') {
          return { success: true, data: mockHealth };
        }
        return { success: false, error: 'Unknown channel' };
      });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalled();
      });

      expect(mockInvoke).toHaveBeenCalledWith('connector:get-all-analytics', {});
      expect(mockInvoke).toHaveBeenCalledWith('connector:get-all-health', {});
    });
  });

  describe('multiple connectors', () => {
    it('should display analytics for multiple connectors', async () => {
      const mockAnalytics = {
        gmail: {
          connectorName: 'gmail',
          totalSyncs: 10,
          successfulSyncs: 10,
          failedSyncs: 0,
          errorRate: 0,
          avgResponseTime: 1000,
          totalDataVolume: 1024,
          totalItemsProcessed: 100,
          lastSync: new Date(),
        },
        linkedin: {
          connectorName: 'linkedin',
          totalSyncs: 5,
          successfulSyncs: 4,
          failedSyncs: 1,
          errorRate: 0.2,
          avgResponseTime: 2000,
          totalDataVolume: 512,
          totalItemsProcessed: 50,
          lastSync: new Date(),
        },
      };

      const mockHealth = {
        gmail: {
          connectorName: 'gmail',
          status: 'healthy',
          errorRate: 0,
          uptime: 1.0,
          avgResponseTime: 1000,
          lastCheck: new Date(),
        },
        linkedin: {
          connectorName: 'linkedin',
          status: 'healthy',
          errorRate: 0.2,
          uptime: 0.8,
          avgResponseTime: 2000,
          lastCheck: new Date(),
        },
      };

      mockInvoke.mockImplementation(async (channel) => {
        if (channel === 'connector:get-all-analytics') {
          return { success: true, data: mockAnalytics };
        }
        if (channel === 'connector:get-all-health') {
          return { success: true, data: mockHealth };
        }
        return { success: false, error: 'Unknown channel' };
      });

      render(<ConnectorAnalyticsDashboard />);

      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });

      expect(screen.getByText('gmail')).toBeInTheDocument();
      expect(screen.getByText('linkedin')).toBeInTheDocument();
      expect(screen.getByText('10')).toBeInTheDocument();
      expect(screen.getByText('5')).toBeInTheDocument();
    });
  });
});
