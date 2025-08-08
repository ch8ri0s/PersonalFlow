import React, { useState, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from './ui/dialog';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Separator } from './ui/separator';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { CheckCircle2, Circle, User, Building, Mail, Phone, Calendar, MapPin } from 'lucide-react';
import { cn } from '../lib/utils';
import { logger } from '../utils/logger';
import { DuplicateContact, UnifiedContactFormData, ContactMethodEntry } from '../types/UnifiedContactModal';
import { 
  MergeSelections, 
  initializeMergeSelections, 
  mergeSelectionsToFormData, 
  executeContactMerge 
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
  type = 'text'
}) => {
  if (!currentValue && !duplicateValue) return null;

  const renderValue = (value: string, source: 'current' | 'duplicate') => {
    if (!value) return <span className="text-muted-foreground">Not provided</span>;
    
    if (type === 'badge') {
      return <Badge variant="outline">{value}</Badge>;
    }
    
    return <span className="font-medium">{value}</span>;
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        {icon}
        <h4 className="text-sm font-medium">{label}</h4>
      </div>
      
      <div className="grid grid-cols-2 gap-4">
        <Card 
          className={cn(
            "cursor-pointer transition-colors border-2",
            selectedValue === currentValue ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground"
          )}
          onClick={() => onSelect(currentValue)}
        >
          <CardContent className="p-3">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <div className="text-xs text-muted-foreground mb-1">New Contact</div>
                {renderValue(currentValue, 'current')}
              </div>
              {selectedValue === currentValue ? (
                <CheckCircle2 className="h-4 w-4 text-primary" />
              ) : (
                <Circle className="h-4 w-4 text-muted-foreground" />
              )}
            </div>
          </CardContent>
        </Card>

        <Card 
          className={cn(
            "cursor-pointer transition-colors border-2",
            selectedValue === duplicateValue ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground"
          )}
          onClick={() => onSelect(duplicateValue)}
        >
          <CardContent className="p-3">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <div className="text-xs text-muted-foreground mb-1">Existing Contact</div>
                {renderValue(duplicateValue, 'duplicate')}
              </div>
              {selectedValue === duplicateValue ? (
                <CheckCircle2 className="h-4 w-4 text-primary" />
              ) : (
                <Circle className="h-4 w-4 text-muted-foreground" />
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
  onSelect
}) => {
  const allItems = [...currentItems, ...duplicateItems];
  const uniqueItems = allItems.filter((item, index, arr) => 
    arr.findIndex(i => i.value === item.value) === index
  );

  // Define hooks before any conditional return
  const toggleItem = useCallback((item: ContactMethodEntry) => {
    const isSelected = selectedItems.some(selected => selected.value === item.value);
    
    if (isSelected) {
      onSelect(selectedItems.filter(selected => selected.value !== item.value));
    } else {
      onSelect([...selectedItems, item]);
    }
  }, [selectedItems, onSelect]);

  if (uniqueItems.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        {icon}
        <h4 className="text-sm font-medium">{label}</h4>
      </div>
      
      <div className="space-y-2">
        {uniqueItems.map((item) => {
          const isSelected = selectedItems.some(selected => selected.value === item.value);
          const isFromCurrent = currentItems.some(current => current.value === item.value);
          
          return (
            <Card 
              key={item.id}
              className={cn(
                "cursor-pointer transition-colors border-2",
                isSelected ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground"
              )}
              onClick={() => toggleItem(item)}
            >
              <CardContent className="p-3">
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{item.value}</span>
                      {item.isPrimary && <Badge variant="secondary" className="text-xs">Primary</Badge>}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      From {isFromCurrent ? 'new contact' : 'existing contact'}
                    </div>
                  </div>
                  {isSelected ? (
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                  ) : (
                    <Circle className="h-4 w-4 text-muted-foreground" />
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
  onMergeComplete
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
        mergedData
      });
      
      onMergeComplete(mergedData);
      onOpenChange(false);
    } catch (error) {
      logger.error('Failed to execute contact merge', {
        error: error instanceof Error ? error.message : 'Unknown error',
        duplicateId: duplicate.id
      });
      // TODO: Show error toast
    } finally {
      setIsExecuting(false);
    }
  }, [mergeSelections, duplicate.id, onMergeComplete, onOpenChange]);

  const updateSelection = useCallback((field: keyof MergeSelections, value: any) => {
    setMergeSelections(prev => ({
      ...prev,
      [field]: value
    }));
  }, []);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            Merge Contacts
          </DialogTitle>
          <DialogDescription>
            We found a potential duplicate contact. Choose which information to keep for the merged contact.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Duplicate Detection Info */}
          <Card className="bg-amber-50 border-amber-200 dark:bg-amber-950/20 dark:border-amber-800">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2">
                <Badge variant="secondary" className="bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                  {Math.round(duplicate.confidence)}% Match
                </Badge>
                Potential Duplicate Detected
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <div className="text-sm text-muted-foreground">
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
                  <span className="text-xs text-muted-foreground">Matching fields: </span>
                  {duplicate.matchingFields.map((field, index) => (
                    <Badge key={field} variant="outline" className="text-xs mr-1">
                      {field}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Basic Information */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Basic Information</h3>
            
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
              duplicateValue={duplicate.name?.split(' ').slice(1).join(' ') || ''}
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
              duplicateValue="" // Duplicate doesn't have job title in interface
              selectedValue={mergeSelections.jobTitle}
              onSelect={(value) => updateSelection('jobTitle', value)}
            />
          </div>

          <Separator />

          {/* Contact Methods */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Contact Methods</h3>
            
            <ContactMethodComparison
              label="Email Addresses"
              icon={<Mail className="h-4 w-4" />}
              currentItems={currentForm.emails}
              duplicateItems={duplicate.email ? [{
                id: `duplicate-email-${duplicate.id}`,
                value: duplicate.email,
                isPrimary: false
              }] : []}
              selectedItems={mergeSelections.emails}
              onSelect={(items) => updateSelection('emails', items)}
            />

            <ContactMethodComparison
              label="Phone Numbers"
              icon={<Phone className="h-4 w-4" />}
              currentItems={currentForm.phones}
              duplicateItems={duplicate.phone ? [{
                id: `duplicate-phone-${duplicate.id}`,
                value: duplicate.phone,
                isPrimary: false
              }] : []}
              selectedItems={mergeSelections.phones}
              onSelect={(items) => updateSelection('phones', items)}
            />

            <ContactMethodComparison
              label="Addresses"
              icon={<MapPin className="h-4 w-4" />}
              currentItems={currentForm.addresses}
              duplicateItems={[]} // Duplicate doesn't have addresses in interface
              selectedItems={mergeSelections.addresses}
              onSelect={(items) => updateSelection('addresses', items)}
            />
          </div>

          <Separator />

          {/* Additional Information */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold">Additional Information</h3>
            
            <FieldComparison
              label="LinkedIn URL"
              icon={<Building className="h-4 w-4" />}
              currentValue={currentForm.linkedinUrl}
              duplicateValue="" // Duplicate doesn't have LinkedIn URL in interface
              selectedValue={mergeSelections.linkedinUrl}
              onSelect={(value) => updateSelection('linkedinUrl', value)}
            />

            <FieldComparison
              label="Notes"
              icon={<Calendar className="h-4 w-4" />}
              currentValue={currentForm.notes}
              duplicateValue="" // Duplicate doesn't have notes in interface
              selectedValue={mergeSelections.notes}
              onSelect={(value) => updateSelection('notes', value)}
            />
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-6 border-t">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isExecuting}
          >
            Cancel
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              // Create separate contact (just close dialog)
              onOpenChange(false);
            }}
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