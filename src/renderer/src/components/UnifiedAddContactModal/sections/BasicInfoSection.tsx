import React from 'react';
import { UnifiedContactFormData } from '../../../types/UnifiedContactModal';
import { CompanyAutocomplete } from '../../CompanyAutocomplete';

interface BasicInfoSectionProps {
  formData: UnifiedContactFormData;
  onFieldUpdate: (field: keyof UnifiedContactFormData, value: string) => void;
  validation: {
    errors: Record<string, { message: string }>;
  };
  firstInputRef?: React.RefObject<HTMLInputElement>;
}

export const BasicInfoSection: React.FC<BasicInfoSectionProps> = ({
  formData,
  onFieldUpdate,
  validation,
  firstInputRef,
}) => {
  return (
    <div>
      <h3 className="text-sm font-medium text-zinc-700 dark:text-zinc-300 border-b border-zinc-200 dark:border-zinc-700 pb-2 mb-4">
        Basic Information
      </h3>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div>
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            First Name <span className="text-red-500">*</span>
          </label>
          <input
            ref={firstInputRef}
            required
            value={formData.firstName}
            onChange={(e) => onFieldUpdate('firstName', e.target.value)}
            className="w-full rounded-lg bg-[color-mix(in_oklab,var(--color-gray-50)_60%,transparent)] dark:bg-[color-mix(in_oklab,var(--color-gray-900)_50%,transparent)] border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] focus:border-[var(--color-brand-500)] dark:focus:border-[var(--color-brand-400)] px-3 py-2 text-sm outline-none transition text-[var(--color-gray-800)] dark:text-[var(--color-gray-200)] placeholder-[var(--color-gray-500)]"
            placeholder="Dana"
          />
          {validation.errors.firstName && (
            <p className="text-xs text-[var(--color-red-600)] dark:text-[var(--color-red-400)] mt-1">
              {validation.errors.firstName.message}
            </p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Last Name <span className="text-red-500">*</span>
          </label>
          <input
            required
            value={formData.lastName}
            onChange={(e) => onFieldUpdate('lastName', e.target.value)}
            className="w-full rounded-lg bg-[color-mix(in_oklab,var(--color-gray-50)_60%,transparent)] dark:bg-[color-mix(in_oklab,var(--color-gray-900)_50%,transparent)] border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] focus:border-[var(--color-brand-500)] dark:focus:border-[var(--color-brand-400)] px-3 py-2 text-sm outline-none transition text-[var(--color-gray-800)] dark:text-[var(--color-gray-200)] placeholder-[var(--color-gray-500)]"
            placeholder="Scully"
          />
          {validation.errors.lastName && (
            <p className="text-xs text-[var(--color-red-600)] dark:text-[var(--color-red-400)] mt-1">
              {validation.errors.lastName.message}
            </p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Display Name
          </label>
          <input
            value={formData.displayName || ''}
            onChange={(e) => onFieldUpdate('displayName', e.target.value)}
            className="w-full rounded-lg bg-[color-mix(in_oklab,var(--color-gray-50)_60%,transparent)] dark:bg-[color-mix(in_oklab,var(--color-gray-900)_50%,transparent)] border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] focus:border-[var(--color-brand-500)] dark:focus:border-[var(--color-brand-400)] px-3 py-2 text-sm outline-none transition text-[var(--color-gray-800)] dark:text-[var(--color-gray-200)] placeholder-[var(--color-gray-500)]"
            placeholder="Optional display name"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
            Job Title
          </label>
          <input
            value={formData.jobTitle || ''}
            onChange={(e) => onFieldUpdate('jobTitle', e.target.value)}
            className="w-full rounded-lg bg-[color-mix(in_oklab,var(--color-gray-50)_60%,transparent)] dark:bg-[color-mix(in_oklab,var(--color-gray-900)_50%,transparent)] border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] focus:border-[var(--color-brand-500)] dark:focus:border-[var(--color-brand-400)] px-3 py-2 text-sm outline-none transition text-[var(--color-gray-800)] dark:text-[var(--color-gray-200)] placeholder-[var(--color-gray-500)]"
            placeholder="Software Engineer"
          />
        </div>
      </div>

      <div className="mb-6">
        <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
          Company
        </label>
        <CompanyAutocomplete
          value={formData.company || ''}
          onChange={(value) => onFieldUpdate('company', value)}
        />
      </div>
    </div>
  );
};
