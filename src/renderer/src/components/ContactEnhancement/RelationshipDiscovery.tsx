import React from 'react';
import { ConfidenceIndicator } from './ConfidenceIndicator';

export interface Relationship {
  id: string;
  type: 'colleague' | 'former_colleague' | 'manager' | 'report' | 'partner' | string;
  person: {
    id?: string;
    name: string;
    job_title?: string;
    company?: string;
  };
  confidence: number;
}

interface RelationshipDiscoveryProps {
  relationships: Relationship[];
  onViewGraph?: () => void;
  onIgnoreRelationship?: (relationshipId: string) => void;
  onSaveRelationship?: (relationshipId: string) => void;
}

export const RelationshipDiscovery: React.FC<RelationshipDiscoveryProps> = ({
  relationships,
  onViewGraph,
  onIgnoreRelationship,
  onSaveRelationship
}) => {
  if (!relationships || relationships.length === 0) {
    return (
      <div className="no-relationships">
        No relationships discovered.
      </div>
    );
  }

  // Get relationship type label
  const getRelationshipTypeLabel = (type: string): string => {
    switch (type) {
      case 'colleague': return 'Current colleague';
      case 'former_colleague': return 'Former colleague';
      case 'manager': return 'Manager';
      case 'report': return 'Direct report';
      case 'partner': return 'Business partner';
      default: return type.replace(/_/g, ' ');
    }
  };

  return (
    <div className="relationship-discovery">
      <div className="relationship-header">
        <h3 className="relationship-title">Discovered Relationships</h3>
        {onViewGraph && (
          <button 
            className="view-graph-btn"
            onClick={onViewGraph}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"
viewBox="0 0 24 24" fill="none" stroke="currentColor"
strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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
      
      <div className="relationship-list">
        {relationships.map((relationship) => (
          <div key={relationship.id} className="relationship-item">
            <div className="relationship-content">
              <div className="relationship-person">
                <div className="person-avatar">
                  {relationship.person.name.charAt(0).toUpperCase()}
                </div>
                <div className="person-info">
                  <div className="person-name">{relationship.person.name}</div>
                  <div className="relationship-type">
                    {getRelationshipTypeLabel(relationship.type)}
                    {relationship.person.job_title && relationship.person.company && (
                      <span> • {relationship.person.job_title} at {relationship.person.company}</span>
                    )}
                    {relationship.person.job_title && !relationship.person.company && (
                      <span> • {relationship.person.job_title}</span>
                    )}
                    {!relationship.person.job_title && relationship.person.company && (
                      <span> • {relationship.person.company}</span>
                    )}
                  </div>
                </div>
              </div>
              
              <div className="relationship-confidence">
                <ConfidenceIndicator 
                  score={relationship.confidence} 
                  size="small" 
                  showLabel={false} 
                />
                <span className="confidence-value">
                  {Math.round(relationship.confidence * 100)}%
                </span>
              </div>
            </div>
            
            {(onSaveRelationship || onIgnoreRelationship) && (
              <div className="relationship-actions">
                {onSaveRelationship && (
                  <button 
                    className="save-relationship-btn"
                    onClick={() => onSaveRelationship(relationship.id)}
                  >
                    Save
                  </button>
                )}
                {onIgnoreRelationship && (
                  <button 
                    className="ignore-relationship-btn"
                    onClick={() => onIgnoreRelationship(relationship.id)}
                  >
                    Ignore
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};