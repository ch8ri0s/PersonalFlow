// SPDX-License-Identifier: EUPL-1.2
/**
 * Delete-confirmation dialog for a contact, including the cascade-impact
 * readout that tells the user how many relations/observations go with it.
 *
 * Split out of `pages/ContactDetail.tsx` to keep that page under the 500-line
 * file limit enforced by `npm run check:components`. The cascade section lives
 * here rather than beside the page because it is only ever rendered inside
 * this dialog.
 */
import React from 'react';
import { Loader2 } from 'lucide-react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../ui';
import type { CascadeImpact } from '../../hooks/domain/useContactDelete';

type Translate = (key: string, options?: Record<string, unknown>) => string;

interface CascadeImpactSectionProps {
  isLoading: boolean;
  hasError: boolean;
  impact: CascadeImpact | null;
  t: Translate;
}

/** What will be removed alongside the contact. Renders nothing when nothing will. */
const CascadeImpactSection: React.FC<CascadeImpactSectionProps> = ({
  isLoading,
  hasError,
  impact,
  t,
}) => {
  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>{t('contacts.loadingDeleteImpact')}</span>
      </div>
    );
  }

  if (hasError) {
    return (
      <div className="text-sm text-muted-foreground italic">
        {t('contacts.cascadeImpactUnavailable')}
      </div>
    );
  }

  if (impact && (impact.relationCount > 0 || impact.observationCount > 0)) {
    return (
      <div className="rounded-md bg-muted p-3 text-sm">
        <p className="font-medium text-foreground">
          {t('contacts.deleteImpact')}
        </p>
        <ul className="mt-2 list-inside list-disc text-muted-foreground">
          {impact.relationCount > 0 && (
            <li>
              {t('contacts.relationCount', {
                count: impact.relationCount,
              })}
            </li>
          )}
          {impact.observationCount > 0 && (
            <li>
              {t('contacts.observationCount', {
                count: impact.observationCount,
              })}
            </li>
          )}
        </ul>
      </div>
    );
  }

  return null;
};

export interface ContactDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Display name of the contact, used in the confirmation copy. */
  contactName: string;
  isDeleting: boolean;
  isLoadingCascadeImpact: boolean;
  cascadeImpactError: boolean;
  cascadeImpact: CascadeImpact | null;
  onConfirm: () => void;
  t: Translate;
}

export const ContactDeleteDialog: React.FC<ContactDeleteDialogProps> = ({
  open,
  onOpenChange,
  contactName,
  isDeleting,
  isLoadingCascadeImpact,
  cascadeImpactError,
  cascadeImpact,
  onConfirm,
  t,
}) => (
  <AlertDialog open={open} onOpenChange={onOpenChange}>
    <AlertDialogContent data-testid="contact-delete-dialog">
      <AlertDialogHeader>
        <AlertDialogTitle>{t('contacts.deleteContact')}</AlertDialogTitle>
        <AlertDialogDescription asChild>
          <div className="space-y-3">
            <p>{t('contacts.deleteModalMessage', { name: contactName })}</p>

            <CascadeImpactSection
              isLoading={isLoadingCascadeImpact}
              hasError={cascadeImpactError}
              impact={cascadeImpact}
              t={t}
            />

            <p className="text-sm text-muted-foreground">
              {t('contacts.undoAvailable')}
            </p>
          </div>
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel
          data-testid="contact-delete-cancel"
          disabled={isDeleting}
        >
          {t('common.cancel')}
        </AlertDialogCancel>
        <AlertDialogAction
          onClick={onConfirm}
          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          data-testid="contact-delete-confirm"
          disabled={isDeleting || isLoadingCascadeImpact}
        >
          {isDeleting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {t('common.deleting')}
            </>
          ) : (
            t('common.delete')
          )}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);
