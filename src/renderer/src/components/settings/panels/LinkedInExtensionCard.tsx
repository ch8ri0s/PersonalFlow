// SPDX-License-Identifier: EUPL-1.2
import React, { FC, useCallback } from 'react';
import { CheckCircle, FolderOpen, HelpCircle } from 'lucide-react';
import { Badge, Button } from '../../../ui';
import { IntegrationService } from '../types';
import { useTranslation } from '../../../hooks';
import { useToast } from '../../../hooks/app/useToast';
import { useLinkedInExtensionStatus } from '../../../hooks/app/useLinkedInExtensionStatus';

/** LinkedIn extension card — sideloading UI with help link */
const LinkedInExtensionCard: FC<{
  service: IntegrationService;
}> = ({ service }) => {
  const { tSettings } = useTranslation();
  const toast = useToast();
  const { icon: Icon, name } = service;
  const { isServerReady } = useLinkedInExtensionStatus();

  const handleOpenExtensionFolder = useCallback(async () => {
    let path: string | undefined;
    let opened = false;
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('linkedin:openExtensionFolder', {});
      const envelope = result as
        | { success?: boolean; data?: { path?: string } }
        | null
        | undefined;
      path = envelope?.data?.path;
      opened = envelope?.success === true;
    } catch {
      // IPC threw — fall through to error toast below
    }
    if (path) {
      try {
        await navigator.clipboard.writeText(path);
      } catch {
        // Clipboard rejected — toast still useful
      }
    }
    if (opened) {
      toast.success(tSettings('linkedinExtension.openFolderSuccess'), {
        description: tSettings('linkedinExtension.openFolderSuccessTip'),
      });
    } else {
      toast.error(tSettings('linkedinExtension.openFolderError'), {
        description: tSettings('linkedinExtension.openFolderErrorTip'),
      });
    }
  }, [tSettings, toast]);

  return (
    <div
      className="flex items-center justify-between p-3 border rounded-lg"
      data-testid="linkedin-integration-card"
    >
      <div className="flex items-center gap-3">
        <Icon className="h-8 w-8 text-foreground shrink-0" aria-hidden="true" />
        <div className="text-left">
          <h4 className="text-foreground font-medium">{name}</h4>
          <p className="text-sm text-muted-foreground">
            {tSettings('linkedinExtension.extensionDescription')}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {tSettings('linkedinExtension.browserCompat')}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {isServerReady && (
          <Badge
            className="btn-action"
            data-testid="linkedin-extension-connected-badge"
          >
            <CheckCircle className="h-3 w-3 mr-1" aria-hidden="true" />
            {tSettings('linkedinExtension.extensionConnected')}
          </Badge>
        )}
        <Button
          onClick={handleOpenExtensionFolder}
          variant="outline"
          size="sm"
          className="border-action text-action hover:bg-action-accent"
          aria-label={tSettings('linkedinExtension.openExtensionFolder')}
          data-testid="linkedin-open-extension-folder"
        >
          <FolderOpen className="h-4 w-4 mr-2" aria-hidden="true" />
          {tSettings('linkedinExtension.openExtensionFolder')}
        </Button>
        <Button
          onClick={() =>
            globalThis.open(
              'https://www.personalflow.ai/alpha/help/chrome-extension',
              '_blank',
              'noopener,noreferrer'
            )
          }
          variant="ghost"
          size="icon"
          aria-label={tSettings('linkedinExtension.sideloadingGuide')}
          data-testid="linkedin-help-link"
        >
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
};

export default LinkedInExtensionCard;
