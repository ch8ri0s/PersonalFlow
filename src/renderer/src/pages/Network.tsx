// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from '../hooks';
import { useNetworkSearch } from '../hooks/domain/useNetworkSearch';
import { annotateSearchResults } from '../components/RelationshipGraph/graphSearchVisibility';
import type { GraphFocusHandle } from '../components/RelationshipGraph/KnowledgeGraphView';
import { NetworkHeader } from './Network/NetworkHeader';
import { NetworkControls } from './Network/NetworkControls';
import { NetworkGraphContainer } from './Network/NetworkGraphContainer';
import { useBootstrapEntity } from './Network/useBootstrapEntity';
import { useNetworkState } from './Network/useNetworkState';

const degreeOptions = [1, 2, 3];

type SearchEntity = {
  id: string;
  name: string;
  type: string;
  isSemanticOnly: boolean;
};

const Network: React.FC = () => {
  const { tNetwork, tCommon, t } = useTranslation();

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

  const [searchQuery, setSearchQuery] = useState('');
  const [showResults, setShowResults] = useState(false);

  // Wire to the global hybrid+fallback hook. The hook handles its own
  // debounce (200ms), 500ms timeout, and SERVICE_UNAVAILABLE/RATE_LIMIT
  // demotion to the fullText lane.
  const {
    results: hybridResults,
    isSearching,
    fallbackUsed,
    error,
  } = useNetworkSearch(searchQuery);

  // Adapt HybridSearchResult[] -> the {id, name, type, isSemanticOnly} shape
  // SearchInput consumes. Semantic-only rows are those present in the vector
  // ranking but absent from the BM25 ranking (Scenario 8).
  const results = useMemo<SearchEntity[]>(() => {
    return hybridResults.map((r) => ({
      id: r.entity.id,
      name: r.entity.name || tNetwork('untitled'),
      type: r.entity.type || tNetwork('entity'),
      isSemanticOnly: r.vector_rank !== undefined && r.bm25_rank === undefined,
    }));
  }, [hybridResults, tNetwork]);

  // Surface results panel as soon as the user types (so skeletons render).
  // Hides only on explicit clear or selection.
  React.useEffect(() => {
    if (searchQuery.length > 0) setShowResults(true);
  }, [searchQuery]);

  useBootstrapEntity({ selectedEntityId, setSelectedEntityId });

  // ── Focus seam (Story 61.4) ────────────────────────────────────────────────
  // Owned here because SearchInput and the graph are siblings, not parent and
  // child. `graphRevision` re-keys the annotation memo: visibility is pulled
  // through a ref, and refs do not re-render.
  const graphFocusRef = useRef<GraphFocusHandle | null>(null);
  const [graphRevision, setGraphRevision] = useState(0);

  const annotatedResults = useMemo(
    () =>
      annotateSearchResults(results, graphFocusRef.current?.isEntityVisible),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [results, graphRevision]
  );

  const handlePickEntity = useCallback(
    (entity: { id: string; name: string; type: string }) => {
      setSelectedEntityId(entity.id);
      setShowResults(false);
      setSearchQuery(entity.name);
      // Deliberately NOT refresh(): that remount discards the frozen layout
      // Story 61.1 built. Selecting a result runs the canvas's own click path,
      // and is a no-op when the match is not in the current view.
      graphFocusRef.current?.focusEntity(entity.id);
    },
    [setSelectedEntityId]
  );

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
        searchResults={annotatedResults}
        showResults={showResults}
        searching={isSearching}
        fallbackUsed={fallbackUsed}
        searchError={error}
        onPickEntity={handlePickEntity}
        onSearchFocus={() => results.length && setShowResults(true)}
        tNetwork={tNetwork}
        t={t}
      />

      <div key={refreshKey}>
        <NetworkGraphContainer
          selectedRelations={selectedRelations}
          graphFocusRef={graphFocusRef}
          onGraphRevisionChange={setGraphRevision}
        />
      </div>
    </div>
  );
};

export default Network;
