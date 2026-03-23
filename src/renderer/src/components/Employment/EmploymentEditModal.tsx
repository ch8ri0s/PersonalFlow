// SPDX-License-Identifier: EUPL-1.2
/**
 * EmploymentEditModal - Edit employment relationship dates and job title
 * Story 1.8: Record Employment History with Dates (AC #2)
 */
import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  Input,
  Label,
  Button,
  Checkbox,
} from '../../ui';
import { useEmploymentEditForm } from './useEmploymentEditForm';
import type { EmploymentData } from './EmploymentHistoryCard';

interface EmploymentEditModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employment: EmploymentData;
  contactId: string;
  onSuccess: () => void;
  t: (key: string) => string;
}

/**
 * Modal for editing employment relationship dates and job title
 * AC #3: Setting end_date automatically sets is_current to false
 */
export const EmploymentEditModal: React.FC<EmploymentEditModalProps> = ({
  open,
  onOpenChange,
  employment,
  contactId,
  onSuccess,
  t,
}) => {
  const form = useEmploymentEditForm({ employment, contactId, onSuccess, t });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-[425px]"
        data-testid="employment-edit-modal"
      >
        <DialogHeader>
          <DialogTitle>
            {t('contacts.editEmployment') || 'Edit Employment'}
          </DialogTitle>
          <DialogDescription>
            {t('contacts.editEmploymentDescription') ||
              `Update employment details for ${employment.companyName}`}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          {/* Company Name (read-only) */}
          <div className="grid gap-2">
            <Label className="text-muted-foreground">
              {t('contacts.company') || 'Company'}
            </Label>
            <p className="text-sm font-medium">{employment.companyName}</p>
          </div>

          {/* Job Title */}
          <div className="grid gap-2">
            <Label htmlFor="jobTitle">
              {t('contacts.jobTitle') || 'Job Title'}
            </Label>
            <Input
              id="jobTitle"
              value={form.jobTitle}
              onChange={(e) => form.setJobTitle(e.target.value)}
              placeholder={
                t('contacts.enterJobTitlePlaceholder') ||
                'e.g. Software Engineer'
              }
              className="bg-[var(--input-background)]"
              data-testid="employment-edit-job-title"
            />
          </div>

          {/* Start Date */}
          <div className="grid gap-2">
            <Label htmlFor="startDate">
              {t('contacts.startDate') || 'Start Date'}
            </Label>
            <Input
              id="startDate"
              type="date"
              value={form.startDate}
              onChange={(e) => form.setStartDate(e.target.value)}
              className="bg-[var(--input-background)]"
              data-testid="employment-edit-start-date"
            />
          </div>

          {/* End Date */}
          <div className="grid gap-2">
            <Label htmlFor="endDate">
              {t('contacts.endDate') || 'End Date'}
            </Label>
            <Input
              id="endDate"
              type="date"
              value={form.endDate}
              onChange={(e) => form.setEndDate(e.target.value)}
              disabled={form.isCurrent}
              className="bg-[var(--input-background)]"
              data-testid="employment-edit-end-date"
            />
          </div>

          {/* Currently Working Here */}
          <div className="flex items-center space-x-2">
            <Checkbox
              id="isCurrent"
              checked={form.isCurrent}
              onCheckedChange={(checked) =>
                form.setIsCurrent(checked as boolean)
              }
              data-testid="employment-edit-is-current"
            />
            <Label
              htmlFor="isCurrent"
              className="text-sm font-normal cursor-pointer"
            >
              {t('contacts.currentlyWorking') || 'Currently working here'}
            </Label>
          </div>

          {/* Error message */}
          {form.error && (
            <p
              className="text-sm text-destructive"
              data-testid="employment-edit-error"
            >
              {form.error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={form.isSaving}
          >
            {t('common.cancel') || 'Cancel'}
          </Button>
          <Button
            onClick={form.handleSave}
            disabled={form.isSaving}
            data-testid="employment-edit-save"
          >
            {form.isSaving
              ? t('common.saving') || 'Saving...'
              : t('common.save') || 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
