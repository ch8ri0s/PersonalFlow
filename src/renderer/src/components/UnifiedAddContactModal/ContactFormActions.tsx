import React from 'react';
import { Loader2, Save, User, UserPlus } from 'lucide-react';
import type { UnifiedContactFormData } from '../../types/UnifiedContactModal';

interface ContactFormActionsProps {
  mode: 'create' | 'edit';
  loading?: boolean;
  formData: UnifiedContactFormData;
  onSubmit: () => void;
  onCancel: () => void;
  onDraftSave?: () => void;
  isValid: boolean;
}

export const ContactFormActions: React.FC<ContactFormActionsProps> = ({
  mode,
  loading = false,
  formData,
  onSubmit,
  onCancel,
  onDraftSave,
  isValid,
}) => {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isValid && !loading) {
      onSubmit();
    }
  };

  const hasAnyEmail = Boolean(
    formData.emails && formData.emails.some((e) => e.value?.trim())
  );
  const hasAnyPhone = Boolean(
    formData.phones && formData.phones.some((p) => p.value?.trim())
  );

  const handleDraftSave = () => {
    if (
      onDraftSave &&
      (formData.firstName || formData.lastName || hasAnyEmail || hasAnyPhone)
    ) {
      onDraftSave();
    }
  };

  const hasMinimalData = Boolean(
    formData.firstName || formData.lastName || hasAnyEmail || hasAnyPhone
  );

  return (
    <div className="flex items-center justify-between pt-6 border-t border-gray-200">
      <div className="flex items-center gap-3">
        {/* Draft Save Button */}
        {onDraftSave && mode === 'create' && (
          <button
            type="button"
            onClick={handleDraftSave}
            disabled={!hasMinimalData || loading}
            className="flex items-center gap-2 px-4 py-2 text-gray-600 bg-gray-100 hover:bg-gray-200 border border-gray-300 rounded-md disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <Save className="w-4 h-4" />
            Save Draft
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        {/* Cancel Button */}
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="px-6 py-2 text-gray-600 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          Cancel
        </button>

        {/* Submit Button */}
        <button
          type="submit"
          onClick={handleSubmit}
          disabled={!isValid || loading}
          className="flex items-center gap-2 px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white border border-blue-600 rounded-md disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {mode === 'create' ? 'Creating...' : 'Updating...'}
            </>
          ) : (
            <>
              {mode === 'create' ? (
                <UserPlus className="w-4 h-4" />
              ) : (
                <User className="w-4 h-4" />
              )}
              {mode === 'create' ? 'Create Contact' : 'Update Contact'}
            </>
          )}
        </button>
      </div>
    </div>
  );
};
