import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { User, Mail, FileText } from 'lucide-react';
import {
  Button,
  Input,
  Label,
  Textarea,
  Card,
  CardHeader,
  CardContent
} from '../../ui';
import { ContactMethodsManager } from './components/ContactMethodsManager';
import { logger } from '../../../utils/logger';

export interface InformationStepProps {
  contactData: any;
  mode: 'create' | 'update';
  onNext?: (data: any) => void;
  onBack?: () => void;
  onSubmit?: (data: any) => void;
  isSubmitting?: boolean;
  hideButtons?: boolean;
  onChange?: (data: any) => void;
}

/* eslint-disable max-lines-per-function, complexity -- UI component with extensive form handling requires high complexity */
/* eslint-disable max-lines-per-function, complexity, no-useless-escape */
export const InformationStep: React.FC<InformationStepProps> = ({
  contactData,
  mode,
  onNext,
  onBack,
  onSubmit,
  isSubmitting = false,
  hideButtons = false,
  onChange
}) => {
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    jobTitle: '',
    companyName: '',
    notes: '',
    emails: [{ value: '', isPrimary: true }],
    phones: [{ value: '', isPrimary: true }],
    ...contactData
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isValidating, setIsValidating] = useState(false);

  // Update form data when contactData changes
  useEffect(() => {
    setFormData((prev: any) => {
      const updatedData = {
        ...prev,
        ...contactData
      };
      
      // Ensure default phone entry exists if no phones provided
      if (!updatedData.phones || updatedData.phones.length === 0) {
        updatedData.phones = [{ value: '', isPrimary: true }];
      }
      
      return updatedData;
    });
  }, [contactData]);

  const updateField = useCallback((field: string, value: any) => {
    const newFormData = {
      ...formData,
      [field]: value
    };
    
    setFormData(newFormData);

    // Notify parent of data changes
    onChange?.(newFormData);

    // Clear error when user starts typing
    if (errors[field]) {
      setErrors((prev: any) => ({
        ...prev,
        [field]: ''
      }));
    }
  }, [formData, onChange, errors]);

  /* eslint-disable-next-line complexity -- Form validation inherently requires checking multiple conditions */
  const validateForm = useCallback(() => {
    const newErrors: Record<string, string> = {};

    // Required fields
    if (!formData.firstName?.trim()) {
      newErrors.firstName = 'First name is required';
    }

    if (!formData.lastName?.trim()) {
      newErrors.lastName = 'Last name is required';
    }

    // Email validation (optional) - RFC 5322 compliant
    const validEmails = formData.emails?.filter((email: any) => email.value?.trim()) || [];
    if (validEmails.length > 0) {
      const invalidEmails = validEmails.filter((email: any) =>
        !/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(email.value)
      );
      if (invalidEmails.length > 0) {
        newErrors.emails = 'Please enter valid email addresses';
      }
    }

    // Phone validation (if provided) - More permissive for international formats
    const validPhones = formData.phones?.filter((phone: any) => phone.value?.trim()) || [];
    const invalidPhones = validPhones.filter((phone: any) =>
      !/^[+]?[\d\s\-()]{7,20}$/.test(phone.value)
    );
    if (invalidPhones.length > 0) {
      newErrors.phones = 'Please enter valid phone numbers';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData]);

  const handleNext = useCallback(async () => {
    setIsValidating(true);
    
    logger.debug('InformationStep: Validating form', { formData });

    if (validateForm()) {
      logger.debug('InformationStep: Form valid, proceeding', { mode });
      
      if (mode === 'update') {
        // For update mode, submit directly
        onSubmit?.(formData);
      } else {
        // For create mode, proceed to next step
        onNext?.(formData);
      }
    } else {
      logger.warn('InformationStep: Form validation failed', { errors });
    }
    
    setIsValidating(false);
  }, [formData, validateForm, mode, onNext, onSubmit]);

  const getNextButtonText = () => {
    if (isSubmitting) return 'Saving...';
    if (isValidating) return 'Validating...';
    
    switch (mode) {
      case 'update':
        return 'Save Changes';
      case 'create':
        return 'Next: Check for Duplicates';
      default:
        return 'Next';
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="h-full"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6 h-full">
        {/* Basic Information */}
        <Card className="h-fit">
          <CardHeader>
            <div className="flex items-center space-x-2">
              <User className="w-5 h-5 text-blue-500" />
              <h3 className="text-lg font-semibold">Basic Information</h3>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4">
              <div>
                <Label htmlFor="firstName">First Name *</Label>
                <Input
                  id="firstName"
                  value={formData.firstName}
                  onChange={(e) => updateField('firstName', e.target.value)}
                  className={errors.firstName ? 'border-red-500' : ''}
                  placeholder="Enter first name"
                  aria-required="true"
                  aria-invalid={!!errors.firstName}
                  aria-describedby={errors.firstName ? 'firstName-error' : undefined}
                />
                {errors.firstName && (
                  <p id="firstName-error" role="alert" className="text-sm text-red-600 mt-1">{errors.firstName}</p>
                )}
              </div>

              <div>
                <Label htmlFor="lastName">Last Name *</Label>
                <Input
                  id="lastName"
                  value={formData.lastName}
                  onChange={(e) => updateField('lastName', e.target.value)}
                  className={errors.lastName ? 'border-red-500' : ''}
                  placeholder="Enter last name"
                  aria-required="true"
                  aria-invalid={!!errors.lastName}
                  aria-describedby={errors.lastName ? 'lastName-error' : undefined}
                />
                {errors.lastName && (
                  <p id="lastName-error" role="alert" className="text-sm text-red-600 mt-1">{errors.lastName}</p>
                )}
              </div>
            </div>

            <div>
              <Label htmlFor="jobTitle">Job Title</Label>
              <Input
                id="jobTitle"
                value={formData.jobTitle}
                onChange={(e) => updateField('jobTitle', e.target.value)}
                placeholder="Enter job title"
              />
            </div>

            <div>
              <Label htmlFor="companyName">Company</Label>
              <Input
                id="companyName"
                value={formData.companyName}
                onChange={(e) => updateField('companyName', e.target.value)}
                placeholder="Enter company name"
              />
            </div>
          </CardContent>
        </Card>

        {/* Contact Methods */}
        <Card className="h-fit">
          <CardHeader>
            <div className="flex items-center space-x-2">
              <Mail className="w-5 h-5 text-green-500" />
              <h3 className="text-lg font-semibold">Contact Methods</h3>
            </div>
          </CardHeader>
          <CardContent>
            <ContactMethodsManager
              emails={formData.emails}
              phones={formData.phones}
              onEmailsChange={(emails) => updateField('emails', emails)}
              onPhonesChange={(phones) => updateField('phones', phones)}
              errors={{ 
                emails: errors.emails, 
                phones: errors.phones 
              }}
            />
          </CardContent>
        </Card>

        {/* Notes */}
        <Card className="h-fit xl:col-span-1 lg:col-span-2">
          <CardHeader>
            <div className="flex items-center space-x-2">
              <FileText className="w-5 h-5 text-purple-500" />
              <h3 className="text-lg font-semibold">Additional Information</h3>
            </div>
          </CardHeader>
          <CardContent>
            <div>
              <Label htmlFor="notes">Notes</Label>
              <Textarea
                id="notes"
                value={formData.notes}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => updateField('notes', e.target.value)}
                placeholder="Add any additional notes about this contact..."
                rows={3}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Action Buttons */}
      {!hideButtons && (
        <div className="flex justify-between pt-4">
          <div>
            {onBack && (
              <Button variant="outline" onClick={onBack}>
                Back
              </Button>
            )}
          </div>

          <Button 
            onClick={handleNext}
            disabled={isValidating || isSubmitting}
            className="min-w-[200px]"
          >
            {getNextButtonText()}
          </Button>
        </div>
      )}
    </motion.div>
  );
};