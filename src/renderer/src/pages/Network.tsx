// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../hooks';
import { NetworkHeader } from './Network/NetworkHeader';
import { NetworkControls } from './Network/NetworkControls';
import { NetworkGraphContainer } from './Network/NetworkGraphContainer';
import { useNetworkSearch } from './Network/useNetworkSearch';
import { useBootstrapEntity } from './Network/useBootstrapEntity';
import { useNetworkState } from './Network/useNetworkState';

const degreeOptions = [1, 2, 3];

const Network: React.FC = () => {
  const { tNetwork, tCommon } = useTranslation();

  const {
    degrees,
    setDegrees,
    selectedRelations,
    toggleRelation,
    refreshKey,
    refresh,
    selectedEntityId,
    setSelectedEntityId,
    relationTypeOptions,
  } = useNetworkState(tNetwork);

  const {
    searchQuery,
    setSearchQuery,
    searching,
    results,
    showResults,
    setShowResults,
  } = useNetworkSearch({ tNetwork });

  useBootstrapEntity({ selectedEntityId, setSelectedEntityId });

  const handlePickEntity = (entity: {
    id: string;
    name: string;
    type: string;
  }) => {
    setSelectedEntityId(entity.id);
    setShowResults(false);
    setSearchQuery(entity.name);
    refresh();
  };

  const clearSelection = () => {
    setSelectedEntityId(null);
    setSearchQuery('');
    setShowResults(false);
    refresh();
  };

  return (
    <div className="flex flex-col gap-6 p-1" data-testid="page-network">
      <NetworkHeader
        tNetwork={tNetwork}
        tCommon={tCommon}
        onRefresh={refresh}
      />

      <NetworkControls
        degrees={degrees}
        degreeOptions={degreeOptions}
        onDegreesChange={setDegrees}
        selectedRelations={selectedRelations}
        relationTypeOptions={relationTypeOptions}
        onToggleRelation={toggleRelation}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onClearSearch={clearSelection}
        searchResults={results}
        showResults={showResults}
        searching={searching}
        onPickEntity={handlePickEntity}
        onSearchFocus={() => results.length && setShowResults(true)}
        tNetwork={tNetwork}
      />

      <div key={refreshKey}>
        <NetworkGraphContainer
          selectedEntityId={selectedEntityId}
          degrees={degrees}
          selectedRelations={selectedRelations}
          tNetwork={tNetwork}
        />
      </div>
    </div>
  );
};

export default Network;
