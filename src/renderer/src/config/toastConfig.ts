// SPDX-License-Identifier: EUPL-1.2
/**
 * Toast notification configuration
 * Centralized configuration for react-hot-toast
 */

export interface ToastConfig {
  position: 'top-right';
  toastOptions: {
    duration: number;
    className: string;
    style: Record<string, any>;
    success: {
      duration: number;
      iconTheme: {
        primary: string;
        secondary: string;
      };
    };
    error: {
      duration: number;
      iconTheme: {
        primary: string;
        secondary: string;
      };
    };
    loading: {
      iconTheme: {
        primary: string;
        secondary: string;
      };
    };
  };
  containerStyle: {
    top: number;
    /**
     * Story 87.5: a CSS length — the usual 20px plus the LinkedIn column
     * inset, so toasts never sit over the column's native profile view.
     */
    right: string;
    pointerEvents: 'none';
  };
  containerClassName: string;
  reverseOrder: boolean;
  gutter: number;
}

/**
 * The toaster's right offset: 20px from the LinkedIn column's left edge while
 * it is open (`--linkedin-column-inset`, Story 87.5), from the window's right
 * edge otherwise (the inset is `0px` or unset).
 */
export const TOAST_CONTAINER_RIGHT =
  'calc(var(--linkedin-column-inset, 0px) + 20px)';

/**
 * Get toast configuration based on theme
 */
export function getToastConfig(isDarkMode: boolean): ToastConfig {
  return {
    position: 'top-right',
    toastOptions: {
      // Base duration for all toasts
      duration: 4000,
      // Custom styles with theme support
      className: '',
      style: {
        marginTop: '80px', // Offset to clear navbar
        borderRadius: '8px',
        background: isDarkMode ? '#1f2937' : '#ffffff',
        color: isDarkMode ? '#f3f4f6' : '#111827',
        border: isDarkMode ? '1px solid #374151' : '1px solid #e5e7eb',
      },
      // Success toast styling
      success: {
        duration: 4000,
        iconTheme: {
          primary: '#10b981',
          secondary: '#ffffff',
        },
      },
      // Error toast styling
      error: {
        duration: 6000, // Longer duration for errors
        iconTheme: {
          primary: '#ef4444',
          secondary: '#ffffff',
        },
      },
      // Loading toast styling
      loading: {
        iconTheme: {
          primary: '#64748b',
          secondary: '#ffffff',
        },
      },
    },
    // Container configuration
    containerStyle: {
      top: 20,
      right: TOAST_CONTAINER_RIGHT,
      pointerEvents: 'none' as const,
    },
    containerClassName: 'toast-container [&>div]:pointer-events-auto',
    reverseOrder: false,
    gutter: 8,
  };
}
