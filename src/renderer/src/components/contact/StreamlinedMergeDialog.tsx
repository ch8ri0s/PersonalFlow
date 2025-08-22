import React, { useState, useCallback, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../../ui';
import { Button, RadioGroup, RadioGroupItem, Checkbox } from '../../ui';
import { cn } from '../../lib/utils';
import { logger } from '../../utils/logger';

export interface StreamlinedContactData {
  firstName: string;
  lastName: string;
  jobTitle?: string;
  company?: string;
  notes?: string;
  emails?: Array<{ value: string; isPrimary?: boolean }>;
  phones?: Array<{ value: string; isPrimary?: boolean; type?: string }>;
  linkedinUrl?: string;
}

export interface DuplicateContact {
  id: string;
  name: string;
  confidence: number;
  // Contact data from database
  first_name?: string;
  last_name?: string;
  job_title?: string;
  company?: string;
  notes?: string;
  email?: string;
  phone?: string;
  linkedin?: string;
  emails?: Array<{ email: string; is_primary?: boolean }>;
  phones?: Array<{ phone: string; is_primary?: boolean; type?: string }>;
}

interface StreamlinedMergeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  duplicate: DuplicateContact;
  newContactData: StreamlinedContactData;
  onMergeComplete: (mergedData: StreamlinedContactData) => void;
  onSkip: () => void;
}

interface FieldSelections {
  [key: string]: 'existing' | 'new';
}

interface MergeField {
  fieldName: string;
  label: string;
  existingValue: any;
  newValue: any;
  type: 'text' | 'array';
}

// Sanitize HTML to prevent XSS attacks
const escapeHtml = (unsafe: string): string => {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

const formatFieldValue = (value: any, type: string): string => {
  if (!value || (Array.isArray(value) && value.length === 0)) {
    return '';
  }

  if (type === 'array') {
    if (Array.isArray(value)) {
      return value
        .map((item) => {
          if (typeof item === 'object') {
            // Handle both formats: { value: string } and { email/phone: string }
            const displayValue = item.value || item.email || item.phone || '';
            const sanitizedValue = escapeHtml(displayValue);
            const isPrimary = item.isPrimary || item.is_primary;
            return isPrimary ? `${sanitizedValue} (Primary)` : sanitizedValue;
          }
          return escapeHtml(String(item));
        })
        .filter(Boolean)
        .join(', ');
    }
  }

  return escapeHtml(String(value || ''));
};

const areFieldsIdentical = (existingValue: any, newValue: any, type: string): boolean => {
  if (type === 'array') {
    const existingStr = formatFieldValue(existingValue, type);
    const newStr = formatFieldValue(newValue, type);
    return existingStr === newStr;
  }
  return existingValue === newValue;
};

export const StreamlinedMergeDialog: React.FC<StreamlinedMergeDialogProps> = ({
  open,
  onOpenChange,
  duplicate,
  newContactData,
  onMergeComplete,
  onSkip,
}) => {
  const [showDifferentOnly, setShowDifferentOnly] = useState(true);
  const [isExecuting, setIsExecuting] = useState(false);
  const [fieldSelections, setFieldSelections] = useState<FieldSelections>({});

  // Convert database contact format to streamlined format for existing contact
  const existingContactData: StreamlinedContactData = useMemo(() => {
    // Convert database emails format
    const emails: Array<{ value: string; isPrimary?: boolean }> = [];
    
    // Handle single email field
    if (duplicate.email) {
      emails.push({ value: duplicate.email, isPrimary: true });
    }
    
    // Handle emails array
    if (duplicate.emails?.length) {
      duplicate.emails.forEach(emailObj => {
        if (emailObj.email && !emails.find(e => e.value === emailObj.email)) {
          emails.push({ 
            value: emailObj.email, 
            isPrimary: emailObj.is_primary || false 
          });
        }
      });
    }

    // Convert database phones format  
    const phones: Array<{ value: string; isPrimary?: boolean; type?: string }> = [];
    
    // Handle single phone field
    if (duplicate.phone) {
      phones.push({ value: duplicate.phone, isPrimary: true, type: 'work' });
    }
    
    // Handle phones array
    if (duplicate.phones?.length) {
      duplicate.phones.forEach(phoneObj => {
        if (phoneObj.phone && !phones.find(p => p.value === phoneObj.phone)) {
          phones.push({ 
            value: phoneObj.phone, 
            isPrimary: phoneObj.is_primary || false,
            type: phoneObj.type || 'work'
          });
        }
      });
    }

    return {
      firstName: duplicate.first_name || '',
      lastName: duplicate.last_name || '',
      jobTitle: duplicate.job_title || '',
      company: duplicate.company || '',
      notes: duplicate.notes || '',
      emails,
      phones,
      linkedinUrl: duplicate.linkedin || ''
    };
  }, [duplicate]);

  // Define all fields for comparison
  const allFields: MergeField[] = useMemo(() => [
    {
      fieldName: 'firstName',
      label: 'First Name',
      existingValue: existingContactData.firstName,
      newValue: newContactData.firstName,
      type: 'text',
    },
    {
      fieldName: 'lastName',
      label: 'Last Name', 
      existingValue: existingContactData.lastName,
      newValue: newContactData.lastName,
      type: 'text',
    },
    {
      fieldName: 'jobTitle',
      label: 'Job Title',
      existingValue: existingContactData.jobTitle,
      newValue: newContactData.jobTitle,
      type: 'text',
    },
    {
      fieldName: 'company',
      label: 'Company',
      existingValue: existingContactData.company,
      newValue: newContactData.company,
      type: 'text',
    },
    {
      fieldName: 'emails',
      label: 'Email Addresses',
      existingValue: existingContactData.emails,
      newValue: newContactData.emails,
      type: 'array',
    },
    {
      fieldName: 'phones',
      label: 'Phone Numbers',
      existingValue: existingContactData.phones,
      newValue: newContactData.phones,
      type: 'array',
    },
    {
      fieldName: 'linkedinUrl',
      label: 'LinkedIn URL',
      existingValue: existingContactData.linkedinUrl,
      newValue: newContactData.linkedinUrl,
      type: 'text',
    },
    {
      fieldName: 'notes',
      label: 'Notes',
      existingValue: existingContactData.notes,
      newValue: newContactData.notes,
      type: 'text',
    },
  ], [existingContactData, newContactData]);

  // Filter fields to show based on toggle
  const fieldsToShow = useMemo(() => {
    if (showDifferentOnly) {
      return allFields.filter(field => 
        !areFieldsIdentical(field.existingValue, field.newValue, field.type)
      );
    }
    return allFields;
  }, [allFields, showDifferentOnly]);

  // Initialize field selections (default to 'new' for different fields, 'existing' for same)
  React.useEffect(() => {
    const initialSelections: FieldSelections = {};
    
    allFields.forEach(field => {
      const areIdentical = areFieldsIdentical(field.existingValue, field.newValue, field.type);
      // Default to 'new' if values are different, 'existing' if they're the same
      initialSelections[field.fieldName] = areIdentical ? 'existing' : 'new';
    });
    
    setFieldSelections(initialSelections);
  }, [allFields]);

  const handleFieldSelection = useCallback((fieldName: string, selection: 'existing' | 'new') => {
    setFieldSelections(prev => ({
      ...prev,
      [fieldName]: selection,
    }));
  }, []);

  const handleMerge = useCallback(async () => {
    setIsExecuting(true);
    
    try {
      // Create merged contact data based on selections
      const mergedData: StreamlinedContactData = { ...newContactData };
      
      Object.entries(fieldSelections).forEach(([fieldName, selection]) => {
        const field = allFields.find(f => f.fieldName === fieldName);
        if (field && selection === 'existing') {
          // Use existing value
          (mergedData as any)[fieldName] = field.existingValue;
        }
        // If selection is 'new', we already have the new value in mergedData
      });

      logger.info('StreamlinedMergeDialog: Merging contact data', { 
        duplicateId: duplicate.id,
        mergedFields: Object.keys(fieldSelections).filter(key => fieldSelections[key] === 'existing'),
        newFields: Object.keys(fieldSelections).filter(key => fieldSelections[key] === 'new')
      });

      onMergeComplete(mergedData);

    } catch (error: any) {
      logger.error('StreamlinedMergeDialog: Merge failed', { error });
    } finally {
      setIsExecuting(false);
    }
  }, [fieldSelections, allFields, newContactData, duplicate.id, onMergeComplete]);

  const handleCancel = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  const handleSkipDuplicate = useCallback(() => {
    logger.info('StreamlinedMergeDialog: Skipping duplicate, creating new contact', { 
      duplicateId: duplicate.id 
    });
    onSkip();
  }, [duplicate.id, onSkip]);

  if (fieldsToShow.length === 0 && showDifferentOnly) {
    // No differences found, auto-merge with existing data
    React.useEffect(() => {
      if (open) {
        logger.info('StreamlinedMergeDialog: No differences found, suggesting merge with existing', { 
          duplicateId: duplicate.id 
        });
      }
    }, [open, duplicate.id]);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Potential Duplicate Contact Found</DialogTitle>
          <DialogDescription>
            We found a similar contact: <strong>{duplicate.name}</strong> ({duplicate.confidence}% match).
            Choose how to handle the duplicate information.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Toggle for showing different fields only */}
          <div className="flex items-center space-x-2">
            <Checkbox
              id="showDifferentOnly"
              checked={showDifferentOnly}
              onCheckedChange={(checked) => setShowDifferentOnly(checked === true)}
            />
            <label
              htmlFor="showDifferentOnly"
              className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
            >
              Show only different fields
            </label>
          </div>

          {fieldsToShow.length === 0 ? (
            <div className="text-center p-6 bg-green-50 dark:bg-green-900/20 rounded-lg">
              <p className="text-green-700 dark:text-green-300">
                The contacts appear to be identical. You can merge them safely or create a new contact anyway.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Select which information to keep for each field:
              </p>
              
              {fieldsToShow.map((field) => {
                const existingDisplay = formatFieldValue(field.existingValue, field.type);
                const newDisplay = formatFieldValue(field.newValue, field.type);
                const isEmpty = (value: string) => !value || value.trim() === '';
                
                return (
                  <div key={field.fieldName} className="border rounded-lg p-4">
                    <h4 className="font-medium mb-3">{field.label}</h4>
                    
                    <RadioGroup
                      value={fieldSelections[field.fieldName] || 'new'}
                      onValueChange={(value) => 
                        handleFieldSelection(field.fieldName, value as 'existing' | 'new')
                      }
                      className="space-y-2"
                    >
                      {/* Existing contact option */}
                      <div className="flex items-start space-x-3">
                        <RadioGroupItem value="existing" id={`${field.fieldName}-existing`} />
                        <div className="flex-1">
                          <label
                            htmlFor={`${field.fieldName}-existing`}
                            className="text-sm font-medium cursor-pointer"
                          >
                            Keep existing ({duplicate.name})
                          </label>
                          <div className={cn(
                            "mt-1 p-2 bg-blue-50 dark:bg-blue-900/20 rounded text-sm",
                            isEmpty(existingDisplay) && "text-muted-foreground italic"
                          )}>
                            {existingDisplay || 'No value'}
                          </div>
                        </div>
                      </div>
                      
                      {/* New contact option */}
                      <div className="flex items-start space-x-3">
                        <RadioGroupItem value="new" id={`${field.fieldName}-new`} />
                        <div className="flex-1">
                          <label
                            htmlFor={`${field.fieldName}-new`}
                            className="text-sm font-medium cursor-pointer"
                          >
                            Use new value
                          </label>
                          <div className={cn(
                            "mt-1 p-2 bg-green-50 dark:bg-green-900/20 rounded text-sm",
                            isEmpty(newDisplay) && "text-muted-foreground italic"
                          )}>
                            {newDisplay || 'No value'}
                          </div>
                        </div>
                      </div>
                    </RadioGroup>
                  </div>
                );
              })}
            </div>
          )}

          {/* Actions */}
          <div className="flex justify-between pt-4 border-t">
            <Button variant="outline" onClick={handleCancel}>
              Cancel
            </Button>
            
            <div className="flex gap-2">
              <Button 
                variant="outline" 
                onClick={handleSkipDuplicate}
                disabled={isExecuting}
              >
                Create New Anyway
              </Button>
              <Button 
                onClick={handleMerge}
                disabled={isExecuting}
              >
                {isExecuting ? 'Merging...' : 'Merge Contacts'}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default StreamlinedMergeDialog;