import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EnhancedGraphView } from '../components/RelationshipGraph/EnhancedGraphView';
import { Button } from '../components/ui/button';
import { RefreshCw, SlidersHorizontal, Filter, Search, X } from 'lucide-react';
import { logger } from '../utils/logger';
import { useTranslation } from '../hooks/useTranslation';

const degreeOptions = [1, 2, 3];

type SearchEntity = { id: string; name: string; type: string };

const Reports: React.FC = () => {
  const { tNetwork, tCommon } = useTranslation();

  const relationTypeOptions: { value: string; label: string }[] = [
    { value: 'employee_of', label: tNetwork('worksAt') },
    { value: 'colleague_of', label: tNetwork('colleagues') },
    { value: 'manager_of', label: tNetwork('managerOf') },
    { value: 'reports_to', label: tNetwork('reportsTo') },
    { value: 'interacted_with', label: tNetwork('interactedWith') },
  ];
  const [degrees, setDegrees] = useState<number>(2);
  const [selectedRelations, setSelectedRelations] = useState<string[]>([
    'employee_of',
    'colleague_of',
    'interacted_with',
  ]);
  const [refreshKey, setRefreshKey] = useState<number>(0);

  // Graph centering state
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchEntity[]>([]);
  const [showResults, setShowResults] = useState(false);
  const debounceRef = useRef<number | undefined>(undefined);

  const toggleRelation = (relation: string) => {
    setSelectedRelations((prev) =>
      prev.includes(relation)
        ? prev.filter((r) => r !== relation)
        : [...prev, relation]
    );
  };

  // Bootstrap a default entity to center on, if available
  useEffect(() => {
    const bootstrapCenter = async () => {
      try {
        if (window.api?.getEntityStats) {
          const stats = await window.api.getEntityStats();
          if (stats?.success && stats.data) {
            const primary =
              (stats.data as any).primaryEntityId ||
              (stats.data as any).mostConnectedEntityId;
            const top = Array.isArray((stats.data as any).topEntities)
              ? (stats.data as any).topEntities[0]?.id
              : undefined;
            const chosen = primary || top;
            if (chosen) {
              setSelectedEntityId(chosen);
              return;
            }
          }
        }
        if (window.api?.searchEntities) {
          const res = await window.api.searchEntities({ text: '', limit: 1 });
          if (res?.success && Array.isArray(res.data) && res.data[0]?.id) {
            setSelectedEntityId(res.data[0].id);
            return;
          }
        }
      } catch (err) {
        logger.error('Failed to bootstrap default graph entity', {
          error: err,
        });
      }
    };

    if (!selectedEntityId) {
      bootstrapCenter();
    }
  }, [selectedEntityId]);

  // Debounced search
  useEffect(() => {
    if (!searchQuery) {
      setResults([]);
      setShowResults(false);
      return;
    }

    setSearching(true);

    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }

    debounceRef.current = window.setTimeout(async () => {
      try {
        if (!window.api?.searchEntities) return;
        const res = await window.api.searchEntities({
          text: searchQuery,
          limit: 8,
        });
        if (res?.success && Array.isArray(res.data)) {
          const mapped = res.data.map((e: any) => ({
            id: e.id,
            name: e.name || e.title || tNetwork('untitled'),
            type: e.type || tNetwork('entity'),
          }));
          setResults(mapped);
          setShowResults(true);
        } else {
          setResults([]);
          setShowResults(false);
        }
      } catch (err) {
        logger.error('Search failed', { error: err });
        setResults([]);
        setShowResults(false);
      } finally {
        setSearching(false);
      }
    }, 250);

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [searchQuery]);

  const handlePickEntity = (entity: SearchEntity) => {
    setSelectedEntityId(entity.id);
    setShowResults(false);
    setSearchQuery(entity.name);
    setRefreshKey((k) => k + 1);
  };

  const clearSelection = () => {
    setSelectedEntityId(null);
    setSearchQuery('');
    setResults([]);
    setShowResults(false);
    setRefreshKey((k) => k + 1);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Header: monochrome, no borders/shadows */}
      <div className="px-1">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-[15px] font-medium text-gray-900 dark:text-gray-100">
              {tNetwork('title')}
            </h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {tNetwork('description')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              onClick={() => setRefreshKey((k) => k + 1)}
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-gray-700 dark:text-gray-300"
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              {tCommon('refresh')}
            </Button>
          </div>
        </div>
      </div>

      {/* Controls strip: no borders/shadows, monochrome */}
      <div className="flex flex-wrap items-center gap-3 px-1">
        {/* Depth segment control */}
        <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
          <SlidersHorizontal className="h-4 w-4" />
          <span className="text-sm">{tNetwork('depth')}</span>
          <div className="flex items-center gap-1">
            {degreeOptions.map((d) => {
              const active = degrees === d;
              return (
                <button
                  key={d}
                  onClick={() => setDegrees(d)}
                  className={[
                    'h-7 px-2 rounded-md text-xs',
                    active
                      ? 'bg-gray-200 dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                      : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800',
                  ].join(' ')}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>

        {/* Relations chips */}
        <div className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
          <Filter className="h-4 w-4" />
          <span className="text-sm">{tNetwork('relations')}</span>
          <div className="flex flex-wrap items-center gap-1">
            {relationTypeOptions.map((opt) => {
              const active = selectedRelations.includes(opt.value);
              return (
                <button
                  key={opt.value}
                  onClick={() => toggleRelation(opt.value)}
                  className={[
                    'h-7 px-2 rounded-full text-xs',
                    active
                      ? 'bg-gray-200 dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                      : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search input: subtle background, no border/shadow */}
        <div className="relative ml-auto min-w-[240px] max-w-sm">
          <div className="flex items-center gap-2 h-8 rounded-md bg-gray-50 dark:bg-gray-900/60 px-2">
            <Search className="h-3.5 w-3.5 text-gray-500" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => results.length && setShowResults(true)}
              placeholder={tNetwork('searchPlaceholder')}
              className="w-full bg-transparent outline-none text-xs text-gray-800 dark:text-gray-200 placeholder:text-gray-400"
            />
            {searchQuery && (
              <button
                onClick={clearSelection}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {showResults && (
            <div className="absolute left-0 right-0 top-[110%] z-10 rounded-md bg-gray-50 dark:bg-gray-900/90 p-1 max-h-64 overflow-auto">
              {searching && (
                <div className="px-2 py-1.5 text-xs text-gray-500">
                  {tNetwork('searching')}
                </div>
              )}
              {!searching && results.length === 0 && (
                <div className="px-2 py-1.5 text-xs text-gray-500">
                  {tNetwork('noResults')}
                </div>
              )}
              {!searching &&
                results.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => handlePickEntity(r)}
                    className="w-full text-left px-2 py-1.5 text-xs hover:bg-gray-100 dark:hover:bg-gray-800 rounded"
                  >
                    <span className="font-medium text-gray-800 dark:text-gray-100">
                      {r.name}
                    </span>
                    <span className="ml-2 text-[10px] uppercase text-gray-400">
                      {r.type}
                    </span>
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* Graph: full-bleed strip, no border/shadow */}
      <div
        key={refreshKey}
        className="rounded-md overflow-hidden"
        style={{ height: '72vh', minHeight: 560 }}
      >
        {selectedEntityId ? (
          <EnhancedGraphView
            entityId={selectedEntityId}
            degrees={degrees}
            filterByRelationType={selectedRelations}
          />
        ) : (
          <div className="h-full w-full grid place-items-center text-gray-500 dark:text-gray-400">
            <div className="text-center">
              <div className="text-sm font-medium">
                {tNetwork('searchToExplore')}
              </div>
              <div className="text-xs mt-1">
                {tNetwork('searchDescription')}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Reports;
