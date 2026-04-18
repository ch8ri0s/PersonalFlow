// SPDX-License-Identifier: EUPL-1.2
/**
 * QuickAccessSection Component
 *
 * Story 3.8: Recent and Frequent Navigation
 * - AC #1: Dashboard shows "Recent" and "Frequent" lists
 *
 * Displays quick access navigation to recently visited and
 * frequently accessed entities (contacts, companies).
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useNavigationHistory } from '../../hooks/domain/useNavigationHistory';
import type { NavigationEntry } from '../../hooks/domain/useNavigationHistory';
import { Avatar, AvatarFallback } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../../ui/Tabs';
import { Skeleton } from '../../ui/shadcn/skeleton';

/**
 * Get initials from a name
 */
function getInitials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

/**
 * Get route for entity type
 */
function getEntityRoute(entityType: string, entityId: string): string {
  const routeMap: Record<string, string> = {
    Contact: '/contacts',
    Company: '/companies',
  };
  const basePath = routeMap[entityType] || '/contacts';
  return `${basePath}/${entityId}`;
}

interface QuickAccessItemProps {
  entry: NavigationEntry;
  onClick: () => void;
}

const QuickAccessItem: React.FC<QuickAccessItemProps> = ({
  entry,
  onClick,
}) => {
  return (
    <button
      type="button"
      data-testid={`quick-access-item-${entry.entityId}`}
      onClick={onClick}
      className="flex items-center gap-3 w-full p-3 rounded-lg hover:bg-accent transition-colors text-left"
    >
      <Avatar className="h-10 w-10">
        <AvatarFallback>{getInitials(entry.entityName)}</AvatarFallback>
      </Avatar>
      <div className="flex flex-col flex-1 min-w-0">
        <span className="font-medium truncate">{entry.entityName}</span>
      </div>
      <Badge variant="secondary">{entry.entityType}</Badge>
    </button>
  );
};

interface QuickAccessListProps {
  entries: NavigationEntry[];
  emptyMessage: string;
  onNavigate: (entityId: string, entityType: string) => void;
}

const QuickAccessList: React.FC<QuickAccessListProps> = ({
  entries,
  emptyMessage,
  onNavigate,
}) => {
  if (entries.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {entries.map((entry) => (
        <QuickAccessItem
          key={entry.entityId}
          entry={entry}
          onClick={() => onNavigate(entry.entityId, entry.entityType)}
        />
      ))}
    </div>
  );
};

const LoadingSkeleton: React.FC = () => {
  return (
    <div data-testid="quick-access-loading" className="space-y-3">
      {[1, 2, 3].map((skeletonId) => (
        <div
          key={`quick-access-skeleton-${skeletonId}`}
          className="flex items-center gap-3 p-3"
        >
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-32" />
          </div>
          <Skeleton className="h-5 w-16" />
        </div>
      ))}
    </div>
  );
};

export const QuickAccessSection: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'recent' | 'frequent'>('recent');

  const { recentEntries, frequentEntries, isLoading } = useNavigationHistory({
    autoFetch: true,
    limit: 10,
  });

  const handleNavigate = (entityId: string, entityType: string) => {
    navigate(getEntityRoute(entityType, entityId));
  };

  if (isLoading) {
    return (
      <div className="rounded-lg border bg-card p-4">
        <LoadingSkeleton />
      </div>
    );
  }

  return (
    <div className="rounded-lg border bg-card">
      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as 'recent' | 'frequent')}
      >
        <div className="border-b px-4">
          <TabsList className="h-12 bg-transparent">
            <TabsTrigger
              value="recent"
              className="data-[state=active]:bg-transparent"
            >
              {t('navigation.recent')}
            </TabsTrigger>
            <TabsTrigger
              value="frequent"
              className="data-[state=active]:bg-transparent"
            >
              {t('navigation.frequent')}
            </TabsTrigger>
          </TabsList>
        </div>
        <div className="p-4">
          <TabsContent value="recent" className="mt-0">
            <QuickAccessList
              entries={recentEntries}
              emptyMessage={t('navigation.noRecentItems')}
              onNavigate={handleNavigate}
            />
          </TabsContent>
          <TabsContent value="frequent" className="mt-0">
            <QuickAccessList
              entries={frequentEntries}
              emptyMessage={t('navigation.noFrequentItems')}
              onNavigate={handleNavigate}
            />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
};

export default QuickAccessSection;
