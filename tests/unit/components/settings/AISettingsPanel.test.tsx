import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AISettingsPanel from '../../../../src/renderer/src/components/settings/panels/AISettingsPanel';

// Mock lucide-react icons
jest.mock('lucide-react', () => ({
  Bot: () => <div data-testid="bot-icon" />,
  Edit: () => <div data-testid="edit-icon" />,
  Eye: () => <div data-testid="eye-icon" />,
  EyeOff: () => <div data-testid="eye-off-icon" />,
}));

// Mock UI components
jest.mock('../../../../src/renderer/src/components/ui/card', () => ({
  Card: ({ children, className }: any) => <div className={className}>{children}</div>,
  CardContent: ({ children, className }: any) => <div className={className}>{children}</div>,
  CardDescription: ({ children, className }: any) => <div className={className}>{children}</div>,
  CardHeader: ({ children, className }: any) => <div className={className}>{children}</div>,
  CardTitle: ({ children, className }: any) => <div className={className}>{children}</div>,
}));

jest.mock('../../../../src/renderer/src/components/ui/button', () => ({
  Button: ({ children, onClick, disabled, variant, size, className }: any) => (
    <button 
      onClick={onClick} 
      disabled={disabled} 
      className={className}
      data-variant={variant}
      data-size={size}
    >
      {children}
    </button>
  ),
}));

jest.mock('../../../../src/renderer/src/components/ui/select', () => ({
  Select: ({ children, value, onValueChange }: any) => (
    <div data-testid="select-container">
      <button onClick={() => onValueChange && onValueChange('test-value')}>
        {children}
      </button>
    </div>
  ),
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
  SelectTrigger: ({ children, className }: any) => <div className={className}>{children}</div>,
  SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
}));

jest.mock('../../../../src/renderer/src/components/ui/input', () => ({
  Input: ({ type, value, onChange, placeholder, className }: any) => (
    <input 
      type={type}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      className={className}
    />
  ),
}));

jest.mock('../../../../src/renderer/src/components/ui/label', () => ({
  Label: ({ children, htmlFor, className }: any) => (
    <label htmlFor={htmlFor} className={className}>{children}</label>
  ),
}));

describe('AISettingsPanel', () => {
  const defaultSettings = {
    aiModel: 'embedded' as const,
    openaiApiKey: '',
    customPrompts: {},
  };

  const mockOnSettingsChange = jest.fn();
  const mockOnShowMessage = jest.fn();
  const mockOnManagePrompts = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Component Rendering', () => {
    it('should render AI settings panel with title', () => {
      render(
        <AISettingsPanel
          settings={defaultSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByText('AI Model Configuration')).toBeInTheDocument();
      expect(screen.getByText('Configure the AI model used for contact analysis and insights')).toBeInTheDocument();
    });

    it('should display AI model selection', () => {
      render(
        <AISettingsPanel
          settings={defaultSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByText('AI Model')).toBeInTheDocument();
      expect(screen.getByTestId('select-container')).toBeInTheDocument();
    });

    it('should show bot icon in header', () => {
      render(
        <AISettingsPanel
          settings={defaultSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByTestId('bot-icon')).toBeInTheDocument();
    });
  });

  describe('Embedded Model Configuration', () => {
    it('should show embedded model as default', () => {
      render(
        <AISettingsPanel
          settings={defaultSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByText('Select AI Model')).toBeInTheDocument();
    });

    it('should not show API key field when embedded model is selected', () => {
      render(
        <AISettingsPanel
          settings={defaultSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.queryByPlaceholderText('Enter your OpenAI API key')).not.toBeInTheDocument();
    });

    it('should show embedded model description', () => {
      render(
        <AISettingsPanel
          settings={defaultSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByText(/Uses local AI model/)).toBeInTheDocument();
    });
  });

  describe('OpenAI Model Configuration', () => {
    const openaiSettings = {
      ...defaultSettings,
      aiModel: 'openai' as const,
      openaiApiKey: 'sk-test-key',
    };

    it('should show API key field when OpenAI is selected', () => {
      render(
        <AISettingsPanel
          settings={openaiSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByPlaceholderText('Enter your OpenAI API key')).toBeInTheDocument();
    });

    it('should display current API key value', () => {
      render(
        <AISettingsPanel
          settings={openaiSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const apiKeyInput = screen.getByPlaceholderText('Enter your OpenAI API key') as HTMLInputElement;
      expect(apiKeyInput.value).toBe('sk-test-key');
    });

    it('should show/hide API key with toggle button', () => {
      render(
        <AISettingsPanel
          settings={openaiSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const toggleButton = screen.getByTestId('eye-icon').closest('button');
      expect(toggleButton).toBeInTheDocument();

      if (toggleButton) {
        fireEvent.click(toggleButton);
      }

      expect(screen.getByTestId('eye-off-icon')).toBeInTheDocument();
    });

    it('should show Test Connection button when API key exists', () => {
      render(
        <AISettingsPanel
          settings={openaiSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByText('Test Connection')).toBeInTheDocument();
    });

    it('should disable Test Connection button when API key is empty', () => {
      const emptyKeySettings = { ...openaiSettings, openaiApiKey: '' };

      render(
        <AISettingsPanel
          settings={emptyKeySettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const testButton = screen.getByText('Test Connection');
      expect(testButton).toBeDisabled();
    });

    it('should call onSettingsChange when API key is modified', () => {
      render(
        <AISettingsPanel
          settings={openaiSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const apiKeyInput = screen.getByPlaceholderText('Enter your OpenAI API key');
      fireEvent.change(apiKeyInput, { target: { value: 'sk-new-key' } });

      expect(mockOnSettingsChange).toHaveBeenCalledWith({
        openaiApiKey: 'sk-new-key'
      });
    });
  });

  describe('Model Selection', () => {
    it('should call onSettingsChange when AI model is changed', () => {
      render(
        <AISettingsPanel
          settings={defaultSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const selectContainer = screen.getByTestId('select-container');
      const selectButton = selectContainer.querySelector('button');
      
      if (selectButton) {
        fireEvent.click(selectButton);
      }

      expect(mockOnSettingsChange).toHaveBeenCalledWith({
        aiModel: 'test-value'
      });
    });

    it('should show different descriptions for different models', () => {
      const { rerender } = render(
        <AISettingsPanel
          settings={defaultSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByText(/Uses local AI model/)).toBeInTheDocument();

      rerender(
        <AISettingsPanel
          settings={{ ...defaultSettings, aiModel: 'openai' }}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByText(/Uses OpenAI's GPT models/)).toBeInTheDocument();
    });
  });

  describe('API Key Management', () => {
    const openaiSettings = {
      ...defaultSettings,
      aiModel: 'openai' as const,
      openaiApiKey: 'sk-test-key',
    };

    it('should mask API key by default', () => {
      render(
        <AISettingsPanel
          settings={openaiSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const apiKeyInput = screen.getByPlaceholderText('Enter your OpenAI API key') as HTMLInputElement;
      expect(apiKeyInput.type).toBe('password');
    });

    it('should toggle input type when show/hide button is clicked', () => {
      render(
        <AISettingsPanel
          settings={openaiSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const apiKeyInput = screen.getByPlaceholderText('Enter your OpenAI API key') as HTMLInputElement;
      const toggleButton = screen.getByTestId('eye-icon').closest('button');
      
      expect(apiKeyInput.type).toBe('password');

      if (toggleButton) {
        fireEvent.click(toggleButton);
      }

      expect(apiKeyInput.type).toBe('text');
    });

    it('should validate API key format', () => {
      render(
        <AISettingsPanel
          settings={openaiSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const apiKeyInput = screen.getByPlaceholderText('Enter your OpenAI API key');
      
      // Test invalid API key format
      fireEvent.change(apiKeyInput, { target: { value: 'invalid-key' } });
      fireEvent.blur(apiKeyInput);

      // API key validation feedback should be shown
      expect(screen.getByText(/API key should start with 'sk-'/)).toBeInTheDocument();
    });
  });

  describe('Connection Testing', () => {
    const openaiSettings = {
      ...defaultSettings,
      aiModel: 'openai' as const,
      openaiApiKey: 'sk-test-key',
    };

    it('should test API connection when Test Connection is clicked', async () => {
      // Mock successful API test
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ status: 'success' }),
      });

      render(
        <AISettingsPanel
          settings={openaiSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const testButton = screen.getByText('Test Connection');
      fireEvent.click(testButton);

      await waitFor(() => {
        expect(mockOnShowMessage).toHaveBeenCalledWith(
          'success',
          'OpenAI API connection successful'
        );
      });
    });

    it('should handle API connection failures', async () => {
      // Mock failed API test
      global.fetch = jest.fn().mockRejectedValue(new Error('Connection failed'));

      render(
        <AISettingsPanel
          settings={openaiSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const testButton = screen.getByText('Test Connection');
      fireEvent.click(testButton);

      await waitFor(() => {
        expect(mockOnShowMessage).toHaveBeenCalledWith(
          'error',
          'Failed to connect to OpenAI API'
        );
      });
    });

    it('should show loading state during connection test', async () => {
      // Mock delayed API response
      global.fetch = jest.fn().mockImplementation(
        () => new Promise(resolve => setTimeout(() => resolve({
          ok: true,
          json: () => Promise.resolve({ status: 'success' }),
        }), 100))
      );

      render(
        <AISettingsPanel
          settings={openaiSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const testButton = screen.getByText('Test Connection');
      fireEvent.click(testButton);

      expect(screen.getByText('Testing...')).toBeInTheDocument();
    });
  });

  describe('Prompt Management', () => {
    it('should show Manage AI Prompts button', () => {
      render(
        <AISettingsPanel
          settings={defaultSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByText('Manage AI Prompts')).toBeInTheDocument();
    });

    it('should call onManagePrompts when button is clicked', () => {
      render(
        <AISettingsPanel
          settings={defaultSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const manageButton = screen.getByText('Manage AI Prompts');
      fireEvent.click(manageButton);

      expect(mockOnManagePrompts).toHaveBeenCalled();
    });

    it('should show edit icon in Manage Prompts button', () => {
      render(
        <AISettingsPanel
          settings={defaultSettings}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByTestId('edit-icon')).toBeInTheDocument();
    });

    it('should display custom prompts info when available', () => {
      const settingsWithPrompts = {
        ...defaultSettings,
        customPrompts: {
          'category:prompt1': 'Custom prompt template',
          'category:prompt2': 'Another template',
        },
      };

      render(
        <AISettingsPanel
          settings={settingsWithPrompts}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByText('2 custom prompts configured')).toBeInTheDocument();
    });
  });

  describe('Accessibility', () => {
    it('should have proper labels for form elements', () => {
      render(
        <AISettingsPanel
          settings={{ ...defaultSettings, aiModel: 'openai' }}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByText('AI Model')).toBeInTheDocument();
      expect(screen.getByText('OpenAI API Key')).toBeInTheDocument();
    });

    it('should support keyboard navigation', () => {
      render(
        <AISettingsPanel
          settings={{ ...defaultSettings, aiModel: 'openai', openaiApiKey: 'sk-test' }}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const testButton = screen.getByText('Test Connection');
      testButton.focus();
      expect(document.activeElement).toBe(testButton);
    });

    it('should provide descriptive button text', () => {
      render(
        <AISettingsPanel
          settings={{ ...defaultSettings, aiModel: 'openai' }}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByText('Test Connection')).toBeInTheDocument();
      expect(screen.getByText('Manage AI Prompts')).toBeInTheDocument();
    });
  });

  describe('Error Handling', () => {
    it('should handle missing settings gracefully', () => {
      render(
        <AISettingsPanel
          settings={{} as any}
          onSettingsChange={mockOnSettingsChange}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      expect(screen.getByText('AI Model Configuration')).toBeInTheDocument();
    });

    it('should handle callback errors gracefully', () => {
      const faultyCallback = jest.fn().mockImplementation(() => {
        throw new Error('Callback error');
      });

      render(
        <AISettingsPanel
          settings={defaultSettings}
          onSettingsChange={faultyCallback}
          onShowMessage={mockOnShowMessage}
          onManagePrompts={mockOnManagePrompts}
        />
      );

      const selectContainer = screen.getByTestId('select-container');
      const selectButton = selectContainer.querySelector('button');
      
      expect(() => {
        if (selectButton) {
          fireEvent.click(selectButton);
        }
      }).not.toThrow();
    });
  });
});