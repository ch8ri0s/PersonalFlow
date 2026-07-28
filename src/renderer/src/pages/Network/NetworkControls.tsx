// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { DepthControl } from './components/DepthControl';
import { RelationsFilter } from './components/RelationsFilter';
import { SearchInput } from './components/SearchInput';
import type { SearchError } from '../../hooks/domain/useNetworkSearch';

interface NetworkControlsProps {
  degrees: number;
  degreeOptions: number[];
  onDegreesChange: (degree: number) => void;
  selectedRelations: string[];
  relationTypeOptions: { value: string; label: string }[];
  onToggleRelation: (relation: string) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onClearSearch: () => void;
  searchResults: Array<{
    id: string;
    name: string;
    type: string;
    isSemanticOnly: boolean;
    /** Match exists but is hidden in the current graph mode (Story 61.4). */
    notInThisView?: boolean;
  }>;
  showResults: boolean;
  searching: boolean;
  fallbackUsed: boolean;
  searchError: SearchError | null;
  onPickEntity: (entity: { id: string; name: string; type: string }) => void;
  onSearchFocus: () => void;
  tNetwork: (key: string) => string;
  t: (key: string, params?: Record<string, any>) => string;
}

export const NetworkControls: React.FC<NetworkControlsProps> = ({
  degrees,
  degreeOptions,
  onDegreesChange,
  selectedRelations,
  relationTypeOptions,
  onToggleRelation,
  searchQuery,
  onSearchChange,
  onClearSearch,
  searchResults,
  showResults,
  searching,
  fallbackUsed,
  searchError,
  onPickEntity,
  onSearchFocus,
  tNetwork,
  t,
}) => {
  return (
    <div
      className="flex flex-wrap items-center gap-3 px-1"
      data-testid="page-network-controls"
    >
      <DepthControl
        degrees={degrees}
        degreeOptions={degreeOptions}
        onDegreesChange={onDegreesChange}
        tNetwork={tNetwork}
      />

      <RelationsFilter
        selectedRelations={selectedRelations}
        relationTypeOptions={relationTypeOptions}
        onToggleRelation={onToggleRelation}
        tNetwork={tNetwork}
      />

      <SearchInput
        searchQuery={searchQuery}
        onSearchChange={onSearchChange}
        onClearSearch={onClearSearch}
        searchResults={searchResults}
        showResults={showResults}
        searching={searching}
        fallbackUsed={fallbackUsed}
        searchError={searchError}
        onPickEntity={onPickEntity}
        onSearchFocus={onSearchFocus}
        tNetwork={tNetwork}
        t={t}
      />
    </div>
  );
};
