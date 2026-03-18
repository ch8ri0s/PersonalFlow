// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../ui/shadcn/dialog';
import { Button } from '../../ui/shadcn/button';
import { Badge } from '../../ui/shadcn/badge';
import { Card, CardContent, CardHeader, CardTitle } from '../../ui/shadcn/card';
import { ScrollArea } from '../../ui/shadcn/scroll-area';
import { Users, Mail, Phone, Building, AlertTriangle } from 'lucide-react';

interface DuplicateContact {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  company?: string;
  confidence: number;
  matchingFields?: string[];
}

interface NewContactData {
  firstName: string;
  lastName: string;
  emails?: Array<{ value: string; isPrimary?: boolean }>;
  phones?: Array<{ value: string; isPrimary?: boolean }>;
  company?: string;
  jobTitle?: string;
}

interface MergeContactDialogProps {
  isOpen: boolean;
  onClose: () => void;
  duplicates: DuplicateContact[];
  newContact: NewContactData;
  onMerge: (duplicateId: string) => void;
  onProceedAnyway: () => void;
  onCancel: () => void;
}

export const MergeContactDialog: React.FC<MergeContactDialogProps> = ({
  isOpen,
  onClose,
  duplicates,
  newContact,
  onMerge,
  onProceedAnyway,
  onCancel,
}) => {
  const { t } = useTranslation();

  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 95) return 'bg-error-500';
    if (confidence >= 85) return 'bg-orange-500';
    if (confidence >= 75) return 'bg-warning-600';
    return 'bg-info-600';
  };

  const getConfidenceText = (confidence: number) => {
    if (confidence >= 95) return t('duplicates.mergeDialog.confidenceVeryHigh');
    if (confidence >= 85) return t('duplicates.mergeDialog.confidenceHigh');
    if (confidence >= 75) return t('duplicates.mergeDialog.confidenceMedium');
    return t('duplicates.mergeDialog.confidenceLow');
  };

  const formatContactMethods = (contact: DuplicateContact | NewContactData) => {
    const methods = [];

    if ('email' in contact && contact.email) {
      methods.push({ type: 'email', value: contact.email });
    } else if ('emails' in contact && contact.emails?.length) {
      contact.emails.forEach((email) => {
        methods.push({
          type: 'email',
          value: email.value,
          isPrimary: email.isPrimary,
        });
      });
    }

    if ('phone' in contact && contact.phone) {
      methods.push({ type: 'phone', value: contact.phone });
    } else if ('phones' in contact && contact.phones?.length) {
      contact.phones.forEach((phone) => {
        methods.push({
          type: 'phone',
          value: phone.value,
          isPrimary: phone.isPrimary,
        });
      });
    }

    return methods;
  };

  const newContactName =
    `${newContact.firstName} ${newContact.lastName}`.trim();
  const highestConfidence = Math.max(...duplicates.map((d) => d.confidence));

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-orange-500" />
            {t('duplicates.mergeDialog.title')}
          </DialogTitle>
          <DialogDescription>
            {t('duplicates.mergeDialog.description', {
              count: duplicates.length,
            })}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="flex-1 max-h-[60vh]">
          <div className="space-y-6 p-1">
            {/* New Contact Card */}
            <Card className="border-2 border-success-200 dark:border-success-300">
              <CardHeader className="pb-3">
                <CardTitle className="text-lg text-success-700 dark:text-success-300 flex items-center gap-2">
                  <Users className="h-5 w-5" />
                  {t('duplicates.mergeDialog.newContact')}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="font-semibold text-lg">{newContactName}</p>
                    {newContact.jobTitle && (
                      <p className="text-sm text-muted-foreground">
                        {newContact.jobTitle}
                      </p>
                    )}
                    {newContact.company && (
                      <div className="flex items-center gap-1 mt-1">
                        <Building className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm">{newContact.company}</span>
                      </div>
                    )}
                  </div>
                  <div className="space-y-2">
                    {formatContactMethods(newContact).map((method) => (
                      <div
                        key={`${method.type}-${method.value}`}
                        className="flex items-center gap-2"
                      >
                        {method.type === 'email' ? (
                          <Mail className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <Phone className="h-4 w-4 text-muted-foreground" />
                        )}
                        <span className="text-sm">{method.value}</span>
                        {(method as any).isPrimary && (
                          <Badge variant="secondary" className="text-xs">
                            {t('common.primary')}
                          </Badge>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Existing Duplicates */}
            <div className="space-y-4">
              <h3 className="font-semibold text-lg">
                {t('duplicates.mergeDialog.existingSimilarContacts')}
              </h3>
              {duplicates.map((duplicate, index) => (
                <Card
                  key={duplicate.id}
                  className="border-2 border-orange-200 dark:border-orange-800"
                >
                  <CardHeader className="pb-3">
                    <CardTitle className="text-lg text-orange-700 dark:text-orange-300 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Users className="h-5 w-5" />
                        {t('duplicates.mergeDialog.existingContact', {
                          number: index + 1,
                        })}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          className={`${getConfidenceColor(duplicate.confidence)} text-white`}
                        >
                          {duplicate.confidence}%{' '}
                          {getConfidenceText(duplicate.confidence)}{' '}
                          {t('duplicates.mergeDialog.match')}
                        </Badge>
                        {duplicate.matchingFields && (
                          <Badge variant="outline">
                            {t('duplicates.mergeDialog.matches')}:{' '}
                            {duplicate.matchingFields.join(', ')}
                          </Badge>
                        )}
                      </div>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="font-semibold text-lg">
                          {duplicate.name}
                        </p>
                        {duplicate.company && (
                          <div className="flex items-center gap-1 mt-1">
                            <Building className="h-4 w-4 text-muted-foreground" />
                            <span className="text-sm">{duplicate.company}</span>
                          </div>
                        )}
                      </div>
                      <div className="space-y-2">
                        {formatContactMethods(duplicate).map((method) => (
                          <div
                            key={`${method.type}-${method.value}`}
                            className="flex items-center gap-2"
                          >
                            {method.type === 'email' ? (
                              <Mail className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <Phone className="h-4 w-4 text-muted-foreground" />
                            )}
                            <span className="text-sm">{method.value}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="pt-2 border-t">
                      <Button
                        onClick={() => onMerge(duplicate.id)}
                        variant="outline"
                        size="sm"
                        className="w-full"
                      >
                        {t('duplicates.mergeDialog.mergeWithThis')}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </ScrollArea>

        <DialogFooter className="flex justify-between items-center pt-4 border-t">
          <div className="text-sm text-muted-foreground">
            {highestConfidence >= 99.5 ? (
              <span className="text-error-600 dark:text-error-300 font-medium">
                {t('duplicates.mergeDialog.veryHighSimilarity', {
                  percent: highestConfidence,
                })}
              </span>
            ) : (
              <span>{t('duplicates.mergeDialog.reviewCarefully')}</span>
            )}
          </div>
          <div className="flex gap-3">
            <Button onClick={onCancel} variant="outline">
              {t('common.cancel')}
            </Button>
            <Button
              onClick={onProceedAnyway}
              variant="destructive"
              disabled={highestConfidence >= 99.5}
              data-testid="merge-contact-dialog-proceed-anyway-button"
            >
              {highestConfidence >= 99.5
                ? t('duplicates.mergeDialog.cannotProceed')
                : t('duplicates.mergeDialog.createAnyway')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
