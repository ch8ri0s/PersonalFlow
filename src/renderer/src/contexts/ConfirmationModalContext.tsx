// SPDX-License-Identifier: EUPL-1.2
import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  ReactNode,
} from 'react';
import { ConfirmationModal } from '../ui';
import { logger } from '../utils/logger';

interface ConfirmationOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'info';
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
}

interface ConfirmationModalContextType {
  confirm: (options: ConfirmationOptions) => void;
}

const ConfirmationModalContext = createContext<
  ConfirmationModalContextType | undefined
>(undefined);

export const useConfirmationModal = () => {
  const context = useContext(ConfirmationModalContext);
  if (!context) {
    throw new Error(
      'useConfirmationModal must be used within a ConfirmationModalProvider'
    );
  }
  return context;
};

interface ConfirmationModalProviderProps {
  children: ReactNode;
}

export const ConfirmationModalProvider: React.FC<
  ConfirmationModalProviderProps
> = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [options, setOptions] = useState<ConfirmationOptions>({
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const confirm = useCallback((confirmOptions: ConfirmationOptions) => {
    setOptions(confirmOptions);
    setIsOpen(true);
  }, []);

  const handleClose = useCallback(() => {
    if (!isLoading) {
      setIsOpen(false);
      options.onCancel?.();
    }
  }, [isLoading, options]);

  const handleConfirm = useCallback(async () => {
    try {
      setIsLoading(true);
      await options.onConfirm();
      setIsOpen(false);
    } catch (error) {
      logger.error('Confirmation action failed:', { error });
      // Keep modal open on error so user can see what happened
    } finally {
      setIsLoading(false);
    }
  }, [options]);

  return (
    <ConfirmationModalContext.Provider value={{ confirm }}>
      {children}
      <ConfirmationModal
        isOpen={isOpen}
        onClose={handleClose}
        onConfirm={handleConfirm}
        title={options.title}
        message={options.message}
        confirmText={options.confirmText}
        cancelText={options.cancelText}
        variant={options.variant}
        isLoading={isLoading}
      />
    </ConfirmationModalContext.Provider>
  );
};
