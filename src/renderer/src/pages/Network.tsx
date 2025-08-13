import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EnhancedGraphView } from '../components/RelationshipGraph/EnhancedGraphView';
import {
  Button,
  Badge,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '../ui';
import { RefreshCw, SlidersHorizontal, Filter, Search, X } from 'lucide-react';
import { logger } from '../utils/logger';
import { useTranslation } from '../hooks/useTranslation';
import { PageHeader } from '../components/molecules/PageHeader';

const degreeOptions = [1, 2, 3];

type SearchEntity = { id: string; name: string; type: string };

const Network: React.FC = () => {
  const { tNetwork, tCommon } = useTranslation();

  const relationTypeOptions: { value: string; label: string }[] = useMemo(
    () => [
      { value: 'employee_of', label: tNetwork('worksAt') },
      { value: 'colleague_of', label: tNetwork('colleagues') },
      { value: 'manager_of', label: tNetwork('managerOf') },
      { value: 'reports_to', label: tNetwork('reportsTo') },
      { value: 'interacted_with', label: tNetwork('interactedWith') },
    ],
    [tNetwork]
  );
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    <div className="flex flex-col gap-6 p-1">
      <div className="px-1">
        <PageHeader
          title={tNetwork('title')}
          description={tNetwork('description')}
          actions={
            <Button
              onClick={() => setRefreshKey((k) => k + 1)}
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] u-focus-ring"
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              {tCommon('refresh')}
            </Button>
          }
        />
      </div>

      {/* Controls strip: design tokens */}
      <div className="flex flex-wrap items-center gap-3 px-1">
        {/* Depth segment control */}
        <div className="flex items-center gap-2 text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]">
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
                    'h-7 px-2 rounded-md text-xs focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-600)] transition-colors',
                    active
                      ? 'bg-[var(--color-brand-100)] text-[var(--color-brand-700)] dark:bg-[var(--color-brand-900)]/40 dark:text-[var(--color-brand-300)]'
                      : 'text-[var(--color-gray-700)] hover:bg-[var(--color-brand-50)] dark:text-[var(--color-gray-300)] dark:hover:bg-[var(--color-brand-900)]/20',
                  ].join(' ')}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>

        {/* Relations filter using dropdown */}
        <div className="flex items-center gap-2 text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]">
          <Filter className="h-4 w-4" />
          <span className="text-sm">{tNetwork('relations')}</span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 px-2">
                {selectedRelations.length} selected
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              {relationTypeOptions.map((opt) => {
                const active = selectedRelations.includes(opt.value);
                return (
                  <DropdownMenuItem
                    key={opt.value}
                    onClick={() => toggleRelation(opt.value)}
                    className="flex items-center gap-2"
                  >
                    <span className="flex-1 text-[var(--color-gray-800)] dark:text-[var(--color-gray-100)]">
                      {opt.label}
                    </span>
                    {active && (
                      <span className="text-[10px] text-[var(--color-brand-600)]">
                        Selected
                      </span>
                    )}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Search input: strip background */}
        <div className="relative ml-auto min-w-[240px] max-w-sm">
          <div className="flex items-center gap-2 h-8 rounded-[var(--radius-md)] u-surface-subtle px-2">
            <Search className="h-3.5 w-3.5 text-[var(--color-gray-500)]" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => results.length && setShowResults(true)}
              placeholder={tNetwork('searchPlaceholder')}
              className="w-full bg-transparent outline-none text-xs text-[var(--color-gray-800)] dark:text-[var(--color-gray-200)] placeholder:text-[var(--color-gray-400)] u-focus-ring"
            />
            {searchQuery && (
              <button
                onClick={clearSelection}
                className="text-[var(--color-gray-400)] hover:text-[var(--color-gray-600)] u-focus-ring rounded-[var(--radius-sm)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {showResults && (
            <div className="absolute left-0 right-0 top-[110%] z-10 rounded-[var(--radius-md)] bg-[var(--surface-contrast)] p-1 max-h-64 overflow-auto">
              {searching && (
                <div className="px-2 py-1.5 text-xs text-[var(--color-gray-500)]">
                  {tNetwork('searching')}
                </div>
              )}
              {!searching && results.length === 0 && (
                <div className="px-2 py-1.5 text-xs text-[var(--color-gray-500)]">
                  {tNetwork('noResults')}
                </div>
              )}
              {!searching &&
                results.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => handlePickEntity(r)}
                    className="w-full text-left px-2 py-1.5 text-xs u-hover-tint rounded-[var(--radius-sm)] u-focus-ring"
                  >
                    <span className="font-medium text-[var(--color-gray-800)] dark:text-[var(--color-gray-100)]">
                      {r.name}
                    </span>
                    <span className="ml-2 text-[10px] uppercase text-[var(--color-gray-400)]">
                      {r.type}
                    </span>
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* Graph: strip styling */}
      <div
        key={refreshKey}
        className="rounded-[var(--radius-lg)] overflow-hidden"
        style={{ height: '72vh', minHeight: 560 }}
      >
        {selectedEntityId ? (
          <EnhancedGraphView
            entityId={selectedEntityId}
            degrees={degrees}
            filterByRelationType={selectedRelations}
          />
        ) : (
          <div className="h-full w-full grid place-items-center text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)]">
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

export default Network;
