// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { ConfidenceIndicator } from '../ConfidenceIndicator';
import type { Relationship } from '../RelationshipDiscovery.types';

interface RelationshipItemProps {
  relationship: Relationship;
  onSaveRelationship?: (relationshipId: string) => void;
  onIgnoreRelationship?: (relationshipId: string) => void;
  getTestId: (suffix: string) => string;
}

const getRelationshipTypeLabel = (type: string): string => {
  switch (type) {
    case 'colleague':
      return 'Current colleague';
    case 'former_colleague':
      return 'Former colleague';
    case 'manager':
      return 'Manager';
    case 'report':
      return 'Direct report';
    case 'partner':
      return 'Business partner';
    default:
      return type.replace(/_/g, ' ');
  }
};

const getJobInfo = (relationship: Relationship): React.ReactNode => {
  const { jobTitle, company } = relationship.person;

  if (jobTitle && company) {
    return (
      <span>
        {' '}
        • {jobTitle} at {company}
      </span>
    );
  }

  if (jobTitle) {
    return <span> • {jobTitle}</span>;
  }

  if (company) {
    return <span> • {company}</span>;
  }

  return null;
};

export const RelationshipItem: React.FC<RelationshipItemProps> = ({
  relationship,
  onSaveRelationship,
  onIgnoreRelationship,
  getTestId,
}) => {
  const itemTestId = getTestId(`item-${relationship.id}`);
  const showActions = onSaveRelationship || onIgnoreRelationship;

  return (
    <div
      key={relationship.id}
      data-testid={itemTestId}
      className="relationship-item"
    >
      <div
        data-testid={`${itemTestId}-content`}
        className="relationship-content"
      >
        <div
          data-testid={`${itemTestId}-person`}
          className="relationship-person"
        >
          <div data-testid={`${itemTestId}-avatar`} className="person-avatar">
            {relationship.person.name.charAt(0).toUpperCase()}
          </div>
          <div data-testid={`${itemTestId}-info`} className="person-info">
            <div data-testid={`${itemTestId}-name`} className="person-name">
              {relationship.person.name}
            </div>
            <div
              data-testid={`${itemTestId}-type`}
              className="relationship-type"
            >
              {getRelationshipTypeLabel(relationship.type)}
              {getJobInfo(relationship)}
            </div>
          </div>
        </div>

        <div
          data-testid={`${itemTestId}-confidence`}
          className="relationship-confidence"
        >
          <ConfidenceIndicator
            score={relationship.confidence}
            size="small"
            showLabel={false}
            data-testid={`${itemTestId}-confidence-indicator`}
          />
          <span
            data-testid={`${itemTestId}-confidence-value`}
            className="confidence-value"
          >
            {Math.round(relationship.confidence * 100)}%
          </span>
        </div>
      </div>

      {showActions && (
        <div
          data-testid={`${itemTestId}-actions`}
          className="relationship-actions"
        >
          {onSaveRelationship && (
            <button
              data-testid={`${itemTestId}-save`}
              className="save-relationship-btn"
              onClick={() => onSaveRelationship(relationship.id)}
            >
              Save
            </button>
          )}
          {onIgnoreRelationship && (
            <button
              data-testid={`${itemTestId}-ignore`}
              className="ignore-relationship-btn"
              onClick={() => onIgnoreRelationship(relationship.id)}
            >
              Ignore
            </button>
          )}
        </div>
      )}
    </div>
  );
};
