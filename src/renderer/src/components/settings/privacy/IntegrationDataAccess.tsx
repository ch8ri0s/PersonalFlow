// SPDX-License-Identifier: EUPL-1.2
/**
 * IntegrationDataAccess - Displays what an integration accesses/doesn't access
 * Story 6-5: View Integration Data Access Descriptions (AC #1, #2, #3, #4)
 *
 * Shows plain-language descriptions of data access per integration,
 * with collapsible "Learn more" section for detailed privacy info.
 */
import React, { FC, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { Skeleton, Alert, AlertDescription, Button } from '../../../ui';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '../../../ui/shadcn/collapsible';
import { useTranslation } from '../../../hooks';
import {
  useIntegrationManifest,
  type IntegrationManifestFrontend,
} from '../../../hooks/privacy/useIntegrationManifest';

/** Props for a single data access field row */
interface DataFieldRowProps {
  labelKey: string;
  descriptionKey: string;
  variant: 'accessed' | 'not-accessed';
  testId: string;
}

const DataFieldRow: FC<DataFieldRowProps> = ({
  labelKey,
  descriptionKey,
  variant,
  testId,
}) => {
  const { tSettings } = useTranslation();
  const isAccessed = variant === 'accessed';

  return (
    <div className="flex items-start gap-2 py-1" data-testid={testId}>
      {isAccessed ? (
        <CheckCircle2
          className="mt-0.5 h-4 w-4 shrink-0 text-success-600 dark:text-success-400"
          aria-hidden="true"
        />
      ) : (
        <XCircle
          className="mt-0.5 h-4 w-4 shrink-0 text-error-500 dark:text-error-300"
          aria-hidden="true"
        />
      )}
      <div>
        <p className="text-sm font-medium">{tSettings(labelKey)}</p>
        <p className="text-xs text-muted-foreground">
          {tSettings(descriptionKey)}
        </p>
      </div>
    </div>
  );
};

/** Sync direction indicator */
const SyncDirectionBadge: FC<{ directionKey: string; testId: string }> = ({
  directionKey,
  testId,
}) => {
  const { tSettings } = useTranslation();

  return (
    <div
      className="flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground"
      data-testid={testId}
    >
      {directionKey.includes('readWrite') ? (
        <RefreshCw className="h-3 w-3" aria-hidden="true" />
      ) : (
        <ArrowRight className="h-3 w-3" aria-hidden="true" />
      )}
      {tSettings(directionKey)}
    </div>
  );
};

export interface IntegrationDataAccessProps {
  integrationType: string;
  onReadyChange?: (integrationType: string, ready: boolean) => void;
  'data-testid'?: string;
}

/** Single integration data access display */
const IntegrationDataAccessSingle: FC<{
  manifest: IntegrationManifestFrontend;
  testId: string;
}> = ({ manifest, testId }) => {
  const { tSettings } = useTranslation();
  const [isLearnMoreOpen, setIsLearnMoreOpen] = useState(false);

  return (
    <div className="space-y-3" data-testid={testId}>
      {/* Summary */}
      <p className="text-sm text-muted-foreground">
        {tSettings(manifest.summaryKey)}
      </p>

      {/* Sync direction */}
      <SyncDirectionBadge
        directionKey={manifest.syncDirectionKey}
        testId={`${testId}-sync-direction`}
      />

      {/* What we access */}
      <div data-testid={`${testId}-accessed`}>
        <h4 className="mb-1 text-sm font-semibold">
          {tSettings('manifest.whatWeAccess')}
        </h4>
        <div className="space-y-0.5">
          {manifest.accessedData.map((field) => (
            <DataFieldRow
              key={field.labelKey}
              labelKey={field.labelKey}
              descriptionKey={field.descriptionKey}
              variant="accessed"
              testId={`${testId}-field-accessed`}
            />
          ))}
        </div>
      </div>

      {/* What we don't access */}
      <div data-testid={`${testId}-not-accessed`}>
        <h4 className="mb-1 text-sm font-semibold">
          {tSettings('manifest.whatWeDontAccess')}
        </h4>
        <div className="space-y-0.5">
          {manifest.notAccessedData.map((field) => (
            <DataFieldRow
              key={field.labelKey}
              labelKey={field.labelKey}
              descriptionKey={field.descriptionKey}
              variant="not-accessed"
              testId={`${testId}-field-not-accessed`}
            />
          ))}
        </div>
      </div>

      {/* Data flow description */}
      <p className="text-xs text-muted-foreground italic">
        {tSettings(manifest.dataFlowDescriptionKey)}
      </p>

      {/* Learn more collapsible */}
      <Collapsible open={isLearnMoreOpen} onOpenChange={setIsLearnMoreOpen}>
        <CollapsibleTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-auto gap-1 p-0 text-xs"
            data-testid={`${testId}-learn-more-trigger`}
          >
            {isLearnMoreOpen ? (
              <>
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
                {tSettings('manifest.hideDetails')}
              </>
            ) : (
              <>
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
                {tSettings('manifest.learnMoreButton')}
              </>
            )}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div
            className="mt-2 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground"
            data-testid={`${testId}-learn-more-content`}
          >
            {tSettings(manifest.learnMoreContentKey)}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
};

const IntegrationDataAccess: FC<IntegrationDataAccessProps> = ({
  integrationType,
  onReadyChange,
  'data-testid': dataTestId,
}) => {
  const { tSettings } = useTranslation();
  const testId = dataTestId || `integration-data-access-${integrationType}`;
  const { manifest, isLoading, error } =
    useIntegrationManifest(integrationType);
  const isReady = manifest !== null && !isLoading && error === null;

  useEffect(() => {
    onReadyChange?.(integrationType, isReady);
  }, [integrationType, isReady, onReadyChange]);

  if (isLoading) {
    return (
      <div className="space-y-2" data-testid={`${testId}-loading`}>
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive" data-testid={`${testId}-error`}>
        <AlertDescription>{tSettings('manifest.loadError')}</AlertDescription>
      </Alert>
    );
  }

  if (!manifest) {
    return null;
  }

  return <IntegrationDataAccessSingle manifest={manifest} testId={testId} />;
};

export default IntegrationDataAccess;
