import React, { useState } from 'react';
import {
  X,
  AlertTriangle,
  Check,
  Merge,
  User,
  Mail,
  Phone,
  Building,
  Calendar,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  Separator,
  Alert,
  AlertDescription,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../../ui';

interface ContactMergeData {
  id: string;
  primaryContact: {
    id: string;
    name: string;
    email: string;
    phone?: string;
    company?: string;
    linkedin?: string;
    notes?: string;
    created_at: string;
    updated_at: string;
  };
  duplicateContact: {
    id: string;
    name: string;
    email: string;
    phone?: string;
    company?: string;
    linkedin?: string;
    notes?: string;
    created_at: string;
    updated_at: string;
  };
  suggestedMerge: {
    name: string;
    email: string;
    phone?: string;
    company?: string;
    linkedin?: string;
    notes?: string;
    keepHistory: boolean;
  };
  conflictFields: string[];
  confidence: number;
}

interface DuplicateMergeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mergeData: ContactMergeData | null;
  onConfirmMerge: (
    mergeData: ContactMergeData,
    customMerge?: any
  ) => Promise<void>;
  loading?: boolean;
}

const DuplicateMergeModal: React.FC<DuplicateMergeModalProps> = ({
  open,
  onOpenChange,
  mergeData,
  onConfirmMerge,
  loading = false,
}) => {
  const [customMerge, setCustomMerge] = useState<any>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  if (!mergeData) return null;

  const {
    primaryContact,
    duplicateContact,
    suggestedMerge,
    conflictFields,
    confidence,
  } = mergeData;

  const getFieldIcon = (field: string) => {
    switch (field.toLowerCase()) {
      case 'email':
        return Mail;
      case 'phone':
        return Phone;
      case 'company':
        return Building;
      case 'name':
        return User;
      default:
        return User;
    }
  };

  const getFieldValue = (contact: any, field: string) => {
    switch (field.toLowerCase()) {
      case 'name':
        return contact.name;
      case 'email':
        return contact.email;
      case 'phone':
        return contact.phone;
      case 'company':
        return contact.company;
      case 'linkedin':
        return contact.linkedin;
      case 'notes':
        return contact.notes;
      default:
        return contact[field];
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString();
  };

  const handleConfirmMerge = async () => {
    await onConfirmMerge(mergeData, customMerge);
    onOpenChange(false);
  };

  const handleFieldSelection = (
    field: string,
    source: 'primary' | 'duplicate' | 'custom',
    value?: any
  ) => {
    setCustomMerge((prev: any) => ({
      ...prev,
      [field]:
        source === 'custom'
          ? value
          : getFieldValue(
              source === 'primary' ? primaryContact : duplicateContact,
              field
            ),
    }));
  };

  const renderFieldComparison = (field: string) => {
    const Icon = getFieldIcon(field);
    const primaryValue = getFieldValue(primaryContact, field);
    const duplicateValue = getFieldValue(duplicateContact, field);
    const isConflict = conflictFields.includes(field);
    const selectedValue =
      customMerge?.[field] || getFieldValue(suggestedMerge, field);

    if (!primaryValue && !duplicateValue) return null;

    return (
      <div key={field} className="space-y-3">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-[var(--color-gray-500)]" />
          <span className="font-medium capitalize">{field}</span>
          {isConflict && (
            <Badge variant="destructive" className="text-xs">
              Conflict
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Primary Contact Value */}
          <Card
            className={`cursor-pointer transition-all ${
              selectedValue === primaryValue
                ? 'ring-2 ring-[var(--color-brand-500)] bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-950)]'
                : 'hover:bg-[var(--surface-subtle)] dark:hover:bg-[var(--surface-subtle-dark)]'
            }`}
            onClick={() => handleFieldSelection(field, 'primary')}
          >
            <CardContent className="p-3">
              <div className="text-xs text-[var(--color-gray-500)] mb-1">
                Primary Contact
              </div>
              <div className="text-sm font-medium truncate">
                {primaryValue || '—'}
              </div>
              <div className="text-xs text-[var(--color-gray-400)] mt-1">
                Created: {formatDate(primaryContact.created_at)}
              </div>
            </CardContent>
          </Card>

          {/* Duplicate Contact Value */}
          <Card
            className={`cursor-pointer transition-all ${
              selectedValue === duplicateValue
                ? 'ring-2 ring-[var(--color-brand-500)] bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-950)]'
                : 'hover:bg-[var(--surface-subtle)] dark:hover:bg-[var(--surface-subtle-dark)]'
            }`}
            onClick={() => handleFieldSelection(field, 'duplicate')}
          >
            <CardContent className="p-3">
              <div className="text-xs text-[var(--color-gray-500)] mb-1">
                Duplicate Contact
              </div>
              <div className="text-sm font-medium truncate">
                {duplicateValue || '—'}
              </div>
              <div className="text-xs text-[var(--color-gray-400)] mt-1">
                Created: {formatDate(duplicateContact.created_at)}
              </div>
            </CardContent>
          </Card>

          {/* Suggested Merge Value */}
          <Card
            className={`${
              !customMerge?.[field]
                ? 'ring-2 ring-[var(--color-success-600)] bg-[var(--color-success-50)]'
                : 'bg-[var(--surface-subtle)] dark:bg-[var(--surface-subtle-dark)]'
            }`}
          >
            <CardContent className="p-3">
              <div className="text-xs text-[var(--color-gray-500)] mb-1 flex items-center gap-1">
                <Check className="h-3 w-3" />
                Suggested
              </div>
              <div className="text-sm font-medium truncate">
                {selectedValue || '—'}
              </div>
              <div className="text-xs text-[var(--color-gray-400)] mt-1">
                AI Suggestion
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full max-w-4xl max-h-[90vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <div className="p-2 bg-[var(--color-warning-100)] dark:bg-[var(--color-warning-600)]/30 rounded-lg">
              <Merge className="h-5 w-5 text-[var(--color-warning-600)] dark:text-[var(--color-warning-400)]" />
            </div>
            <span>Merge Duplicate Contacts</span>
          </DialogTitle>
          <DialogDescription>
            {confidence}% confidence match • {conflictFields.length} conflict
            {conflictFields.length !== 1 ? 's' : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="p-0 overflow-y-auto max-h-[calc(90vh-160px)]">
          {conflictFields.length > 0 && (
            <Alert className="mb-6">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                Found {conflictFields.length} conflicting field
                {conflictFields.length !== 1 ? 's' : ''}:{' '}
                {conflictFields.join(', ')}. Please review and select the
                correct values below.
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-6">
            {/* Contact Overview */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <User className="h-4 w-4" />
                    Primary Contact
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 text-sm">
                    <div>
                      <strong>Name:</strong> {primaryContact.name}
                    </div>
                    <div>
                      <strong>Email:</strong> {primaryContact.email}
                    </div>
                    {primaryContact.phone && (
                      <div>
                        <strong>Phone:</strong> {primaryContact.phone}
                      </div>
                    )}
                    {primaryContact.company && (
                      <div>
                        <strong>Company:</strong> {primaryContact.company}
                      </div>
                    )}
                    <div className="text-xs text-[var(--color-gray-500)] mt-2">
                      Created: {formatDate(primaryContact.created_at)}
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <User className="h-4 w-4" />
                    Duplicate Contact
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2 text-sm">
                    <div>
                      <strong>Name:</strong> {duplicateContact.name}
                    </div>
                    <div>
                      <strong>Email:</strong> {duplicateContact.email}
                    </div>
                    {duplicateContact.phone && (
                      <div>
                        <strong>Phone:</strong> {duplicateContact.phone}
                      </div>
                    )}
                    {duplicateContact.company && (
                      <div>
                        <strong>Company:</strong> {duplicateContact.company}
                      </div>
                    )}
                    <div className="text-xs text-[var(--color-gray-500)] mt-2">
                      Created: {formatDate(duplicateContact.created_at)}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            <Separator />

            {/* Field-by-field comparison */}
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-medium">Field Comparison</h3>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAdvanced(!showAdvanced)}
                >
                  {showAdvanced ? 'Simple View' : 'Advanced View'}
                </Button>
              </div>

              {['name', 'email', 'phone', 'company', 'linkedin', 'notes'].map(
                (field) => renderFieldComparison(field)
              )}
            </div>

            {showAdvanced && (
              <div className="space-y-4">
                <Separator />
                <h3 className="text-lg font-medium">Advanced Options</h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Card>
                    <CardContent className="p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <Calendar className="h-4 w-4" />
                        <span className="font-medium">
                          History Preservation
                        </span>
                      </div>
                      <p className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mb-3">
                        Keep interaction history from both contacts
                      </p>
                      <Badge
                        variant={
                          suggestedMerge.keepHistory ? 'default' : 'outline'
                        }
                      >
                        {suggestedMerge.keepHistory ? 'Enabled' : 'Disabled'}
                      </Badge>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardContent className="p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <Merge className="h-4 w-4" />
                        <span className="font-medium">Merge Strategy</span>
                      </div>
                      <p className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mb-3">
                        How to handle conflicting data
                      </p>
                      <Badge variant="default">Smart Merge</Badge>
                    </CardContent>
                  </Card>
                </div>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="items-center justify-between border-t border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] mt-4 pt-4">
          <div className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
            This action cannot be undone. The duplicate contact will be
            permanently removed.
          </div>
          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button onClick={handleConfirmMerge} disabled={loading}>
              {loading ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2" />
                  Merging...
                </>
              ) : (
                <>
                  <Merge className="h-4 w-4 mr-2" />
                  Confirm Merge
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default DuplicateMergeModal;
