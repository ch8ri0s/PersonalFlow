import React, { useState, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../ui';
import { Button, Badge, Separator } from '../ui';
import { Card, CardContent, CardHeader, CardTitle } from '../ui';
import {
  CheckCircle2,
  Circle,
  User,
  Building,
  Mail,
  Phone,
  Calendar,
  MapPin,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { logger } from '../utils/logger';
import {
  DuplicateContact,
  UnifiedContactFormData,
  ContactMethodEntry,
} from '../types/UnifiedContactModal';
import {
  MergeSelections,
  initializeMergeSelections,
  mergeSelectionsToFormData,
  executeContactMerge,
} from '../utils/contactMerge';

interface MergeContactDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  duplicate: DuplicateContact;
  currentForm: UnifiedContactFormData;
  onMergeComplete: (mergedData: UnifiedContactFormData) => void;
}

interface FieldComparisonProps {
  label: string;
  icon: React.ReactNode;
  currentValue: string;
  duplicateValue: string;
  selectedValue: string;
  onSelect: (value: string) => void;
  type?: 'text' | 'badge';
}

const FieldComparison: React.FC<FieldComparisonProps> = ({
  label,
  icon,
  currentValue,
  duplicateValue,
  selectedValue,
  onSelect,
  type = 'text',
}) => {
  if (!currentValue && !duplicateValue) return null;

  const renderValue = (value: string) => {
    if (!value)
      return (
        <span className="text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)]">
          Not provided
        </span>
      );
    if (type === 'badge') return <Badge variant="outline">{value}</Badge>;
    return (
      <span className="font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
        {value}
      </span>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]">
        {icon}
        <h4 className="text-sm font-medium">{label}</h4>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Card
          className={cn(
            'cursor-pointer transition-colors border-2',
            selectedValue === currentValue
              ? 'border-[var(--color-brand-600)] bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-900)]/20'
              : 'border-[var(--border-default)] hover:border-[var(--color-brand-300)]'
          )}
          onClick={() => onSelect(currentValue)}
        >
          <CardContent className="p-3">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <div className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)] mb-1">
                  New Contact
                </div>
                {renderValue(currentValue)}
              </div>
              {selectedValue === currentValue ? (
                <CheckCircle2 className="h-4 w-4 text-[var(--color-brand-600)] dark:text-[var(--color-brand-400)]" />
              ) : (
                <Circle className="h-4 w-4 text-[var(--color-gray-400)]" />
              )}
            </div>
          </CardContent>
        </Card>

        <Card
          className={cn(
            'cursor-pointer transition-colors border-2',
            selectedValue === duplicateValue
              ? 'border-[var(--color-brand-600)] bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-900)]/20'
              : 'border-[var(--border-default)] hover:border-[var(--color-brand-300)]'
          )}
          onClick={() => onSelect(duplicateValue)}
        >
          <CardContent className="p-3">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <div className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)] mb-1">
                  Existing Contact
                </div>
                {renderValue(duplicateValue)}
              </div>
              {selectedValue === duplicateValue ? (
                <CheckCircle2 className="h-4 w-4 text-[var(--color-brand-600)] dark:text-[var(--color-brand-400)]" />
              ) : (
                <Circle className="h-4 w-4 text-[var(--color-gray-400)]" />
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

interface ContactMethodComparisonProps {
  label: string;
  icon: React.ReactNode;
  currentItems: ContactMethodEntry[];
  duplicateItems: ContactMethodEntry[];
  selectedItems: ContactMethodEntry[];
  onSelect: (items: ContactMethodEntry[]) => void;
}

const ContactMethodComparison: React.FC<ContactMethodComparisonProps> = ({
  label,
  icon,
  currentItems,
  duplicateItems,
  selectedItems,
  onSelect,
}) => {
  const allItems = [...currentItems, ...duplicateItems];
  const uniqueItems = allItems.filter(
    (item, index, arr) => arr.findIndex((i) => i.value === item.value) === index
  );

  const toggleItem = React.useCallback(
    (item: ContactMethodEntry) => {
      const isSelected = selectedItems.some(
        (selected) => selected.value === item.value
      );
      onSelect(
        isSelected
          ? selectedItems.filter((selected) => selected.value !== item.value)
          : [...selectedItems, item]
      );
    },
    [selectedItems, onSelect]
  );

  if (uniqueItems.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]">
        {icon}
        <h4 className="text-sm font-medium">{label}</h4>
      </div>

      <div className="space-y-2">
        {uniqueItems.map((item) => {
          const isSelected = selectedItems.some(
            (selected) => selected.value === item.value
          );
          const isFromCurrent = currentItems.some(
            (current) => current.value === item.value
          );

          return (
            <Card
              key={item.id}
              className={cn(
                'cursor-pointer transition-colors border-2',
                isSelected
                  ? 'border-[var(--color-brand-600)] bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-900)]/20'
                  : 'border-[var(--border-default)] hover:border-[var(--color-brand-300)]'
              )}
              onClick={() => toggleItem(item)}
            >
              <CardContent className="p-3">
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                        {item.value}
                      </span>
                      {item.isPrimary && (
                        <Badge variant="outline" className="text-xs">
                          Primary
                        </Badge>
                      )}
                    </div>
                    <div className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)] mt-1">
                      From {isFromCurrent ? 'new contact' : 'existing contact'}
                    </div>
                  </div>
                  {isSelected ? (
                    <CheckCircle2 className="h-4 w-4 text-[var(--color-brand-600)] dark:text-[var(--color-brand-400)]" />
                  ) : (
                    <Circle className="h-4 w-4 text-[var(--color-gray-400)]" />
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
};

export const MergeContactDialog: React.FC<MergeContactDialogProps> = ({
  open,
  onOpenChange,
  duplicate,
  currentForm,
  onMergeComplete,
}) => {
  const [mergeSelections, setMergeSelections] = useState<MergeSelections>(() =>
    initializeMergeSelections(currentForm, duplicate)
  );
  const [isExecuting, setIsExecuting] = useState(false);

  const handleMerge = useCallback(async () => {
    setIsExecuting(true);
    try {
      const mergedData = mergeSelectionsToFormData(mergeSelections);
      await executeContactMerge(duplicate.id, mergedData);
      logger.info('Contact merge completed successfully', {
        duplicateId: duplicate.id,
        mergedData,
      });
      onMergeComplete(mergedData);
      onOpenChange(false);
    } catch (error) {
      logger.error('Failed to execute contact merge', {
        error: error instanceof Error ? error.message : 'Unknown error',
        duplicateId: duplicate.id,
      });
    } finally {
      setIsExecuting(false);
    }
  }, [mergeSelections, duplicate.id, onMergeComplete, onOpenChange]);

  const updateSelection = useCallback(
    (field: keyof MergeSelections, value: any) => {
      setMergeSelections((prev) => ({
        ...prev,
        [field]: value,
      }));
    },
    []
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            Merge Contacts
          </DialogTitle>
          <DialogDescription>
            We found a potential duplicate contact. Choose which information to
            keep for the merged contact.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Duplicate Detection Info */}
          <Card className="bg-[var(--surface-default)]">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2 text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                <Badge variant="default" className="text-xs">
                  {Math.round(duplicate.confidence)}% Match
                </Badge>
                Potential Duplicate Detected
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
                <strong>Existing contact:</strong> {duplicate.name}
                {duplicate.email && (
                  <>
                    {' • '}
                    <span>{duplicate.email}</span>
                  </>
                )}
                {duplicate.company && (
                  <>
                    {' • '}
                    <span>{duplicate.company}</span>
                  </>
                )}
              </div>
              {duplicate.matchingFields.length > 0 && (
                <div className="mt-2">
                  <span className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)]">
                    Matching fields:{' '}
                  </span>
                  {duplicate.matchingFields.map((field) => (
                    <Badge
                      key={field}
                      variant="outline"
                      className="text-xs mr-1"
                    >
                      {field}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Basic Information */}
          <div className="space-y-4">
            <h3 className="text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
              Basic Information
            </h3>
            {/* FieldComparison sections remain, using updated palette */}
            <FieldComparison
              label="First Name"
              icon={<User className="h-4 w-4" />}
              currentValue={currentForm.firstName}
              duplicateValue={duplicate.name?.split(' ')[0] || ''}
              selectedValue={mergeSelections.firstName}
              onSelect={(value) => updateSelection('firstName', value)}
            />
            <FieldComparison
              label="Last Name"
              icon={<User className="h-4 w-4" />}
              currentValue={currentForm.lastName}
              duplicateValue={
                duplicate.name?.split(' ').slice(1).join(' ') || ''
              }
              selectedValue={mergeSelections.lastName}
              onSelect={(value) => updateSelection('lastName', value)}
            />
            <FieldComparison
              label="Company"
              icon={<Building className="h-4 w-4" />}
              currentValue={currentForm.company}
              duplicateValue={duplicate.company || ''}
              selectedValue={mergeSelections.company}
              onSelect={(value) => updateSelection('company', value)}
            />
            <FieldComparison
              label="Job Title"
              icon={<Badge className="h-4 w-4" />}
              currentValue={currentForm.jobTitle}
              duplicateValue=""
              selectedValue={mergeSelections.jobTitle}
              onSelect={(value) => updateSelection('jobTitle', value)}
            />
          </div>

          <Separator />

          {/* Contact Methods */}
          <div className="space-y-4">
            <h3 className="text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
              Contact Methods
            </h3>
            <ContactMethodComparison
              label="Email Addresses"
              icon={<Mail className="h-4 w-4" />}
              currentItems={currentForm.emails}
              duplicateItems={
                duplicate.email
                  ? [
                      {
                        id: `duplicate-email-${duplicate.id}`,
                        value: duplicate.email,
                        isPrimary: false,
                      },
                    ]
                  : []
              }
              selectedItems={mergeSelections.emails}
              onSelect={(items) => updateSelection('emails', items)}
            />
            <ContactMethodComparison
              label="Phone Numbers"
              icon={<Phone className="h-4 w-4" />}
              currentItems={currentForm.phones}
              duplicateItems={
                duplicate.phone
                  ? [
                      {
                        id: `duplicate-phone-${duplicate.id}`,
                        value: duplicate.phone,
                        isPrimary: false,
                      },
                    ]
                  : []
              }
              selectedItems={mergeSelections.phones}
              onSelect={(items) => updateSelection('phones', items)}
            />
            <ContactMethodComparison
              label="Addresses"
              icon={<MapPin className="h-4 w-4" />}
              currentItems={currentForm.addresses}
              duplicateItems={[]}
              selectedItems={mergeSelections.addresses}
              onSelect={(items) => updateSelection('addresses', items)}
            />
          </div>

          <Separator />

          {/* Additional Information */}
          <div className="space-y-4">
            <h3 className="text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
              Additional Information
            </h3>
            <FieldComparison
              label="LinkedIn URL"
              icon={<Building className="h-4 w-4" />}
              currentValue={currentForm.linkedinUrl}
              duplicateValue=""
              selectedValue={mergeSelections.linkedinUrl}
              onSelect={(value) => updateSelection('linkedinUrl', value)}
            />
            <FieldComparison
              label="Notes"
              icon={<Calendar className="h-4 w-4" />}
              currentValue={currentForm.notes}
              duplicateValue=""
              selectedValue={mergeSelections.notes}
              onSelect={(value) => updateSelection('notes', value)}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-6">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isExecuting}
          >
            Cancel
          </Button>
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={isExecuting}
          >
            Create Separate
          </Button>
          <Button
            onClick={handleMerge}
            disabled={isExecuting}
            className="min-w-[120px]"
          >
            {isExecuting ? (
              <>
                <div className="animate-spin rounded-full h-4 w-4 border-2 border-current border-t-transparent mr-2" />
                Merging...
              </>
            ) : (
              'Merge Contacts'
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
