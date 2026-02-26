/**
 * Knowledge Graph View Helpers
 *
 * Extracted from KnowledgeGraphView.tsx to keep the main component under
 * the ESLint max-lines limit. Contains the inline legend, node/edge type
 * config maps, and development mock data.
 */

import React from 'react';
import { formatRelationLabel } from '../../utils/relationshipTransformers';
import type { GraphData } from './ReactFlowGraph';

// ─── Inline Legend (simple version used by KnowledgeGraphView) ────────────────

interface InlineGraphLegendProps {
  nodeTypes: { type: string; label: string; color: string }[];
  edgeTypes: { type: string; label: string; color: string }[];
}

export const InlineGraphLegend: React.FC<InlineGraphLegendProps> = ({
  nodeTypes,
  edgeTypes,
}) => {
  return (
    <div className="legend">
      <div className="legend-title">Legend</div>
      <div className="legend-items">
        {nodeTypes.map((type) => (
          <div key={`node-${type.type}`} className="legend-item">
            <div
              className="legend-color"
              style={{ backgroundColor: type.color }}
            ></div>
            <div className="legend-label">{type.label}</div>
          </div>
        ))}

        {edgeTypes.map((type) => (
          <div key={`edge-${type.type}`} className="legend-item">
            <div
              className="legend-color"
              style={{
                backgroundColor: type.color,
                width: '14px',
                height: '3px',
                borderRadius: '0',
              }}
            ></div>
            <div className="legend-label">{type.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ─── Node type configs ───────────────────────────────────────────────────────

const NODE_TYPE_CONFIGS: Record<string, { label: string; color: string }> = {
  person: { label: 'Person', color: '#4f46e5' },
  company: { label: 'Company', color: '#9333ea' },
  skill: { label: 'Skill', color: '#059669' },
  topic: { label: 'Topic', color: '#dc2626' },
  event: { label: 'Event', color: '#ea580c' },
  project: { label: 'Project', color: '#7c3aed' },
  location: { label: 'Location', color: '#0891b2' },
};

export function getNodeTypeConfig(type: string): {
  label: string;
  color: string;
} {
  if (!type) return { label: 'Unknown', color: '#64748b' };
  return (
    NODE_TYPE_CONFIGS[type] || {
      label: type.charAt(0).toUpperCase() + type.slice(1),
      color: '#64748b',
    }
  );
}

// ─── Edge type configs ───────────────────────────────────────────────────────

const EDGE_TYPE_CONFIGS: Record<string, { label: string; color: string }> = {
  employee_of: { label: 'Employment', color: 'rgba(79, 70, 229, 0.6)' },
  former_employee_of: {
    label: 'Former employment',
    color: 'rgba(79, 70, 229, 0.3)',
  },
  colleagues: { label: 'Colleagues', color: 'rgba(37, 99, 235, 0.6)' },
  former_colleagues: {
    label: 'Former colleagues',
    color: 'rgba(37, 99, 235, 0.3)',
  },
  manager_of: { label: 'Management', color: 'rgba(220, 38, 38, 0.6)' },
  reports_to: { label: 'Reports to', color: 'rgba(220, 38, 38, 0.3)' },
  expert_in: { label: 'Expertise', color: 'rgba(5, 150, 105, 0.6)' },
  interested_in: { label: 'Interest', color: 'rgba(5, 150, 105, 0.4)' },
  works_with: { label: 'Collaboration', color: 'rgba(147, 51, 234, 0.6)' },
  partner_with: { label: 'Partnership', color: 'rgba(234, 88, 12, 0.6)' },
};

export function getEdgeTypeConfig(type: string): {
  label: string;
  color: string;
} {
  if (!type) return { label: 'Unknown', color: 'rgba(100, 116, 139, 0.5)' };
  return (
    EDGE_TYPE_CONFIGS[type] || {
      label: formatRelationLabel(type),
      color: 'rgba(100, 116, 139, 0.5)',
    }
  );
}

// ─── Mock data fallback for development ──────────────────────────────────────

export function getMockGraphData(): GraphData {
  return {
    nodes: [
      {
        id: 'person1',
        label: 'John Doe',
        type: 'person',
        data: {
          contact: {
            id: 'person1',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
          metadata: { position: 'CEO' },
        },
      },
      {
        id: 'company1',
        label: 'Example Inc.',
        type: 'company',
        data: {
          company: {
            id: 'company1',
            name: 'Example Inc.',
            industry: 'Technology',
          },
        },
        size: 25,
      },
    ],
    edges: [
      {
        id: 'edge1',
        source: 'person1',
        target: 'company1',
        type: 'employee_of',
        label: 'Works at',
      },
    ],
  };
}
