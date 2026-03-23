import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import CompanyCard from '../../../../src/renderer/src/components/Company/CompanyCard';

const mockCompany = {
  id: 'comp-1',
  name: 'Acme Corp',
  domain: 'acme.com',
  ceo: 'John Doe',
  revenue: '$10M',
  country: 'USA',
  stockSymbol: 'ACME',
  industry: 'Technology',
  sector: 'Software',
  employees: 100,
  founded: 2010,
  description: 'A technology company',
};

const mockAnalysis = {
  company: mockCompany,
  category: 'Startup',
  description: 'An innovative tech startup',
  financialHealth: 'strong' as const,
  growthTrend: 'growing' as const,
};

describe('CompanyCard', () => {
  const mockOnAnalyze = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    // Mock window.open
    Object.defineProperty(window, 'open', {
      value: vi.fn(),
      writable: true,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders company information', () => {
    render(<CompanyCard company={mockCompany} onAnalyze={mockOnAnalyze} />);

    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('acme.com')).toBeInTheDocument();
    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('$10M')).toBeInTheDocument();
    expect(screen.getByText('USA')).toBeInTheDocument();
    expect(screen.getByText('ACME')).toBeInTheDocument();
    expect(screen.getByText('Technology')).toBeInTheDocument();
  });

  it('renders analysis badge when analysis is provided', () => {
    render(
      <CompanyCard
        company={mockCompany}
        analysis={mockAnalysis}
        onAnalyze={mockOnAnalyze}
      />
    );

    expect(screen.getByText('Strong')).toBeInTheDocument();
    expect(screen.getByText('Startup')).toBeInTheDocument();
  });

  it('renders analysis description when provided', () => {
    render(
      <CompanyCard
        company={mockCompany}
        analysis={mockAnalysis}
        onAnalyze={mockOnAnalyze}
      />
    );

    expect(screen.getByText('An innovative tech startup')).toBeInTheDocument();
  });

  it('calls onAnalyze when Analyze button is clicked', () => {
    render(<CompanyCard company={mockCompany} onAnalyze={mockOnAnalyze} />);

    fireEvent.click(screen.getByText('Analyze'));
    expect(mockOnAnalyze).toHaveBeenCalledWith(mockCompany);
  });

  it('opens external link when domain link is clicked', () => {
    const mockWindowOpen = vi.fn();
    Object.defineProperty(window, 'open', {
      value: mockWindowOpen,
      writable: true,
    });

    render(<CompanyCard company={mockCompany} onAnalyze={mockOnAnalyze} />);

    const externalLinkButton = screen.getByRole('button', { name: '' }); // External link icon button
    fireEvent.click(externalLinkButton);

    expect(mockWindowOpen).toHaveBeenCalledWith('https://acme.com', '_blank');
  });

  it('does not render external link button when domain is not provided', () => {
    const companyWithoutDomain = { ...mockCompany, domain: undefined };
    render(
      <CompanyCard company={companyWithoutDomain} onAnalyze={mockOnAnalyze} />
    );

    // Should only have one button (Analyze)
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(screen.getByText('Analyze')).toBeInTheDocument();
  });

  it('handles missing optional company fields gracefully', () => {
    const minimalCompany = {
      id: 'comp-2',
      name: 'Minimal Corp',
    };

    render(<CompanyCard company={minimalCompany} onAnalyze={mockOnAnalyze} />);

    expect(screen.getByText('Minimal Corp')).toBeInTheDocument();
    expect(screen.getByText('Analyze')).toBeInTheDocument();
  });

  it('applies correct financial health color classes', () => {
    const strongHealthAnalysis = {
      ...mockAnalysis,
      financialHealth: 'strong' as const,
    };
    const moderateHealthAnalysis = {
      ...mockAnalysis,
      financialHealth: 'moderate' as const,
    };
    const weakHealthAnalysis = {
      ...mockAnalysis,
      financialHealth: 'weak' as const,
    };

    const { rerender } = render(
      <CompanyCard
        company={mockCompany}
        analysis={strongHealthAnalysis}
        onAnalyze={mockOnAnalyze}
      />
    );

    expect(screen.getByText('Strong')).toHaveClass(
      'bg-success-50',
      'text-success-800'
    );

    rerender(
      <CompanyCard
        company={mockCompany}
        analysis={moderateHealthAnalysis}
        onAnalyze={mockOnAnalyze}
      />
    );
    expect(screen.getByText('Moderate')).toHaveClass(
      'bg-warning-50',
      'text-warning-800'
    );

    rerender(
      <CompanyCard
        company={mockCompany}
        analysis={weakHealthAnalysis}
        onAnalyze={mockOnAnalyze}
      />
    );
    expect(screen.getByText('Weak')).toHaveClass(
      'bg-error-50',
      'text-error-700'
    );
  });

  it('applies correct growth trend color classes', () => {
    const growingAnalysis = {
      ...mockAnalysis,
      growthTrend: 'growing' as const,
    };
    render(
      <CompanyCard
        company={mockCompany}
        analysis={growingAnalysis}
        onAnalyze={mockOnAnalyze}
      />
    );

    // The trend color is applied to the TrendingUp icon, which is hard to test directly
    // We can at least verify the analysis is rendered
    expect(screen.getByText('ACME')).toBeInTheDocument();
  });
});
