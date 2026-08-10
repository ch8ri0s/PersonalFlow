// SPDX-License-Identifier: EUPL-1.2
import { FC } from 'react';
import { CheckCircle, FolderOpen, HelpCircle } from 'lucide-react';
import { Badge, Button } from '../../../ui';
import { IntegrationService } from '../types';
import { useTranslation } from '../../../hooks';
import { useLinkedInExtensionConnected } from '../../../hooks/app/useLinkedInExtensionConnected';
import { useOpenLinkedInExtensionFolder } from '../../../hooks/app/useOpenLinkedInExtensionFolder';
import LinkedInCaptureConsentRow from './LinkedInCaptureConsentRow';

/** LinkedIn extension card — sideloading UI with help link */
const LinkedInExtensionCard: FC<{
  service: IntegrationService;
}> = ({ service }) => {
  const { tSettings } = useTranslation();
  const { icon: Icon, name } = service;
  const { isExtensionConnected } = useLinkedInExtensionConnected();
  const handleOpenExtensionFolder = useOpenLinkedInExtensionFolder(
    'settings.linkedinExtension'
  );

  return (
    <div
      className="p-3 border rounded-lg"
      data-testid="linkedin-integration-card"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Icon
            className="h-8 w-8 text-foreground shrink-0"
            aria-hidden="true"
          />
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
          {isExtensionConnected && (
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

      {/* Explicit opt-in gate. Until this is granted the local HTTP capture
          routes refuse the extension with 403 `consent_required`. */}
      <LinkedInCaptureConsentRow />
    </div>
  );
};

export default LinkedInExtensionCard;
