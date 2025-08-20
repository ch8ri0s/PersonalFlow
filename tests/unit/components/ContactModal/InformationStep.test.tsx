import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { InformationStep, InformationStepProps } from '../../../../src/renderer/src/components/ContactModal/steps/InformationStep';

// Mock framer-motion
vi.mock('framer-motion', () => ({
  motion: {
    div: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  }
}));

// Mock UI components
vi.mock('../../../../src/renderer/src/ui', () => ({
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
  Input: ({ ...props }: any) => <input {...props} />,
  Label: ({ children, ...props }: any) => <label {...props}>{children}</label>,
  Textarea: ({ ...props }: any) => <textarea {...props} />,
  Card: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  CardHeader: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  CardContent: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  Separator: ({ ...props }: any) => <hr {...props} />
}));

// Mock ContactMethodsManager
vi.mock('../../../../src/renderer/src/components/ContactModal/steps/components/ContactMethodsManager', () => ({
  ContactMethodsManager: ({ contactData, onChange }: any) => (
    <div data-testid="contact-methods-manager">
      <button onClick={() => onChange({ ...contactData, emails: [...contactData.emails, { value: 'new@email.com', isPrimary: false }] })}>
        Add Email
      </button>
      <button onClick={() => onChange({ ...contactData, phones: [...contactData.phones, { value: '+1234567890', isPrimary: false }] })}>
        Add Phone
      </button>
    </div>
  )
}));

// Mock logger
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

describe('InformationStep Interface Validation', () => {
  const mockProps: InformationStepProps = {
    contactData: {
      firstName: '',
      lastName: '',
      jobTitle: '',
      notes: '',
      emails: [],
      phones: []
    },
    mode: 'create',
    onNext: vi.fn(),
    onBack: vi.fn(),
    onChange: vi.fn(),
    isSubmitting: false
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Component Interface Props Validation', () => {
    test('should validate InformationStepProps interface', () => {
      const requiredProps: Required<InformationStepProps> = {
        contactData: {
          firstName: 'John',
          lastName: 'Doe',
          jobTitle: 'Engineer',
          notes: 'Test notes',
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '+1234567890', isPrimary: true }]
        },
        mode: 'create',
        onNext: vi.fn(),
        onBack: vi.fn(),
        onSubmit: vi.fn(),
        isSubmitting: false,
        hideButtons: false,
        onChange: vi.fn()
      };

      expect(requiredProps.contactData).toBeDefined();
      expect(['create', 'update']).toContain(requiredProps.mode);
      expect(requiredProps.onNext).toBeInstanceOf(Function);
      expect(typeof requiredProps.isSubmitting).toBe('boolean');
    });

    test('should handle minimal props configuration', () => {
      const minimalProps: InformationStepProps = {
        contactData: {},
        mode: 'create'
      };

      expect(minimalProps.contactData).toBeDefined();
      expect(minimalProps.mode).toBe('create');
    });
  });

  test('should render component with basic contact data', () => {
    render(<InformationStep {...mockProps} />);

    expect(screen.getByDisplayValue('')).toBeInTheDocument();
    expect(screen.getByTestId('contact-methods-manager')).toBeInTheDocument();
  });

  describe('Contact Data Management Interface', () => {
    test('should call onChange when data changes', async () => {
      const onChangeMock = vi.fn();
      render(<InformationStep {...mockProps} onChange={onChangeMock} />);

      // Find and interact with the contact methods manager
      const addEmailButton = screen.getByText('Add Email');
      fireEvent.click(addEmailButton);

      await waitFor(() => {
        expect(onChangeMock).toHaveBeenCalled();
      });
    });

    test('should handle contact data with existing information', () => {
      const propsWithData = {
        ...mockProps,
        contactData: {
          firstName: 'John',
          lastName: 'Doe',
          jobTitle: 'Engineer',
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '+1234567890', isPrimary: true }]
        }
      };

      render(<InformationStep {...propsWithData} />);

      expect(screen.getByDisplayValue('John')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Doe')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Engineer')).toBeInTheDocument();
    });
  });

  test('should call onFieldChange when last name changes', async () => {
    render(<InformationStep {...mockProps} />);

    const lastNameInput = screen.getByLabelText(/last name/i);
    fireEvent.change(lastNameInput, { target: { value: 'Doe' } });

    await waitFor(() => {
      expect(mockProps.onFieldChange).toHaveBeenCalledWith('lastName', 'Doe');
    });
  });

  test('should call onFieldChange when job title changes', async () => {
    render(<InformationStep {...mockProps} />);

    const jobTitleInput = screen.getByLabelText(/job title/i);
    fireEvent.change(jobTitleInput, { target: { value: 'Software Engineer' } });

    await waitFor(() => {
      expect(mockProps.onFieldChange).toHaveBeenCalledWith('jobTitle', 'Software Engineer');
    });
  });

  test('should disable all inputs when disabled prop is true', () => {
    render(<InformationStep {...mockProps} disabled={true} />);

    expect(screen.getByLabelText(/first name/i)).toBeDisabled();
    expect(screen.getByLabelText(/last name/i)).toBeDisabled();
    expect(screen.getByLabelText(/job title/i)).toBeDisabled();
    expect(screen.getByLabelText(/notes/i)).toBeDisabled();
  });

  test('should render with existing form data', () => {
    const propsWithData = {
      ...mockProps,
      formData: {
        firstName: 'John',
        lastName: 'Doe',
        jobTitle: 'Engineer',
        emails: [{ id: '1', value: 'john@example.com', isPrimary: true }],
        phones: [{ id: '1', value: '+1234567890', isPrimary: true }],
        notes: 'Test notes'
      }
    };

    render(<InformationStep {...propsWithData} />);

    expect(screen.getByDisplayValue('John')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Doe')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Engineer')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Test notes')).toBeInTheDocument();
  });

  test('should render email fields', () => {
    const propsWithEmails = {
      ...mockProps,
      formData: {
        ...mockProps.formData,
        emails: [
          { id: '1', value: 'john@work.com', isPrimary: true },
          { id: '2', value: 'john@personal.com', isPrimary: false }
        ]
      }
    };

    render(<InformationStep {...propsWithEmails} />);

    expect(screen.getByDisplayValue('john@work.com')).toBeInTheDocument();
    expect(screen.getByDisplayValue('john@personal.com')).toBeInTheDocument();
  });

  test('should call onEmailAdd when add email button is clicked', async () => {
    render(<InformationStep {...mockProps} />);

    const addEmailButton = screen.getByText(/add email/i);
    fireEvent.click(addEmailButton);

    await waitFor(() => {
      expect(mockProps.onEmailAdd).toHaveBeenCalled();
    });
  });

  test('should call onEmailUpdate when email value changes', async () => {
    const propsWithEmails = {
      ...mockProps,
      formData: {
        ...mockProps.formData,
        emails: [{ id: '1', value: 'john@example.com', isPrimary: true }]
      }
    };

    render(<InformationStep {...propsWithEmails} />);

    const emailInput = screen.getByDisplayValue('john@example.com');
    fireEvent.change(emailInput, { target: { value: 'john.doe@example.com' } });

    await waitFor(() => {
      expect(mockProps.onEmailUpdate).toHaveBeenCalledWith(
        '1',
        { value: 'john.doe@example.com', isPrimary: true }
      );
    });
  });

  test('should call onEmailRemove when remove email button is clicked', async () => {
    const propsWithEmails = {
      ...mockProps,
      formData: {
        ...mockProps.formData,
        emails: [{ id: '1', value: 'john@example.com', isPrimary: true }]
      }
    };

    render(<InformationStep {...propsWithEmails} />);

    const removeButton = screen.getByRole('button', { name: /remove email/i });
    fireEvent.click(removeButton);

    await waitFor(() => {
      expect(mockProps.onEmailRemove).toHaveBeenCalledWith('1');
    });
  });

  test('should render phone fields', () => {
    const propsWithPhones = {
      ...mockProps,
      formData: {
        ...mockProps.formData,
        phones: [
          { id: '1', value: '+1234567890', isPrimary: true, type: 'work' },
          { id: '2', value: '+0987654321', isPrimary: false, type: 'mobile' }
        ]
      }
    };

    render(<InformationStep {...propsWithPhones} />);

    expect(screen.getByDisplayValue('+1234567890')).toBeInTheDocument();
    expect(screen.getByDisplayValue('+0987654321')).toBeInTheDocument();
  });

  test('should call onPhoneAdd when add phone button is clicked', async () => {
    render(<InformationStep {...mockProps} />);

    const addPhoneButton = screen.getByText(/add phone/i);
    fireEvent.click(addPhoneButton);

    await waitFor(() => {
      expect(mockProps.onPhoneAdd).toHaveBeenCalled();
    });
  });

  test('should handle form validation on blur', async () => {
    const { validateContactForm } = require('../../../../src/renderer/src/utils/contactValidation');

    render(<InformationStep {...mockProps} />);

    const firstNameInput = screen.getByLabelText(/first name/i);
    fireEvent.change(firstNameInput, { target: { value: 'John' } });
    fireEvent.blur(firstNameInput);

    await waitFor(() => {
      expect(validateContactForm).toHaveBeenCalled();
    });
  });

  test('should show field as valid when validation passes', () => {
    const validProps = {
      ...mockProps,
      formData: {
        ...mockProps.formData,
        firstName: 'John',
        lastName: 'Doe'
      },
      validation: {
        isValid: true,
        errors: {
          firstName: '',
          lastName: '',
          emails: ''
        },
        warnings: []
      }
    };

    render(<InformationStep {...validProps} />);

    expect(screen.queryByText('First name is required')).not.toBeInTheDocument();
    expect(screen.queryByText('Last name is required')).not.toBeInTheDocument();
  });

  test('should trim whitespace from input values', async () => {
    render(<InformationStep {...mockProps} />);

    const firstNameInput = screen.getByLabelText(/first name/i);
    fireEvent.change(firstNameInput, { target: { value: '  John  ' } });

    await waitFor(() => {
      expect(mockProps.onFieldChange).toHaveBeenCalledWith('firstName', 'John');
    });
  });

  test('should handle special characters in names', async () => {
    render(<InformationStep {...mockProps} />);

    const firstNameInput = screen.getByLabelText(/first name/i);
    fireEvent.change(firstNameInput, { target: { value: "Jean-Pierre O'Connor" } });

    await waitFor(() => {
      expect(mockProps.onFieldChange).toHaveBeenCalledWith('firstName', "Jean-Pierre O'Connor");
    });
  });
});