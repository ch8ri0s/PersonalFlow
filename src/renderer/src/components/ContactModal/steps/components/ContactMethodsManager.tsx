import React, { useCallback } from 'react';
import { Plus, X, Mail, Phone, Star, GripVertical } from 'lucide-react';
import {
  Button,
  Input,
  Label
} from '../../../ui';

export interface ContactMethod {
  value: string;
  isPrimary?: boolean;
}

export interface ContactMethodsManagerProps {
  emails: ContactMethod[];
  phones: ContactMethod[];
  onEmailsChange: (emails: ContactMethod[]) => void;
  onPhonesChange: (phones: ContactMethod[]) => void;
  errors?: {
    emails?: string;
    phones?: string;
  };
}

export const ContactMethodsManager: React.FC<ContactMethodsManagerProps> = ({
  emails,
  phones,
  onEmailsChange,
  onPhonesChange,
  errors = {}
}) => {
  // Helper function to update primary status automatically (first item is primary)
  const updatePrimaryStatus = useCallback((items: ContactMethod[]) => {
    return items.map((item, index) => ({
      ...item,
      isPrimary: index === 0
    }));
  }, []);

  // Email management
  const addEmail = useCallback(() => {
    const newEmails = updatePrimaryStatus([...emails, { value: '', isPrimary: false }]);
    onEmailsChange(newEmails);
  }, [emails, onEmailsChange, updatePrimaryStatus]);

  const updateEmail = useCallback((index: number, field: keyof ContactMethod, value: any) => {
    const newEmails = [...emails];
    newEmails[index] = { ...newEmails[index], [field]: value };
    
    // Update primary status automatically
    const updatedEmails = updatePrimaryStatus(newEmails);
    onEmailsChange(updatedEmails);
  }, [emails, onEmailsChange, updatePrimaryStatus]);

  const removeEmail = useCallback((index: number) => {
    const newEmails = emails.filter((_, i) => i !== index);
    const updatedEmails = updatePrimaryStatus(newEmails);
    onEmailsChange(updatedEmails);
  }, [emails, onEmailsChange, updatePrimaryStatus]);

  const moveEmail = useCallback((fromIndex: number, toIndex: number) => {
    const newEmails = [...emails];
    const [movedItem] = newEmails.splice(fromIndex, 1);
    newEmails.splice(toIndex, 0, movedItem);
    
    const updatedEmails = updatePrimaryStatus(newEmails);
    onEmailsChange(updatedEmails);
  }, [emails, onEmailsChange, updatePrimaryStatus]);

  // Phone management
  const addPhone = useCallback(() => {
    const newPhones = updatePrimaryStatus([...phones, { value: '', isPrimary: false }]);
    onPhonesChange(newPhones);
  }, [phones, onPhonesChange, updatePrimaryStatus]);

  const updatePhone = useCallback((index: number, field: keyof ContactMethod, value: any) => {
    const newPhones = [...phones];
    newPhones[index] = { ...newPhones[index], [field]: value };
    
    // Update primary status automatically
    const updatedPhones = updatePrimaryStatus(newPhones);
    onPhonesChange(updatedPhones);
  }, [phones, onPhonesChange, updatePrimaryStatus]);

  const removePhone = useCallback((index: number) => {
    const newPhones = phones.filter((_, i) => i !== index);
    const updatedPhones = updatePrimaryStatus(newPhones);
    onPhonesChange(updatedPhones);
  }, [phones, onPhonesChange, updatePrimaryStatus]);

  const movePhone = useCallback((fromIndex: number, toIndex: number) => {
    const newPhones = [...phones];
    const [movedItem] = newPhones.splice(fromIndex, 1);
    newPhones.splice(toIndex, 0, movedItem);
    
    const updatedPhones = updatePrimaryStatus(newPhones);
    onPhonesChange(updatedPhones);
  }, [phones, onPhonesChange, updatePrimaryStatus]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {/* Email Addresses */}
      <div className="min-w-0">
        <div className="flex items-center justify-between mb-3">
          <Label className="flex items-center space-x-2 shrink-0">
            <Mail className="w-4 h-4" />
            <span>Email Addresses *</span>
          </Label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addEmail}
            className="h-8 shrink-0"
          >
            <Plus className="w-4 h-4 mr-1" />
            Add Email
          </Button>
        </div>

        <div className="space-y-2">
          {emails.map((email, index) => (
            <div key={index} className="flex items-center gap-2 group min-w-0">
              {/* Drag handle - only show when more than one email */}
              {emails.length > 1 && (
                <div className="cursor-move opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                  <GripVertical className="w-4 h-4 text-gray-400" />
                </div>
              )}
              
              <div className="flex-1 min-w-0">
                <Input
                  type="email"
                  value={email.value}
                  onChange={(e) => updateEmail(index, 'value', e.target.value)}
                  placeholder="Enter email address"
                  className={errors.emails ? 'border-red-500' : ''}
                />
              </div>
              
              <div className="flex items-center gap-1 shrink-0">
                <Star 
                  className={`w-4 h-4 ${email.isPrimary ? 'text-yellow-500 fill-current' : 'text-gray-300'}`} 
                />
                {email.isPrimary && (
                  <Label className="text-xs text-yellow-600 font-medium whitespace-nowrap">Primary</Label>
                )}
              </div>

              {emails.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => removeEmail(index)}
                  className="h-11 w-11 p-0 text-red-500 hover:text-red-700 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                  aria-label={`Remove email ${email.value}`}
                >
                  <X className="w-4 h-4" />
                </Button>
              )}
            </div>
          ))}
        </div>

        {errors.emails && (
          <p className="text-sm text-red-600 mt-1">{errors.emails}</p>
        )}
      </div>

      {/* Phone Numbers */}
      <div className="min-w-0">
        <div className="flex items-center justify-between mb-3">
          <Label className="flex items-center space-x-2 shrink-0">
            <Phone className="w-4 h-4" />
            <span>Phone Numbers</span>
          </Label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addPhone}
            className="h-8 shrink-0"
          >
            <Plus className="w-4 h-4 mr-1" />
            Add Phone
          </Button>
        </div>

        <div className="space-y-2">
          {phones.map((phone, index) => (
            <div key={index} className="flex items-center gap-2 group min-w-0">
              {/* Drag handle - only show when more than one phone */}
              {phones.length > 1 && (
                <div className="cursor-move opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                  <GripVertical className="w-4 h-4 text-gray-400" />
                </div>
              )}
              
              <div className="flex-1 min-w-0">
                <Input
                  type="tel"
                  value={phone.value}
                  onChange={(e) => updatePhone(index, 'value', e.target.value)}
                  placeholder="Enter phone number"
                  className={errors.phones ? 'border-red-500' : ''}
                />
              </div>
              
              <div className="flex items-center gap-1 shrink-0">
                <Star 
                  className={`w-4 h-4 ${phone.isPrimary ? 'text-yellow-500 fill-current' : 'text-gray-300'}`} 
                />
                {phone.isPrimary && (
                  <Label className="text-xs text-yellow-600 font-medium whitespace-nowrap">Primary</Label>
                )}
              </div>

              {phones.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => removePhone(index)}
                  className="h-11 w-11 p-0 text-red-500 hover:text-red-700 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                  aria-label={`Remove phone ${phone.value}`}
                >
                  <X className="w-4 h-4" />
                </Button>
              )}
            </div>
          ))}
        </div>

        {errors.phones && (
          <p className="text-sm text-red-600 mt-1">{errors.phones}</p>
        )}
      </div>
    </div>
  );
};