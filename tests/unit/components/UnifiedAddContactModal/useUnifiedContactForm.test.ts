import { vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useUnifiedContactForm } from '../../../../src/renderer/src/components/UnifiedAddContactModal/useUnifiedContactForm';

// Mock the validation function
vi.mock('../../../../src/renderer/src/utils/contactValidation', () => ({
  validateContactForm: vi.fn((formData) => ({
    isValid: !!(formData.firstName && formData.lastName),
    errors: {
      firstName: formData.firstName ? '' : 'First name is required',
      lastName: formData.lastName ? '' : 'Last name is required',
      emails:
        formData.emails?.length === 0 ? 'At least one email is required' : '',
    },
    warnings: [],
  })),
}));

describe('useUnifiedContactForm', () => {
  it('should initialize with default values', () => {
    const { result } = renderHook(() => useUnifiedContactForm());

    expect(result.current.formData).toEqual({
      firstName: '',
      lastName: '',
      displayName: '',
      emails: [],
      phones: [],
      addresses: [],
      meetingIds: [],
      company: '',
      jobTitle: '',
      linkedinUrl: '',
      notes: '',
    });

    expect(result.current.validation.isValid).toBe(false);
    expect(result.current.validation.errors.firstName).toBe(
      'First name is required'
    );
    expect(result.current.validation.errors.lastName).toBe(
      'Last name is required'
    );
  });

  it('should initialize with provided initial values', () => {
    const initialData = {
      firstName: 'John',
      lastName: 'Doe',
      company: 'Acme Corp',
      emails: [{ email: 'john@example.com', type: 'work', isPrimary: true }],
    };

    const { result } = renderHook(() =>
      useUnifiedContactForm({ initial: initialData })
    );

    expect(result.current.formData.firstName).toBe('John');
    expect(result.current.formData.lastName).toBe('Doe');
    expect(result.current.formData.company).toBe('Acme Corp');
    expect(result.current.formData.emails).toEqual([
      { email: 'john@example.com', type: 'work', isPrimary: true },
    ]);
    expect(result.current.validation.isValid).toBe(true);
  });

  it('should update form data correctly', () => {
    const { result } = renderHook(() => useUnifiedContactForm());

    act(() => {
      result.current.setFormData({
        firstName: 'Jane',
        lastName: 'Smith',
      });
    });

    expect(result.current.formData.firstName).toBe('Jane');
    expect(result.current.formData.lastName).toBe('Smith');
    expect(result.current.validation.isValid).toBe(true);
  });

  it('should update form data partially without overriding other fields', () => {
    const { result } = renderHook(() =>
      useUnifiedContactForm({
        initial: {
          firstName: 'John',
          lastName: 'Doe',
          company: 'Acme Corp',
        },
      })
    );

    act(() => {
      result.current.setFormData({
        jobTitle: 'Software Engineer',
      });
    });

    expect(result.current.formData.firstName).toBe('John');
    expect(result.current.formData.lastName).toBe('Doe');
    expect(result.current.formData.company).toBe('Acme Corp');
    expect(result.current.formData.jobTitle).toBe('Software Engineer');
  });

  it('should reset form to default values', () => {
    const { result } = renderHook(() => useUnifiedContactForm());

    // First update the form
    act(() => {
      result.current.setFormData({
        firstName: 'John',
        lastName: 'Doe',
        company: 'Acme Corp',
      });
    });

    expect(result.current.formData.firstName).toBe('John');
    expect(result.current.formData.company).toBe('Acme Corp');

    // Then reset
    act(() => {
      result.current.reset();
    });

    expect(result.current.formData).toEqual({
      firstName: '',
      lastName: '',
      displayName: '',
      emails: [],
      phones: [],
      addresses: [],
      meetingIds: [],
      company: '',
      jobTitle: '',
      linkedinUrl: '',
      notes: '',
    });
  });

  it('should reset form with new initial values', () => {
    const { result } = renderHook(() => useUnifiedContactForm());

    // First update the form
    act(() => {
      result.current.setFormData({
        firstName: 'John',
        lastName: 'Doe',
        company: 'Acme Corp',
      });
    });

    // Reset with new values
    act(() => {
      result.current.reset({
        firstName: 'Jane',
        lastName: 'Smith',
        company: 'Tech Inc',
      });
    });

    expect(result.current.formData.firstName).toBe('Jane');
    expect(result.current.formData.lastName).toBe('Smith');
    expect(result.current.formData.company).toBe('Tech Inc');
    expect(result.current.formData.jobTitle).toBe(''); // Should be reset to default
  });

  it('should handle email updates correctly', () => {
    const { result } = renderHook(() => useUnifiedContactForm());

    const emails = [
      { email: 'john@work.com', type: 'work', isPrimary: true },
      { email: 'john@personal.com', type: 'personal', isPrimary: false },
    ];

    act(() => {
      result.current.setFormData({ emails });
    });

    expect(result.current.formData.emails).toEqual(emails);
  });

  it('should handle phone updates correctly', () => {
    const { result } = renderHook(() => useUnifiedContactForm());

    const phones = [
      { phone: '+1-555-0123', type: 'work', isPrimary: true },
      { phone: '+1-555-0456', type: 'mobile', isPrimary: false },
    ];

    act(() => {
      result.current.setFormData({ phones });
    });

    expect(result.current.formData.phones).toEqual(phones);
  });

  it('should handle address updates correctly', () => {
    const { result } = renderHook(() => useUnifiedContactForm());

    const addresses = [
      {
        street: '123 Main St',
        city: 'Anytown',
        state: 'ST',
        zipCode: '12345',
        country: 'US',
        type: 'work',
        isPrimary: true,
      },
    ];

    act(() => {
      result.current.setFormData({ addresses });
    });

    expect(result.current.formData.addresses).toEqual(addresses);
  });

  it('should handle meeting IDs updates correctly', () => {
    const { result } = renderHook(() => useUnifiedContactForm());

    const meetingIds = ['meeting-123', 'meeting-456'];

    act(() => {
      result.current.setFormData({ meetingIds });
    });

    expect(result.current.formData.meetingIds).toEqual(meetingIds);
  });

  it('should update validation when form data changes', () => {
    const { result } = renderHook(() => useUnifiedContactForm());

    // Initially invalid
    expect(result.current.validation.isValid).toBe(false);

    // Update to make valid
    act(() => {
      result.current.setFormData({
        firstName: 'John',
        lastName: 'Doe',
      });
    });

    expect(result.current.validation.isValid).toBe(true);
    expect(result.current.validation.errors.firstName).toBe('');
    expect(result.current.validation.errors.lastName).toBe('');

    // Update to make invalid again
    act(() => {
      result.current.setFormData({
        firstName: '',
      });
    });

    expect(result.current.validation.isValid).toBe(false);
    expect(result.current.validation.errors.firstName).toBe(
      'First name is required'
    );
  });

  it('should handle complex form updates', () => {
    const { result } = renderHook(() => useUnifiedContactForm());

    const complexUpdate = {
      firstName: 'John',
      lastName: 'Doe',
      displayName: 'Johnny D',
      company: 'Acme Corp',
      jobTitle: 'Senior Engineer',
      linkedinUrl: 'https://linkedin.com/in/johndoe',
      notes: 'Met at conference',
      emails: [{ email: 'john.doe@acme.com', type: 'work', isPrimary: true }],
      phones: [{ phone: '+1-555-0123', type: 'work', isPrimary: true }],
      addresses: [
        {
          street: '123 Corporate Blvd',
          city: 'Business City',
          state: 'BC',
          zipCode: '12345',
          country: 'US',
          type: 'work',
          isPrimary: true,
        },
      ],
    };

    act(() => {
      result.current.setFormData(complexUpdate);
    });

    expect(result.current.formData).toEqual({
      ...complexUpdate,
      meetingIds: [], // Should preserve default for unspecified fields
    });
    expect(result.current.validation.isValid).toBe(true);
  });

  it('should maintain referential stability of functions', () => {
    const { result, rerender } = renderHook(() => useUnifiedContactForm());

    const initialSetFormData = result.current.setFormData;
    const initialReset = result.current.reset;

    // Trigger rerender by updating form data
    act(() => {
      result.current.setFormData({ firstName: 'John' });
    });

    rerender();

    // Functions should maintain referential stability
    expect(result.current.setFormData).toBe(initialSetFormData);
    expect(result.current.reset).toBe(initialReset);
  });
});
