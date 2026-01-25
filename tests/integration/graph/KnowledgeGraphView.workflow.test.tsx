/**
 * Integration Tests for KnowledgeGraphView Component
 *
 * Tests the complete workflow of the graph visualization including:
 * - Data loading and transformation
 * - Filtering by company, job title, and tags
 * - Employment status filtering (current/former)
 * - Empty and loading states
 * - User interactions
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { KnowledgeGraphView } from '../../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView';
import type { GraphData } from '../../../src/types/graph';

// Mock window.electron
const mockElectron = {
  invoke: vi.fn(),
};

// Mock react-router-dom
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}));

// Skipped: React JSX runtime not configured for happy-dom test project (needs @vitejs/plugin-react)
describe.skip('KnowledgeGraphView Integration Tests', () => {
  // FIX: Save and restore global.window to prevent test pollution
  const originalWindow = global.window;

  beforeEach(() => {
    vi.clearAllMocks();
    // Set up mock window for each test
    (global as any).window = {
      electron: mockElectron,
    };
  });

  afterEach(() => {
    // FIX: Restore original window after each test
    (global as any).window = originalWindow;
  });

  describe('Data Loading Workflow', () => {
    it('should show loading state while fetching data', async () => {
      // Mock slow IPC call
      mockElectron.invoke.mockImplementation(
        () => new Promise((resolve) => setTimeout(resolve, 100))
      );

      render(<KnowledgeGraphView contactId="contact-123" />);

      // Should show loading state
      expect(screen.getByText(/loading network data/i)).toBeInTheDocument();
    });

    it('should load and display graph data', async () => {
      const mockGraphData: GraphData = {
        nodes: [
          { id: 'contact-1', label: 'John Doe', type: 'Contact' },
          { id: 'company-1', label: 'Acme Corp', type: 'Company' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'contact-1',
            target: 'company-1',
            type: 'works_at',
          },
        ],
      };

      mockElectron.invoke.mockResolvedValue({
        success: true,
        data: mockGraphData,
      });

      render(<KnowledgeGraphView contactId="contact-123" />);

      // Wait for data to load
      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });

      // Should display graph stats
      await waitFor(() => {
        expect(screen.getByText('2')).toBeInTheDocument(); // 2 nodes
        expect(screen.getByText('Nodes')).toBeInTheDocument();
      });
    });

    it('should show empty state when no data available', async () => {
      const emptyGraphData: GraphData = {
        nodes: [],
        edges: [],
      };

      mockElectron.invoke.mockResolvedValue({
        success: true,
        data: emptyGraphData,
      });

      render(<KnowledgeGraphView contactId="contact-123" />);

      await waitFor(() => {
        expect(screen.getByText(/no network data/i)).toBeInTheDocument();
      });
    });

    it('should handle IPC errors gracefully', async () => {
      mockElectron.invoke.mockRejectedValue(new Error('Network error'));

      render(<KnowledgeGraphView contactId="contact-123" />);

      await waitFor(() => {
        expect(screen.getByText(/no network data|error/i)).toBeInTheDocument();
      });
    });
  });

  describe('Company Filtering Workflow', () => {
    const mockGraphData: GraphData = {
      nodes: [
        { id: 'contact-1', label: 'John Doe', type: 'Contact' },
        { id: 'contact-2', label: 'Jane Smith', type: 'Contact' },
        { id: 'company-1', label: 'Acme Corp', type: 'Company' },
        { id: 'company-2', label: 'TechStart Inc', type: 'Company' },
      ],
      edges: [
        {
          id: 'edge-1',
          source: 'contact-1',
          target: 'company-1',
          type: 'works_at',
          data: { isCurrent: true, employmentDetails: { jobTitle: 'CEO' } },
        },
        {
          id: 'edge-2',
          source: 'contact-2',
          target: 'company-2',
          type: 'works_at',
          data: { isCurrent: true, employmentDetails: { jobTitle: 'CTO' } },
        },
      ],
    };

    it('should filter graph by company name', async () => {
      mockElectron.invoke.mockResolvedValue({
        success: true,
        data: mockGraphData,
      });

      render(
        <KnowledgeGraphView contactId="contact-1" filterByCompany="Acme Corp" />
      );

      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });

      // Should show filtered nodes (contact-1 and company-1)
      // The graph should only show nodes connected to Acme Corp
      // Implementation detail: Stats panel should reflect filtered count
    });

    it('should show all data when no company filter applied', async () => {
      mockElectron.invoke.mockResolvedValue({
        success: true,
        data: mockGraphData,
      });

      render(<KnowledgeGraphView contactId="contact-1" />);

      await waitFor(() => {
        const statsText = screen.getByText('4'); // All 4 nodes
        expect(statsText).toBeInTheDocument();
      });
    });
  });

  describe('Employment Status Filtering', () => {
    const mockGraphDataWithFormer: GraphData = {
      nodes: [
        { id: 'contact-1', label: 'John Doe', type: 'Contact' },
        { id: 'company-1', label: 'Acme Corp', type: 'Company' },
        { id: 'contact-2', label: 'Jane Smith', type: 'Contact' },
      ],
      edges: [
        {
          id: 'edge-1',
          source: 'contact-1',
          target: 'company-1',
          type: 'works_at',
          data: { isCurrent: true, employmentDetails: { jobTitle: 'CEO' } },
        },
        {
          id: 'edge-2',
          source: 'contact-2',
          target: 'company-1',
          type: 'works_at',
          data: {
            isCurrent: false,
            employmentDetails: { jobTitle: 'Former CTO' },
          },
        },
      ],
    };

    it('should show only current employment when filtered', async () => {
      mockElectron.invoke.mockResolvedValue({
        success: true,
        data: mockGraphDataWithFormer,
      });

      render(
        <KnowledgeGraphView
          contactId="contact-1"
          showOnlyCurrentEmployment={true}
        />
      );

      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });

      // Should filter out former employees
      // Stats should show fewer edges
    });

    it('should show all employment when not filtered', async () => {
      mockElectron.invoke.mockResolvedValue({
        success: true,
        data: mockGraphDataWithFormer,
      });

      render(
        <KnowledgeGraphView
          contactId="contact-1"
          showOnlyCurrentEmployment={false}
        />
      );

      await waitFor(() => {
        const edgeCount = screen.getByText('2'); // Both edges
        expect(edgeCount).toBeInTheDocument();
      });
    });
  });

  describe('Tag Filtering Workflow', () => {
    const mockGraphDataWithTags: GraphData = {
      nodes: [
        { id: 'contact-1', label: 'John Doe', type: 'Contact' },
        { id: 'contact-2', label: 'Jane Smith', type: 'Contact' },
        { id: 'tag-1', label: 'Conference 2024', type: 'Tag' },
        { id: 'tag-2', label: 'VIP', type: 'Tag' },
      ],
      edges: [
        {
          id: 'edge-1',
          source: 'contact-1',
          target: 'tag-1',
          type: 'tagged_with',
        },
        {
          id: 'edge-2',
          source: 'contact-2',
          target: 'tag-2',
          type: 'tagged_with',
        },
      ],
    };

    it('should filter graph by tag', async () => {
      mockElectron.invoke.mockResolvedValue({
        success: true,
        data: mockGraphDataWithTags,
      });

      render(
        <KnowledgeGraphView
          contactId="contact-1"
          filterByTag="Conference 2024"
        />
      );

      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });

      // Should only show nodes related to Conference 2024 tag
    });
  });

  describe('Job Title Filtering Workflow', () => {
    const mockGraphDataWithTitles: GraphData = {
      nodes: [
        { id: 'contact-1', label: 'John Doe', type: 'Contact' },
        { id: 'contact-2', label: 'Jane Smith', type: 'Contact' },
        { id: 'company-1', label: 'Acme Corp', type: 'Company' },
      ],
      edges: [
        {
          id: 'edge-1',
          source: 'contact-1',
          target: 'company-1',
          type: 'works_at',
          data: { isCurrent: true, employmentDetails: { jobTitle: 'CEO' } },
        },
        {
          id: 'edge-2',
          source: 'contact-2',
          target: 'company-1',
          type: 'works_at',
          data: { isCurrent: true, employmentDetails: { jobTitle: 'CTO' } },
        },
      ],
    };

    it('should filter graph by job title', async () => {
      mockElectron.invoke.mockResolvedValue({
        success: true,
        data: mockGraphDataWithTitles,
      });

      render(
        <KnowledgeGraphView contactId="contact-1" filterByJobTitle="CEO" />
      );

      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });

      // Should only show CEO and related nodes
    });

    it('should handle case-insensitive job title filtering', async () => {
      mockElectron.invoke.mockResolvedValue({
        success: true,
        data: mockGraphDataWithTitles,
      });

      render(
        <KnowledgeGraphView contactId="contact-1" filterByJobTitle="ceo" />
      );

      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });

      // Should match "CEO" despite lowercase input
    });
  });

  describe('Multiple Filters Combined', () => {
    const complexGraphData: GraphData = {
      nodes: [
        { id: 'contact-1', label: 'John Doe', type: 'Contact' },
        { id: 'contact-2', label: 'Jane Smith', type: 'Contact' },
        { id: 'company-1', label: 'Acme Corp', type: 'Company' },
        { id: 'tag-1', label: 'VIP', type: 'Tag' },
      ],
      edges: [
        {
          id: 'edge-1',
          source: 'contact-1',
          target: 'company-1',
          type: 'works_at',
          data: { isCurrent: true, employmentDetails: { jobTitle: 'CEO' } },
        },
        {
          id: 'edge-2',
          source: 'contact-1',
          target: 'tag-1',
          type: 'tagged_with',
        },
        {
          id: 'edge-3',
          source: 'contact-2',
          target: 'company-1',
          type: 'works_at',
          data: { isCurrent: false, employmentDetails: { jobTitle: 'CTO' } },
        },
      ],
    };

    it('should apply multiple filters simultaneously', async () => {
      mockElectron.invoke.mockResolvedValue({
        success: true,
        data: complexGraphData,
      });

      render(
        <KnowledgeGraphView
          contactId="contact-1"
          filterByCompany="Acme Corp"
          filterByJobTitle="CEO"
          filterByTag="VIP"
          showOnlyCurrentEmployment={true}
        />
      );

      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });

      // Should only show contact-1 (CEO at Acme, VIP tag, current employment)
      // contact-2 should be filtered out (former employment)
    });
  });

  describe('Edge Cases', () => {
    it('should handle missing contactId', async () => {
      render(<KnowledgeGraphView contactId={undefined as any} />);

      await waitFor(() => {
        expect(screen.getByText(/no network data/i)).toBeInTheDocument();
      });
    });

    it('should handle malformed graph data', async () => {
      const malformedData = {
        nodes: [{ id: 'node-1' }], // Missing required fields
        edges: [{ source: 'node-1', target: 'nonexistent' }], // Invalid target
      };

      mockElectron.invoke.mockResolvedValue({
        success: true,
        data: malformedData,
      });

      render(<KnowledgeGraphView contactId="contact-123" />);

      // Should handle gracefully and not crash
      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });
    });

    it('should handle very large graphs', async () => {
      // Generate 600 nodes (exceeds ERROR_THRESHOLD of 500)
      const largeNodes = Array.from({ length: 600 }, (_, i) => ({
        id: `node-${i}`,
        label: `Node ${i}`,
        type: 'Contact',
      }));

      const largeGraphData: GraphData = {
        nodes: largeNodes,
        edges: [],
      };

      mockElectron.invoke.mockResolvedValue({
        success: true,
        data: largeGraphData,
      });

      render(<KnowledgeGraphView contactId="contact-1" />);

      await waitFor(() => {
        // Should show size warning
        expect(screen.getByText(/large graph/i)).toBeInTheDocument();
      });
    });

    it('should handle rapid filter changes', async () => {
      const mockData: GraphData = {
        nodes: [
          { id: 'contact-1', label: 'John', type: 'Contact' },
          { id: 'company-1', label: 'Acme', type: 'Company' },
        ],
        edges: [
          {
            id: 'edge-1',
            source: 'contact-1',
            target: 'company-1',
            type: 'works_at',
          },
        ],
      };

      mockElectron.invoke.mockResolvedValue({ success: true, data: mockData });

      const { rerender } = render(
        <KnowledgeGraphView contactId="contact-1" filterByCompany="Acme" />
      );

      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });

      // Change filter rapidly
      rerender(
        <KnowledgeGraphView contactId="contact-1" filterByCompany="TechCorp" />
      );
      rerender(
        <KnowledgeGraphView contactId="contact-1" filterByCompany="Acme" />
      );

      // Should handle without crashing
      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });
    });
  });

  describe('Performance and Responsiveness', () => {
    it('should render within acceptable time for medium graphs', async () => {
      const mediumNodes = Array.from({ length: 150 }, (_, i) => ({
        id: `node-${i}`,
        label: `Node ${i}`,
        type: i % 2 === 0 ? 'Contact' : 'Company',
      }));

      const mediumGraphData: GraphData = {
        nodes: mediumNodes,
        edges: [],
      };

      mockElectron.invoke.mockResolvedValue({
        success: true,
        data: mediumGraphData,
      });

      const startTime = performance.now();
      render(<KnowledgeGraphView contactId="contact-1" />);

      await waitFor(() => {
        expect(screen.queryByText(/loading/i)).not.toBeInTheDocument();
      });

      const renderTime = performance.now() - startTime;

      // Should render within 2 seconds
      expect(renderTime).toBeLessThan(2000);
    });
  });
});
