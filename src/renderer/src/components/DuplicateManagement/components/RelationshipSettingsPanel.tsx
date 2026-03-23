// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FaCog } from 'react-icons/fa';
import type { RelationshipHandling } from '../../../../../contracts/dedup/merge-operations.contract';
import { RelationshipMergeSelector } from '../RelationshipMergeSelector';

interface RelationshipSettingsPanelProps {
  isOpen: boolean;
  onToggle: () => void;
  relationshipHandling: RelationshipHandling;
  onChange: (handling: RelationshipHandling) => void;
  disabled: boolean;
}

export const RelationshipSettingsPanel: React.FC<
  RelationshipSettingsPanelProps
> = ({ isOpen, onToggle, relationshipHandling, onChange, disabled }) => (
  <div
    className="rounded-lg border"
    data-testid="relationship-settings-section"
  >
    <button
      onClick={onToggle}
      className="w-full flex items-center justify-between p-4 hover:bg-muted/50 transition-colors"
      data-testid="relationship-settings-toggle"
    >
      <div className="flex items-center gap-2">
        <FaCog className="h-4 w-4 text-muted-foreground" />
        <span className="font-medium">Relationship Merge Settings</span>
      </div>
      <span className="text-sm text-muted-foreground">
        {isOpen ? 'Hide' : 'Show'} options
      </span>
    </button>
    {isOpen && (
      <div className="border-t p-4">
        <RelationshipMergeSelector
          relationshipHandling={relationshipHandling}
          onChange={onChange}
          disabled={disabled}
        />
      </div>
    )}
  </div>
);
