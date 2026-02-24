// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { DepthControl } from './components/DepthControl';
import { RelationsFilter } from './components/RelationsFilter';
import { SearchInput } from './components/SearchInput';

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
  searchResults: Array<{ id: string; name: string; type: string }>;
  showResults: boolean;
  searching: boolean;
  onPickEntity: (entity: { id: string; name: string; type: string }) => void;
  onSearchFocus: () => void;
  tNetwork: (key: string) => string;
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
  onPickEntity,
  onSearchFocus,
  tNetwork,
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
        onPickEntity={onPickEntity}
        onSearchFocus={onSearchFocus}
        tNetwork={tNetwork}
      />
    </div>
  );
};
