// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactConnectionsSection Component
 *
 * Story 3.6: Explore 2nd and 3rd Degree Connections (Task 5)
 *
 * Collapsible section for ContactDetail page showing connection degrees
 * with lazy-loaded connection lists when expanded.
 */

import React, { useEffect, useCallback } from 'react';
import { ChevronDown, ChevronRight, Network } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Card, CardContent, CardHeader, Button } from '../ui';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '../../ui/shadcn/collapsible';
import { ConnectionDegrees } from './ConnectionDegrees';
import { ConnectionList } from './ConnectionList';
import { useConnectionDegrees } from '../../hooks/domain/useConnectionDegrees';

export interface ContactConnectionsSectionProps {
  /** Contact entity ID */
  contactId: string;
  /** Translation function */
  t: (key: string, options?: Record<string, unknown>) => string;
  /** Optional className */
  className?: string;
}

/**
 * ContactConnectionsSection shows connection degrees and allows
 * exploring 2nd and 3rd degree connections.
 *
 * - Default collapsed state
 * - Lazy loads connection stats when section is opened
 * - Fetches connection lists when degree badge is clicked
 */
export const ContactConnectionsSection = ({
  contactId,
  t,
  className,
}: ContactConnectionsSectionProps) => {
  const [isOpen, setIsOpen] = React.useState(false);
  const [expandedDegree, setExpandedDegree] = React.useState<2 | 3 | null>(
    null
  );
  const [hasLoadedStats, setHasLoadedStats] = React.useState(false);

  const {
    stats,
    isLoadingStats,
    statsError,
    fetchStats,
    connections,
    totalConnections,
    hasMore,
    isLoadingConnections,
    connectionsError,
    fetchConnections,
    loadMore,
    clearConnections,
  } = useConnectionDegrees();

  // Lazy load stats when section is first opened
  useEffect(() => {
    if (isOpen && !hasLoadedStats && contactId) {
      fetchStats(contactId);
      setHasLoadedStats(true);
    }
  }, [isOpen, hasLoadedStats, contactId, fetchStats]);

  // Reset when contact changes
  useEffect(() => {
    setHasLoadedStats(false);
    setExpandedDegree(null);
    clearConnections();
  }, [contactId, clearConnections]);

  // Handle degree badge click
  const handleDegreeClick = useCallback(
    (degree: 2 | 3) => {
      if (expandedDegree === degree) {
        // Collapse if clicking same degree
        setExpandedDegree(null);
        clearConnections();
      } else {
        // Expand and fetch connections
        setExpandedDegree(degree);
        fetchConnections(contactId, degree);
      }
    },
    [expandedDegree, contactId, fetchConnections, clearConnections]
  );

  // Handle entity click - navigate to detail page
  const handleEntityClick = useCallback(
    (entityId: string, entityType: string) => {
      const path = entityType === 'Company' ? '/companies' : '/contacts';
      window.location.href = `${path}/${entityId}`;
    },
    []
  );

  return (
    <Card
      className={cn('', className)}
      data-testid="contact-connections-section"
    >
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CardHeader className="pb-3">
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              className="w-full justify-between p-0 h-auto hover:bg-transparent"
              data-testid="connections-section-toggle"
            >
              <div className="flex items-center gap-2">
                <Network className="h-5 w-5 text-muted-foreground" />
                <h2 className="text-lg font-semibold">
                  {t('contacts.connectionNetwork') || 'Connection Network'}
                </h2>
              </div>
              {isOpen ? (
                <ChevronDown className="h-5 w-5 text-muted-foreground" />
              ) : (
                <ChevronRight className="h-5 w-5 text-muted-foreground" />
              )}
            </Button>
          </CollapsibleTrigger>
        </CardHeader>

        <CollapsibleContent>
          <CardContent className="pt-0">
            {statsError && (
              <div
                className="text-sm text-destructive mb-4"
                data-testid="connections-stats-error"
              >
                {statsError}
              </div>
            )}

            {/* Connection Degree Stats */}
            <ConnectionDegrees
              stats={stats}
              isLoading={isLoadingStats}
              expandedDegree={expandedDegree}
              onDegreeClick={handleDegreeClick}
              className="mb-4"
            />

            {/* Connection List (when a degree is expanded) */}
            {expandedDegree !== null && (
              <div className="mt-4" data-testid="connections-list-container">
                {connectionsError && (
                  <div
                    className="text-sm text-destructive mb-2"
                    data-testid="connections-list-error"
                  >
                    {connectionsError}
                  </div>
                )}
                <ConnectionList
                  connections={connections}
                  total={totalConnections}
                  hasMore={hasMore}
                  isLoading={isLoadingConnections}
                  degree={expandedDegree}
                  onLoadMore={loadMore}
                  onEntityClick={handleEntityClick}
                  onViaEntityClick={handleEntityClick}
                  height={300}
                />
              </div>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
};

export default ContactConnectionsSection;
