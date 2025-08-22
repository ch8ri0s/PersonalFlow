import React from 'react';
import { Plus, X } from 'lucide-react';
import { 
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui';
import type { UseStreamlinedContactFormReturn } from '../../hooks/useStreamlinedContactForm';

interface StreamlinedContactFormProps {
  formHook: UseStreamlinedContactFormReturn;
}

export const StreamlinedContactForm: React.FC<StreamlinedContactFormProps> = ({
  formHook
}) => {
  const {
    formData,
    validationErrors,
    updateFormField,
    addEmail,
    removeEmail,
    updateEmail,
    addPhone,
    removePhone,
    updatePhone,
  } = formHook;

  return (
    <div className="space-y-6">
      {/* Basic Information */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="firstName">First Name *</Label>
          <Input
            id="firstName"
            value={formData.firstName}
            onChange={(e) => updateFormField('firstName', e.target.value)}
            className={validationErrors.firstName ? 'border-red-500' : ''}
            placeholder="John"
          />
          {validationErrors.firstName && (
            <p className="text-red-500 text-xs mt-1">{validationErrors.firstName}</p>
          )}
        </div>
        
        <div>
          <Label htmlFor="lastName">Last Name *</Label>
          <Input
            id="lastName"
            value={formData.lastName}
            onChange={(e) => updateFormField('lastName', e.target.value)}
            className={validationErrors.lastName ? 'border-red-500' : ''}
            placeholder="Doe"
          />
          {validationErrors.lastName && (
            <p className="text-red-500 text-xs mt-1">{validationErrors.lastName}</p>
          )}
        </div>
      </div>

      {/* Job & Company */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="jobTitle">Job Title</Label>
          <Input
            id="jobTitle"
            value={formData.jobTitle}
            onChange={(e) => updateFormField('jobTitle', e.target.value)}
            placeholder="Software Engineer"
          />
        </div>
        
        <div>
          <Label htmlFor="company">Company</Label>
          <Input
            id="company"
            value={formData.company}
            onChange={(e) => updateFormField('company', e.target.value)}
            placeholder="Acme Corp"
          />
        </div>
      </div>

      {/* Email Addresses */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <Label>Email Addresses</Label>
          <Button type="button" variant="outline" size="sm" onClick={addEmail}>
            <Plus className="h-4 w-4 mr-1" />
            Add Email
          </Button>
        </div>
        
        {formData.emails?.map((email, index) => (
          <div key={index} className="flex gap-2 mb-2">
            <Input
              value={email.value}
              onChange={(e) => updateEmail(index, 'value', e.target.value)}
              placeholder="john@example.com"
              className={validationErrors[`email-${index}`] ? 'border-red-500' : ''}
            />
            <Button 
              type="button" 
              variant="outline" 
              size="sm" 
              onClick={() => removeEmail(index)}
              disabled={formData.emails?.length === 1}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))}
        
        {formData.emails?.some((_, index) => validationErrors[`email-${index}`]) && (
          <div className="space-y-1">
            {formData.emails.map((_, index) => 
              validationErrors[`email-${index}`] && (
                <p key={index} className="text-red-500 text-xs">
                  Email {index + 1}: {validationErrors[`email-${index}`]}
                </p>
              )
            )}
          </div>
        )}
      </div>

      {/* Phone Numbers */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <Label>Phone Numbers</Label>
          <Button type="button" variant="outline" size="sm" onClick={addPhone}>
            <Plus className="h-4 w-4 mr-1" />
            Add Phone
          </Button>
        </div>
        
        {formData.phones?.map((phone, index) => (
          <div key={index} className="flex gap-2 mb-2">
            <Input
              value={phone.value}
              onChange={(e) => updatePhone(index, 'value', e.target.value)}
              placeholder="+1 (555) 123-4567"
              className={validationErrors[`phone-${index}`] ? 'border-red-500' : ''}
            />
            <Select 
              value={phone.type} 
              onValueChange={(value) => updatePhone(index, 'type', value)}
            >
              <SelectTrigger className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="work">Work</SelectItem>
                <SelectItem value="mobile">Mobile</SelectItem>
                <SelectItem value="home">Home</SelectItem>
              </SelectContent>
            </Select>
            <Button 
              type="button" 
              variant="outline" 
              size="sm" 
              onClick={() => removePhone(index)}
              disabled={formData.phones?.length === 1}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))}
        
        {formData.phones?.some((_, index) => validationErrors[`phone-${index}`]) && (
          <div className="space-y-1">
            {formData.phones.map((_, index) => 
              validationErrors[`phone-${index}`] && (
                <p key={index} className="text-red-500 text-xs">
                  Phone {index + 1}: {validationErrors[`phone-${index}`]}
                </p>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default StreamlinedContactForm;