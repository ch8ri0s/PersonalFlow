// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../../hooks';
import { GraphNode, GraphEdge } from './types';

interface NodeDetailsPanelProps {
  node: GraphNode;
  connections: {
    node: GraphNode;
    edge: GraphEdge;
  }[];
  onClose: () => void;
  /** True when this node is identified as a bridge contact (high betweenness centrality) */
  isBridge?: boolean;
  /** Number of distinct communities this bridge connects */
  communityCount?: number;
}

export const NodeDetailsPanel: React.FC<NodeDetailsPanelProps> = ({
  node,
  connections,
  onClose,
  isBridge,
  communityCount,
}) => {
  const { tGraphMode } = useTranslation();

  // Get a formatted connection label
  const getConnectionLabel = (edge: GraphEdge, connectedNode: GraphNode) => {
    // Set default label based on edge type
    let label = edge.type.replace(/_/g, ' ');

    // Use edge label if available
    if (edge.label) {
      label = edge.label;
    }

    // Add node label
    return `${label} ${connectedNode.label}`;
  };

  return (
    <div className="node-details-panel">
      <div className="node-details-header">
        <div className={`node-type-indicator ${node.type}`}></div>
        <div className="node-title">{node.label}</div>
        <button className="close-button" onClick={onClose}>
          ×
        </button>
      </div>

      {/* Bridge contact indicator */}
      {isBridge && (
        <div
          className="bridge-indicator"
          title={
            communityCount != null && communityCount > 0
              ? tGraphMode('nodeDetails.connectsCommunities', {
                  count: communityCount,
                })
              : tGraphMode('nodeDetails.bridgeContact')
          }
          aria-label={
            communityCount != null && communityCount > 0
              ? tGraphMode('nodeDetails.connectsCommunities', {
                  count: communityCount,
                })
              : tGraphMode('nodeDetails.bridgeContact')
          }
        >
          ◈{' '}
          {communityCount != null && communityCount > 0
            ? tGraphMode('nodeDetails.connectsCommunities', {
                count: communityCount,
              })
            : tGraphMode('nodeDetails.bridgeContact')}
        </div>
      )}

      {/* Node properties (extracted from data object) */}
      {node.data && (
        <div className="node-properties">
          {Object.entries(node.data).map(([key, value]) => (
            <div key={key} className="node-property">
              <div className="property-label">{key.replace(/_/g, ' ')}:</div>
              <div className="property-value">{String(value)}</div>
            </div>
          ))}
        </div>
      )}

      {/* Connections */}
      {connections.length > 0 && (
        <div className="connections-list">
          <div className="connections-header">
            {tGraphMode('nodeDetails.connections', {
              count: connections.length,
            })}
          </div>
          {connections.map((conn) => (
            <div
              key={`${conn.edge.source}-${conn.edge.target}-${conn.edge.type}`}
              className="connection-item"
            >
              • {getConnectionLabel(conn.edge, conn.node)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
