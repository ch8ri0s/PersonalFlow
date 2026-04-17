// SPDX-License-Identifier: EUPL-1.2
/**
 * DeleteLocalModelDialog - Confirmation dialog for deleting the local SLM
 * Extracted from AIProvidersPanel (Story 29.4)
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2 } from 'lucide-react';
import {
  Button,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
  TooltipContent,
} from '../../../ui';
import { formatBytes } from './AIProvidersPanel.types';

interface DeleteLocalModelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  canDelete: boolean;
  deleting: boolean;
  sizeBytes: number;
  fallbackProvider: string;
  testIdBase: string;
}

const DeleteLocalModelDialog: React.FC<DeleteLocalModelDialogProps> = ({
  open,
  onOpenChange,
  onConfirm,
  canDelete,
  deleting,
  sizeBytes,
  fallbackProvider,
  testIdBase,
}) => {
  const { t } = useTranslation();

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span>
            <AlertDialog open={open} onOpenChange={onOpenChange}>
              <AlertDialogTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!canDelete || deleting}
                  data-testid={`${testIdBase}-delete-model-btn`}
                >
                  <Trash2 className="h-4 w-4 mr-1" aria-hidden="true" />
                  {deleting
                    ? t('settings.aiProviders.localModel.deleting')
                    : t('settings.aiProviders.localModel.deleteButton')}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {t('settings.aiProviders.localModel.deleteConfirmTitle')}
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    {t(
                      'settings.aiProviders.localModel.deleteConfirmDescription',
                      {
                        size: formatBytes(sizeBytes),
                        fallback: fallbackProvider,
                      }
                    )}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={onConfirm}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    data-testid={`${testIdBase}-delete-model-confirm`}
                  >
                    {t('settings.aiProviders.localModel.deleteConfirmButton')}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </span>
        </TooltipTrigger>
        {!canDelete && (
          <TooltipContent>
            <p>{t('settings.aiProviders.localModel.deleteDisabledTooltip')}</p>
          </TooltipContent>
        )}
      </Tooltip>
    </TooltipProvider>
  );
};

export default DeleteLocalModelDialog;
