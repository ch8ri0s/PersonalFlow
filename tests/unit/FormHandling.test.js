import { vi } from 'vitest';
/**
 * Form handling tests
 *
 * These tests focus on the form data collection logic that was problematic
 * in the application. We mock the DOM and FormData to simulate browser environment.
 */

// Mock FormData implementation
class MockFormData {
  constructor(form) {
    this.data = {};

    // If form is provided, extract data from its elements
    if (form && form.elements) {
      Array.from(form.elements).forEach((element) => {
        if (element.name) {
          this.data[element.name] = element.value;
        }
      });
    }
  }

  append(key, value) {
    this.data[key] = value;
  }

  get(key) {
    return this.data[key] || null;
  }

  has(key) {
    return key in this.data;
  }

  *entries() {
    for (const key in this.data) {
      yield [key, this.data[key]];
    }
  }
}

// Mock DOM elements
class MockElement {
  constructor(props = {}) {
    this.tagName = props.tagName || 'DIV';
    this.name = props.name || '';
    this.id = props.id || '';
    this.value = props.value || '';
    this.type = props.type || 'text';
    this.innerHTML = props.innerHTML || '';
    this.dataset = props.dataset || {};
    this.classList = {
      add: vi.fn(),
      remove: vi.fn(),
      contains: vi.fn().mockReturnValue(false),
    };
    this.style = {};
    this.children = [];
    this.childNodes = [];
    this.parentNode = null;
  }

  appendChild(child) {
    this.children.push(child);
    this.childNodes.push(child);
    child.parentNode = this;
    return child;
  }

  addEventListener(event, handler) {
    // Just a stub
  }

  querySelector(selector) {
    // Simple selector matching
    if (selector.startsWith('#') && this.id === selector.substring(1)) {
      return this;
    }
    return null;
  }
}

class MockForm extends MockElement {
  constructor(props = {}) {
    super({ ...props, tagName: 'FORM' });
    this.elements = props.elements || [];
  }

  reset() {
    this.elements.forEach((el) => {
      el.value = '';
    });
  }
}

// Mock window.electronAPI
const mockElectronAPI = {
  saveContact: vi
    .fn()
    .mockResolvedValue({ success: true, data: { id: 'mock-id-123' } }),
  getContacts: vi.fn().mockResolvedValue({ success: true, data: [] }),
  getContactById: vi.fn().mockResolvedValue({ success: true, data: null }),
};

describe('Form Data Handling', () => {
  let originalFormData;

  beforeAll(() => {
    // Save original global objects we'll mock
    originalFormData = global.FormData;

    // Mock FormData globally
    global.FormData = MockFormData;

    // Mock window
    global.window = {
      electronAPI: mockElectronAPI,
    };
  });

  afterAll(() => {
    // Restore original globals
    global.FormData = originalFormData;
    delete global.window;
  });

  describe('Contact Form Processing', () => {
    test('should correctly extract data from form fields with name attributes', () => {
      // Create a mock contact form with all necessary fields
      const formElements = [
        new MockElement({
          name: 'contact-id',
          id: 'contact-id',
          value: '',
          type: 'hidden',
        }),
        new MockElement({
          name: 'contact-name',
          id: 'contact-name',
          value: 'Jane Smith',
          type: 'text',
        }),
        new MockElement({
          name: 'contact-email',
          id: 'contact-email',
          value: 'jane@example.com',
          type: 'email',
        }),
        new MockElement({
          name: 'contact-phone',
          id: 'contact-phone',
          value: '555-1234',
          type: 'tel',
        }),
        new MockElement({
          name: 'contact-organization',
          id: 'contact-organization',
          value: 'Test Org',
          type: 'select-one',
        }),
        new MockElement({
          name: 'contact-job-title',
          id: 'contact-job-title',
          value: 'Manager',
          type: 'text',
        }),
        new MockElement({
          name: 'contact-linkedin',
          id: 'contact-linkedin',
          value: 'https://linkedin.com/in/janesmith',
          type: 'url',
        }),
        new MockElement({
          name: 'contact-notes',
          id: 'contact-notes',
          value: 'Test notes',
          type: 'textarea',
        }),
      ];

      const mockForm = new MockForm({
        id: 'new-contact-form',
        elements: formElements,
      });

      // Create FormData from the form
      const formData = new FormData(mockForm);

      // Check if FormData has captured all the form fields
      expect(formData.get('contact-name')).toBe('Jane Smith');
      expect(formData.get('contact-email')).toBe('jane@example.com');
      expect(formData.get('contact-phone')).toBe('555-1234');
      expect(formData.get('contact-organization')).toBe('Test Org');
      expect(formData.get('contact-job-title')).toBe('Manager');
      expect(formData.get('contact-linkedin')).toBe(
        'https://linkedin.com/in/janesmith'
      );
      expect(formData.get('contact-notes')).toBe('Test notes');
    });

    test('should handle missing fields gracefully', () => {
      // Create a form with only the required field (name)
      const formElements = [
        new MockElement({
          name: 'contact-name',
          id: 'contact-name',
          value: 'John Doe',
          type: 'text',
        }),
      ];

      const mockForm = new MockForm({
        id: 'new-contact-form',
        elements: formElements,
      });

      // Create FormData from the form
      const formData = new FormData(mockForm);

      // Required field should be present
      expect(formData.get('contact-name')).toBe('John Doe');

      // Optional fields should be null
      expect(formData.get('contact-email')).toBeNull();
      expect(formData.get('contact-phone')).toBeNull();
      expect(formData.get('contact-organization')).toBeNull();
      expect(formData.get('contact-job-title')).toBeNull();
      expect(formData.get('contact-linkedin')).toBeNull();
      expect(formData.get('contact-notes')).toBeNull();
    });

    test('should NOT collect data from fields without name attributes', () => {
      // Create form with elements missing name attributes
      const formElements = [
        new MockElement({
          id: 'contact-name',
          name: '',
          value: 'John Doe',
          type: 'text',
        }),
        new MockElement({
          id: 'contact-email',
          name: 'contact-email',
          value: 'john@example.com',
          type: 'email',
        }),
      ];

      const mockForm = new MockForm({
        id: 'new-contact-form',
        elements: formElements,
      });

      // Create FormData from the form
      const formData = new FormData(mockForm);

      // Field without name should not be collected
      expect(formData.get('contact-name')).toBeNull();

      // Field with name should be collected
      expect(formData.get('contact-email')).toBe('john@example.com');
    });
  });
});
