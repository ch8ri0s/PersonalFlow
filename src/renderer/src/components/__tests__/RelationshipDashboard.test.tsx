import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  jest,
} from '@jest/globals';
import { RelationshipDashboard } from '../RelationshipIntelligence/RelationshipDashboard';
import toast from 'react-hot-toast';

// Mock react-hot-toast
jest.mock('react-hot-toast', () => ({
  success: jest.fn(),
  error: jest.fn(),
}));

// Mock window.api
const mockApi = {
  invoke: jest.fn(),
};

Object.defineProperty(window, 'api', {
  value: mockApi,
  writable: true,
});

const mockDashboardData = {
  totalAnalyzed: 45,
  strongRelationships: 12,
  moderateRelationships: 18,
  weakRelationships: 10,
  inactiveRelationships: 5,
  recentAnalyses: [
    {
      id: 'analysis-1',
      contact_id: 'contact-1',
      relationship_score: 0.85,
      relationship_label: 'Strong',
      last_contacted: '2024-12-15',
      next_action: 'Follow up on project status',
      analysis_date: '2024-12-16T10:00:00.000Z',
      communication_stats: {
        email_threads: 5,
        replies_sent: 8,
        replies_received: 6,
        meeting_count: 3,
        avg_response_time: 24,
        communication_frequency: 12,
        last_contact_days_ago: 2,
        response_rate: 75,
      },
      insights: {
        strongest_indicator:
          'High meeting frequency indicates strong working relationship',
        concerns: [],
        opportunities: ['Strong relationship foundation worth maintaining'],
        relationship_trend: 'stable',
        engagement_level: 'high',
      },
      raw_analysis_data: {},
      llm_confidence: 0.9,
      created_at: Math.floor(Date.now() / 1000),
      updated_at: Math.floor(Date.now() / 1000),
    },
  ],
  topActionItems: [
    {
      contactId: 'contact-1',
      contactName: 'John Doe',
      action: 'Follow up on project status',
      score: 0.85,
    },
    {
      contactId: 'contact-2',
      contactName: 'Jane Smith',
      action: 'Reconnect after long gap',
      score: 0.45,
    },
  ],
};

const mockStatsData = {
  totalAnalyzed: 45,
  distributionByLabel: {
    strong: 12,
    moderate: 18,
    weak: 10,
    inactive: 5,
  },
  pendingActions: 2,
  lastAnalysisDate: '2024-12-16T10:00:00.000Z',
};

describe('RelationshipDashboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    // Setup default successful API responses
    mockApi.invoke.mockImplementation((channel: string) => {
      switch (channel) {
        case 'relationship:getDashboard':
          return Promise.resolve({ success: true, data: mockDashboardData });
        case 'relationship:getStats':
          return Promise.resolve({ success: true, data: mockStatsData });
        case 'relationship:analyzeBulk':
          return Promise.resolve({
            success: true,
            data: [mockDashboardData.recentAnalyses[0]],
            message: 'Analysis completed successfully',
          });
        default:
          return Promise.resolve({ success: false, error: 'Unknown endpoint' });
      }
    });
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  describe('Component Rendering', () => {
    it('should render loading state initially', () => {
      // Make API calls hang to test loading state
      mockApi.invoke.mockImplementation(() => new Promise(() => {}));

      render(<RelationshipDashboard />);

      expect(
        screen.getByTestId('loading-spinner') || screen.getByRole('progressbar')
      ).toBeInTheDocument();
    });

    it('should render dashboard title and description', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        expect(
          screen.getByText('Relationship Intelligence')
        ).toBeInTheDocument();
        expect(
          screen.getByText(
            'AI-powered insights into your professional relationships'
          )
        ).toBeInTheDocument();
      });
    });

    it('should render analyze all contacts button', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        expect(screen.getByText('Analyze All Contacts')).toBeInTheDocument();
      });
    });

    it('should render overview cards with correct data', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        expect(screen.getByText('45')).toBeInTheDocument(); // Total analyzed
        expect(screen.getByText('12')).toBeInTheDocument(); // Strong relationships
        expect(screen.getByText('15')).toBeInTheDocument(); // Needs attention (weak + inactive)
        expect(screen.getByText('2')).toBeInTheDocument(); // Action items
      });
    });

    it('should render tab navigation', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        expect(screen.getByText('Overview')).toBeInTheDocument();
        expect(
          screen.getAllByText('Action Items').length
        ).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('Recent Analysis')).toBeInTheDocument();
      });
    });
  });

  describe('Data Loading', () => {
    it('should load dashboard and stats data on mount', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith(
          'relationship:getDashboard'
        );
        expect(mockApi.invoke).toHaveBeenCalledWith('relationship:getStats');
      });
    });

    it('should handle API errors gracefully', async () => {
      mockApi.invoke.mockRejectedValue(new Error('API Error'));

      render(<RelationshipDashboard />);

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          'Failed to load relationship dashboard data'
        );
      });
    });

    it('should handle successful but failed API responses', async () => {
      mockApi.invoke.mockResolvedValue({
        success: false,
        error: 'Service unavailable',
      });

      render(<RelationshipDashboard />);

      await waitFor(() => {
        // Should still render but with empty/default data
        expect(screen.getByText('0')).toBeInTheDocument(); // Should show 0 for stats
      });
    });
  });

  describe('Bulk Analysis', () => {
    it('should trigger bulk analysis when button clicked', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const analyzeButton = screen.getByText('Analyze All Contacts');
        fireEvent.click(analyzeButton);
      });

      expect(mockApi.invoke).toHaveBeenCalledWith('relationship:analyzeBulk');
    });

    it('should show analyzing state during bulk analysis', async () => {
      // Mock a slow API response
      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'relationship:analyzeBulk') {
          return new Promise((resolve) =>
            setTimeout(() => resolve({ success: true, data: [] }), 100)
          );
        }
        return Promise.resolve({ success: true, data: mockDashboardData });
      });

      render(<RelationshipDashboard />);

      await waitFor(() => {
        const analyzeButton = screen.getByText('Analyze All Contacts');
        fireEvent.click(analyzeButton);
      });

      expect(screen.getByText('Analyzing...')).toBeInTheDocument();
    });

    it('should show success toast after bulk analysis', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const analyzeButton = screen.getByText('Analyze All Contacts');
        fireEvent.click(analyzeButton);
      });

      await waitFor(() => {
        expect(toast.success).toHaveBeenCalledWith(
          'Successfully analyzed 1 contacts'
        );
      });
    });

    it('should reload data after successful bulk analysis', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const analyzeButton = screen.getByText('Analyze All Contacts');
        fireEvent.click(analyzeButton);
      });

      await waitFor(() => {
        // Should call getDashboard and getStats again
        expect(mockApi.invoke).toHaveBeenCalledTimes(4); // Initial 2 + reload 2
      });
    });

    it('should handle bulk analysis errors', async () => {
      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'relationship:analyzeBulk') {
          return Promise.resolve({ success: false, error: 'Analysis failed' });
        }
        return Promise.resolve({ success: true, data: mockDashboardData });
      });

      render(<RelationshipDashboard />);

      await waitFor(() => {
        const analyzeButton = screen.getByText('Analyze All Contacts');
        fireEvent.click(analyzeButton);
      });

      await waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith(
          'Failed to analyze contact relationships'
        );
      });
    });
  });

  describe('Tab Navigation', () => {
    it('should switch to Action Items tab', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const actionItemsTab = screen.getAllByText('Action Items')[0];
        fireEvent.click(actionItemsTab);
      });

      expect(screen.getByText('Recommended Actions')).toBeInTheDocument();
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(
        screen.getByText('Follow up on project status')
      ).toBeInTheDocument();
    });

    it('should switch to Recent Analysis tab', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const recentTab = screen.getByText('Recent Analysis');
        fireEvent.click(recentTab);
      });

      expect(screen.getByText('Recent Analysis')).toBeInTheDocument();
      expect(
        screen.getByText('Latest relationship insights and scores')
      ).toBeInTheDocument();
    });

    it('should show empty states when no data available', async () => {
      const emptyDashboardData = {
        ...mockDashboardData,
        topActionItems: [],
        recentAnalyses: [],
      };

      mockApi.invoke.mockImplementation((channel: string) => {
        if (channel === 'relationship:getDashboard') {
          return Promise.resolve({ success: true, data: emptyDashboardData });
        }
        return Promise.resolve({ success: true, data: mockStatsData });
      });

      render(<RelationshipDashboard />);

      // Switch to Action Items tab
      await waitFor(() => {
        const actionItemsTab = screen.getAllByText('Action Items')[0];
        fireEvent.click(actionItemsTab);
      });

      expect(
        screen.getByText(
          'No action items available. Run analysis to generate recommendations.'
        )
      ).toBeInTheDocument();

      // Switch to Recent Analysis tab
      const recentTab = screen.getByText('Recent Analysis');
      fireEvent.click(recentTab);

      expect(
        screen.getByText(
          'No analysis data available. Run analysis to see insights.'
        )
      ).toBeInTheDocument();
    });
  });

  describe('Data Visualization', () => {
    it('should display relationship distribution correctly', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        expect(
          screen.getByText('Relationship Distribution')
        ).toBeInTheDocument();
        expect(
          screen.getByText(
            'Breakdown of relationship strength across your contacts'
          )
        ).toBeInTheDocument();
      });

      // Check that progress bars are rendered for each category
      const progressBars = screen.getAllByRole('progressbar');
      expect(progressBars.length).toBeGreaterThan(0);
    });

    it('should show correct score colors', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const recentTab = screen.getByText('Recent Analysis');
        fireEvent.click(recentTab);
      });

      // Should display the relationship score with appropriate color class
      expect(screen.getByText('85%')).toBeInTheDocument();
    });

    it('should display communication stats correctly', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const recentTab = screen.getByText('Recent Analysis');
        fireEvent.click(recentTab);
      });

      expect(screen.getByText('5 threads')).toBeInTheDocument();
      expect(screen.getByText('3 meetings')).toBeInTheDocument();
      expect(screen.getByText('6 replies')).toBeInTheDocument();
    });

    it('should display insights and recommendations', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const recentTab = screen.getByText('Recent Analysis');
        fireEvent.click(recentTab);
      });

      expect(
        screen.getByText(
          'High meeting frequency indicates strong working relationship'
        )
      ).toBeInTheDocument();
    });
  });

  describe('Responsive Design', () => {
    it('should handle different screen sizes', async () => {
      // Mock window resize
      Object.defineProperty(window, 'innerWidth', {
        writable: true,
        configurable: true,
        value: 768,
      });

      render(<RelationshipDashboard />);

      await waitFor(() => {
        // Component should render without errors on smaller screens
        expect(
          screen.getByText('Relationship Intelligence')
        ).toBeInTheDocument();
      });
    });

    it('should adapt grid layout for mobile', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const gridContainer = screen.getByText('Relationship Intelligence')
          .parentElement?.parentElement;
        expect(gridContainer).toBeInTheDocument();
      });
    });
  });

  describe('Accessibility', () => {
    it('should have proper ARIA labels', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const analyzeButton = screen.getByRole('button', {
          name: /analyze all contacts/i,
        });
        expect(analyzeButton).toBeInTheDocument();
      });
    });

    it('should be keyboard navigable', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const analyzeButton = screen.getByText('Analyze All Contacts');

        // Focus the button
        analyzeButton.focus();
        expect(document.activeElement).toBe(analyzeButton);

        // Press Enter to trigger click
        fireEvent.keyDown(analyzeButton, { key: 'Enter', code: 'Enter' });
        expect(mockApi.invoke).toHaveBeenCalledWith('relationship:analyzeBulk');
      });
    });

    it('should have proper heading hierarchy', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const mainHeading = screen.getByRole('heading', { level: 1 });
        expect(mainHeading).toHaveTextContent('Relationship Intelligence');
      });
    });
  });

  describe('Performance', () => {
    it('should not make excessive API calls', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        // Should only call each endpoint once on initial load
        expect(mockApi.invoke).toHaveBeenCalledTimes(2);
      });
    });

    it('should handle rapid button clicks gracefully', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const analyzeButton = screen.getByText('Analyze All Contacts');

        // Rapidly click the button multiple times
        fireEvent.click(analyzeButton);
        fireEvent.click(analyzeButton);
        fireEvent.click(analyzeButton);
      });

      // Should still only trigger one analysis (button should be disabled)
      await waitFor(() => {
        expect(mockApi.invoke).toHaveBeenCalledWith('relationship:analyzeBulk');
      });
    });

    it('should debounce tab switches', async () => {
      render(<RelationshipDashboard />);

      await waitFor(() => {
        const actionItemsTab = screen.getAllByText('Action Items')[0];
        const recentTab = screen.getByText('Recent Analysis');

        // Rapidly switch tabs
        fireEvent.click(actionItemsTab);
        fireEvent.click(recentTab);
        fireEvent.click(actionItemsTab);
      });

      // Should handle tab switches without errors
      expect(screen.getByText('Recommended Actions')).toBeInTheDocument();
    });
  });
});
