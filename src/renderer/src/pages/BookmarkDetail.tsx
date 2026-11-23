// SPDX-License-Identifier: EUPL-1.2
/**
 * BookmarkDetail Page
 *
 * Story 3.9: Save Relationship Paths - Task 6
 *
 * Displays a single saved path with full chain visualization:
 * - Full connection path with all entities
 * - Edit name/notes functionality
 * - Validate path action
 * - Delete path action
 * - Navigate to any entity in the chain
 */

import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Bookmark,
  Trash2,
  RefreshCw,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import {
  bookmarkDirectClient,
  entityDirectClient,
  relationDirectClient,
} from '../ipc/clients';
import { useToast } from '../hooks/app/useToast';
import { useConfirmationModal } from '../hooks/ui/useConfirmationModal';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Button } from '../ui/shadcn/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../ui/Tooltip';
import { ConnectionPath } from '../components/shared/ConnectionPath';
import { BrokenPathIndicator } from '../components/Bookmarks';
import type {
  PathEntity,
  PathRelation,
} from '../components/shared/ConnectionPath';

/**
 * Saved path detail from API
 */
interface SavedPathDetail {
  id: string;
  name?: string;
  path: string[];
  pathLength: number;
  startEntity: {
    id: string;
    type: string;
    name: string;
  };
  endEntity: {
    id: string;
    type: string;
    name: string;
  };
  savedAt: string;
  notes?: string;
  isValid: boolean;
  brokenEntityIds?: string[];
}

/**
 * BookmarkDetail page component
 */
const BookmarkDetail: React.FC = () => {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const { id: pathId } = useParams<{ id: string }>();

  // State
  const [savedPath, setSavedPath] = useState<SavedPathDetail | null>(null);
  const [pathEntities, setPathEntities] = useState<PathEntity[]>([]);
  const [pathRelations, setPathRelations] = useState<PathRelation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isValidating, setIsValidating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch saved path details
  const fetchPathDetail = useCallback(async () => {
    if (!pathId) return;

    setIsLoading(true);
    setError(null);

    try {
      const result = await bookmarkDirectClient.getPath({ pathId });

      if (!result.success || !result.data) {
        setError(result.error || t('savedPaths.errors.fetchFailed'));
        return;
      }

      setSavedPath(result.data);

      // Fetch entities and relations for the path visualization
      await loadPathVisualization(result.data.path);
    } catch (_err) {
      setError(t('savedPaths.errors.fetchFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [pathId, t]);

  // Load entities and relations for visualization
  const loadPathVisualization = async (pathIds: string[]): Promise<void> => {
    try {
      // Batch fetch all entities in the path
      const batchResult = await entityDirectClient.getBatch({ ids: pathIds });
      const entities: PathEntity[] = [];

      if (batchResult.success && batchResult.data) {
        const entityMap = new Map<string, PathEntity>();
        for (const e of batchResult.data) {
          entityMap.set(e.id, {
            id: e.id,
            type: e.type,
            name: e.name || 'Unknown',
            properties: e.properties,
          });
        }
        // Maintain path order
        for (const id of pathIds) {
          const entity = entityMap.get(id);
          if (entity) entities.push(entity);
        }
      }

      // Fetch relations between consecutive entities in parallel
      const relationPromises: Promise<PathRelation | null>[] = [];
      for (let i = 0; i < pathIds.length - 1; i++) {
        // eslint-disable-next-line security/detect-object-injection -- Safe: iterating over array with numeric index
        const fromId = pathIds[i];
        const toId = pathIds[i + 1];

        relationPromises.push(
          relationDirectClient
            .query({
              from_entity_id: [fromId, toId],
              to_entity_id: [fromId, toId],
              limit: 10,
            })
            .then((relResult) => {
              if (relResult.success && relResult.data) {
                const relArray = Array.isArray(relResult.data)
                  ? relResult.data
                  : [];
                const matchingRel = relArray.find(
                  (r: any) =>
                    (r.fromEntityId === fromId && r.toEntityId === toId) ||
                    (r.fromEntityId === toId && r.toEntityId === fromId)
                );

                if (matchingRel) {
                  return {
                    id: matchingRel.id,
                    fromEntityId: matchingRel.fromEntityId,
                    toEntityId: matchingRel.toEntityId,
                    relationType: matchingRel.relationType,
                    properties: matchingRel.properties,
                  };
                }
              }
              return null;
            })
            .catch(() => null)
        );
      }

      const relationResults = await Promise.all(relationPromises);
      const relations = relationResults.filter(
        (r): r is PathRelation => r !== null
      );

      setPathEntities(entities);
      setPathRelations(relations);
    } catch (_err) {
      // Path visualization failed but we can still show the saved path info
      // Silently fail - the basic path info is still available
    }
  };

  // Handle validate path
  const handleValidate = async (): Promise<void> => {
    if (!pathId) return;

    setIsValidating(true);
    try {
      const result = await bookmarkDirectClient.validatePath({ pathId });

      if (result.success && result.data) {
        if (result.data.isValid) {
          toast.success(t('savedPaths.pathValid'));
        } else {
          toast.error(t('savedPaths.pathInvalid'));
        }
        // Refresh to show updated validation status
        await fetchPathDetail();
      }
    } catch (_err) {
      toast.error(t('savedPaths.errors.validateFailed'));
    } finally {
      setIsValidating(false);
    }
  };

  const { confirm } = useConfirmationModal();

  const deleteSavedPath = async (): Promise<void> => {
    if (!pathId) return;

    setIsDeleting(true);
    try {
      const result = await bookmarkDirectClient.deletePath({ pathId });

      if (result.success) {
        toast.success(t('savedPaths.deleted'));
        navigate('/bookmarks');
      } else {
        toast.error(result.error || t('savedPaths.errors.deleteFailed'));
      }
    } catch (_err) {
      toast.error(t('savedPaths.errors.deleteFailed'));
    } finally {
      setIsDeleting(false);
    }
  };

  // Handle delete path: confirmed first, the delete cannot be undone.
  const handleDelete = (): void => {
    confirm({
      title: t('savedPaths.deleteConfirmTitle'),
      message: t('savedPaths.deleteConfirmMessage', {
        from: savedPath?.startEntity.name ?? '',
        to: savedPath?.endEntity.name ?? '',
      }),
      confirmText: t('common.delete'),
      cancelText: t('common.cancel'),
      variant: 'danger',
      onConfirm: deleteSavedPath,
    });
  };

  // Handle entity click in path
  const handleEntityClick = useCallback(
    (entity: PathEntity) => {
      const route =
        entity.type.toLowerCase() === 'contact'
          ? `/contacts/${entity.id}`
          : `/companies/${entity.id}`;
      navigate(route);
    },
    [navigate]
  );

  // Load on mount
  useEffect(() => {
    void fetchPathDetail();
  }, [fetchPathDetail]);

  // Loading state
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <LoadingSpinner size="md" centered={false} />
      </div>
    );
  }

  // Error state
  if (error || !savedPath) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-4">
        <AlertTriangle className="h-12 w-12 text-destructive" />
        <p className="text-lg font-medium text-destructive">
          {error || t('savedPaths.notFound')}
        </p>
        <Button variant="outline" onClick={() => navigate('/bookmarks')}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          {t('savedPaths.backToList')}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 p-1" data-testid="page-bookmark-detail">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate('/bookmarks')}
            aria-label={t('savedPaths.backToList')}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>

          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-primary/10">
              <Bookmark className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">
                {savedPath.name || t('savedPaths.unnamedPath')}
              </h1>
              <p className="text-sm text-muted-foreground">
                {t('savedPaths.pathBetween', {
                  from: savedPath.startEntity.name,
                  to: savedPath.endEntity.name,
                })}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Validate button */}
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleValidate}
                  disabled={isValidating}
                >
                  {isValidating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  <span className="ml-2">{t('savedPaths.validate')}</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('savedPaths.validateTooltip')}</TooltipContent>
            </Tooltip>
          </TooltipProvider>

          {/* Delete button */}
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleDelete}
                  disabled={isDeleting}
                  className="text-destructive hover:text-destructive"
                >
                  {isDeleting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                  <span className="ml-2">{t('common.delete')}</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('savedPaths.delete')}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </div>

      {/* Broken path warning */}
      {!savedPath.isValid && (
        <BrokenPathIndicator
          brokenEntityIds={savedPath.brokenEntityIds}
          totalEntities={savedPath.path.length}
          variant="card"
          onRemove={handleDelete}
          isRemoving={isDeleting}
        />
      )}

      {/* Path visualization */}
      <div className="rounded-lg border bg-card p-6">
        <h2 className="text-lg font-medium mb-4">
          {t('savedPaths.connectionChain')}
        </h2>
        <ConnectionPath
          entities={pathEntities}
          relations={pathRelations}
          found={pathEntities.length >= 2}
          degreeOfSeparation={savedPath.pathLength}
          onEntityClick={handleEntityClick}
          hideBookmarkButton={true}
        />
      </div>

      {/* Notes section */}
      {savedPath.notes && (
        <div className="rounded-lg border bg-card p-6">
          <h2 className="text-lg font-medium mb-2">{t('common.notes')}</h2>
          <p className="text-muted-foreground">{savedPath.notes}</p>
        </div>
      )}

      {/* Metadata */}
      <div className="text-sm text-muted-foreground">
        {t('savedPaths.savedOn', {
          date: new Date(savedPath.savedAt).toLocaleDateString(),
        })}
      </div>
    </div>
  );
};

export default BookmarkDetail;
