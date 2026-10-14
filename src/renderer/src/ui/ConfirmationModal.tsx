// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { cn } from '../utils/cn';
import { Button } from './shadcn/button';
import { useModalPresence } from '../hooks/ui/useModalPresence';

interface ConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'info';
  isLoading?: boolean;
  loadingText?: string;
}

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'danger',
  isLoading = false,
  loadingText,
}) => {
  useModalPresence(isOpen);

  // Handle Escape key
  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isOpen && !isLoading) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
      return () => document.removeEventListener('keydown', handleEscape);
    }
  }, [isOpen, isLoading, onClose]);

  if (!isOpen) return null;

  const getVariantStyles = () => {
    switch (variant) {
      case 'warning':
        return {
          iconColor: 'text-orange-600 dark:text-orange-400',
          confirmButtonClass: 'bg-orange-600 hover:bg-orange-700 text-white',
        };
      case 'info':
        return {
          iconColor: 'text-action-primary',
          confirmButtonClass:
            'bg-action-primary hover:bg-action-primary/90 text-action-primary-foreground',
        };
      case 'danger':
      default:
        return {
          iconColor: 'text-destructive',
          confirmButtonClass:
            'bg-destructive hover:bg-destructive/90 text-destructive-foreground',
        };
    }
  };

  const { iconColor, confirmButtonClass } = getVariantStyles();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        className="relative w-full max-w-md mx-4 bg-background rounded-lg shadow-xl border border-border"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-6 pb-4">
          <div className="flex items-center gap-3">
            <AlertTriangle
              className={cn('h-6 w-6', iconColor)}
              data-testid="confirmation-icon"
            />
            <h2
              id="modal-title"
              className="text-lg font-semibold text-foreground"
            >
              {title}
            </h2>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={isLoading}
            className="h-8 w-8 p-0"
            aria-label="Close"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        {/* Content */}
        <div className="px-6 pb-6">
          <p className="text-sm text-muted-foreground mb-6">{message}</p>

          {/* Actions */}
          <div className="flex gap-3 justify-end">
            <Button variant="outline" onClick={onClose} disabled={isLoading}>
              {cancelText}
            </Button>
            <Button
              onClick={onConfirm}
              disabled={isLoading}
              className={confirmButtonClass}
            >
              {isLoading ? (
                <>
                  <div
                    className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"
                    data-testid="loading-spinner"
                  />
                  {loadingText || 'Processing...'}
                </>
              ) : (
                confirmText
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ConfirmationModal;
