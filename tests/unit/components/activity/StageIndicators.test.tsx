import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StageIndicators } from '../../../../src/renderer/src/components/activity/StageIndicators';

describe('StageIndicators', () => {
  it('renders correct number of stages', () => {
    render(
      <StageIndicators
        workflowType="gmail_scan"
        completedStages={1}
        totalStages={3}
        currentStage="Extract"
      />
    );

    const stages = screen.getAllByRole('img');
    expect(stages).toHaveLength(3);
  });

  it('marks completed stages with filled circle aria label', () => {
    render(
      <StageIndicators
        workflowType="gmail_scan"
        completedStages={2}
        totalStages={3}
        currentStage="Suggest"
      />
    );

    const stages = screen.getAllByRole('img');
    // aria-label format: "Stage 1 of 3: Scanning, Completed"
    expect(stages[0]).toHaveAttribute(
      'aria-label',
      expect.stringContaining('Completed')
    );
    expect(stages[1]).toHaveAttribute(
      'aria-label',
      expect.stringContaining('Completed')
    );
  });

  it('marks current stage with running status', () => {
    render(
      <StageIndicators
        workflowType="gmail_scan"
        completedStages={1}
        totalStages={3}
        currentStage="Extract"
      />
    );

    const stages = screen.getAllByRole('img');
    // Stage 2 (index 1) should be the current running stage
    expect(stages[1]).toHaveAttribute(
      'aria-label',
      expect.stringContaining('Running')
    );
  });

  it('uses workflow-specific stage names', () => {
    render(
      <StageIndicators
        workflowType="gmail_scan"
        completedStages={0}
        totalStages={3}
        currentStage="Scanning"
      />
    );

    expect(screen.getByText('Scanning')).toBeInTheDocument();
    expect(screen.getByText('Extract')).toBeInTheDocument();
    expect(screen.getByText('Suggest')).toBeInTheDocument();
  });

  it('falls back to generic stage names for unknown workflow types', () => {
    render(
      <StageIndicators
        workflowType="unknown_workflow"
        completedStages={0}
        totalStages={2}
        currentStage={null}
      />
    );

    const stages = screen.getAllByRole('img');
    expect(stages).toHaveLength(2);
  });

  it('renders arrow separators between stages', () => {
    const { container } = render(
      <StageIndicators
        workflowType="gmail_scan"
        completedStages={1}
        totalStages={3}
        currentStage="Extract"
      />
    );

    // Arrow separators are aria-hidden spans
    const arrows = container.querySelectorAll('[aria-hidden="true"]');
    // 2 arrows + completed circle + spinner = at least 2 arrows
    expect(arrows.length).toBeGreaterThanOrEqual(2);
  });

  it('uses both shape and color for accessibility (filled vs empty circles)', () => {
    const { container } = render(
      <StageIndicators
        workflowType="gmail_scan"
        completedStages={1}
        totalStages={3}
        currentStage="Extract"
      />
    );

    // Completed stage uses filled circle character ●
    const filledCircles = container.querySelectorAll('.text-success-600');
    expect(filledCircles.length).toBeGreaterThanOrEqual(1);

    // Pending stage uses empty circle character ○
    const emptyCircles = container.querySelectorAll(
      '.text-muted-foreground\\/50'
    );
    expect(emptyCircles.length).toBeGreaterThanOrEqual(1);
  });
});
