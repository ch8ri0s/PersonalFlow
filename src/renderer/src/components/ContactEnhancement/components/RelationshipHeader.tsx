// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface RelationshipHeaderProps {
  onViewGraph?: () => void;
  getTestId: (suffix: string) => string;
}

export const RelationshipHeader: React.FC<RelationshipHeaderProps> = ({
  onViewGraph,
  getTestId,
}) => {
  return (
    <div data-testid={getTestId('header')} className="relationship-header">
      <h3 data-testid={getTestId('title')} className="relationship-title">
        Discovered Relationships
      </h3>
      {onViewGraph && (
        <button
          data-testid={getTestId('view-graph')}
          className="view-graph-btn"
          onClick={onViewGraph}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="18" cy="5" r="3"></circle>
            <circle cx="6" cy="12" r="3"></circle>
            <circle cx="18" cy="19" r="3"></circle>
            <line x1="8.59" y1="13.51" x2="15.42"
y2="17.49"></line>
            <line x1="15.41" y1="6.51" x2="8.59"
y2="10.49"></line>
          </svg>
          View Graph
        </button>
      )}
    </div>
  );
};
