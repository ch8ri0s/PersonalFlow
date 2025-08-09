/**
 * Standardized Test Mocks
 * Common mocks and test data for PersonalFlow
 */

import React from 'react';
import type { Contact, Note } from '../types/contacts';
import type { User, Organization } from '../types/auth';

// ===== API MOCKS =====

export const mockApi = {
  invoke: jest.fn(),
};

export const setupApiMocks = () => {
  Object.defineProperty(window, 'api', {
    value: mockApi,
    writable: true,
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });
};

// ===== COMMON MOCK DATA =====

export const mockUser: User = {
  id: 'user-123',
  email: 'test@example.com',
  first_name: 'Test',
  last_name: 'User',
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z',
  email_verified: true,
  profile_complete: true,
};

export const mockOrganization: Organization = {
  id: 'org-123',
  name: 'Test Organization',
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z',
};

export const mockContact: Contact = {
  id: 'contact-123',
  user_id: 'user-123',
  first_name: 'John',
  last_name: 'Doe',
  email: 'john@example.com',
  phone: '+1234567890',
  company: 'Test Company',
  title: 'Software Engineer',
  location: 'New York, NY',
  bio: 'A software engineer with 5 years of experience',
  linkedin_url: 'https://linkedin.com/in/johndoe',
  last_contacted: '2024-01-01T00:00:00Z',
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z',
  tags: ['developer', 'react'],
  methods: [
    {
      id: 'method-1',
      type: 'email',
      value: 'john@example.com',
      is_primary: true,
      subtype: 'work',
    },
    {
      id: 'method-2',
      type: 'phone',
      value: '+1234567890',
      is_primary: true,
      subtype: 'mobile',
    },
  ],
} as any;

export const mockMinimalContact: Contact = {
  id: 'minimal-contact',
  user_id: 'user-123',
  first_name: 'Jane',
  last_name: 'Smith',
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z',
} as any;

export const mockContactWithAllFields: Contact = {
  ...mockContact,
  middle_name: 'Michael',
  suffix: 'Jr.',
  nickname: 'Johnny',
  birthday: '1990-01-01',
  anniversary: '2020-06-15',
  spouse: 'Jane Doe',
  children: ['Alice Doe', 'Bob Doe'],
  notes_preview: 'This is a preview of notes',
  relationship_status: 'married',
  job_title: 'Senior Software Engineer',
  department: 'Engineering',
  manager: 'Sarah Johnson',
  assistant: 'Mike Assistant',
  website: 'https://johndoe.com',
  social_media: {
    twitter: '@johndoe',
    facebook: 'johndoe',
    instagram: '@johndoe',
  },
  addresses: [
    {
      id: 'addr-1',
      type: 'home',
      street: '123 Main St',
      city: 'New York',
      state: 'NY',
      zip: '10001',
      country: 'USA',
      is_primary: true,
    },
  ],
  custom_fields: {
    favorite_color: 'blue',
    pet_name: 'Buddy',
  },
} as any;

export const mockNote: Note = {
  id: 'note-123',
  contact_id: 'contact-123',
  content: 'This is a test note',
  created_at: '2024-01-01T10:00:00Z',
  updated_at: '2024-01-01T10:00:00Z',
} as any;

export const mockNotes: Note[] = [
  mockNote,
  {
    id: 'note-124',
    contact_id: 'contact-123',
    content: 'This is another test note',
    created_at: '2024-01-02T10:00:00Z',
    updated_at: '2024-01-02T10:00:00Z',
  } as any,
];

// ===== MOCK SERVICES =====

export const createMockService = <T extends Record<string, any>>(
  methods: T
) => {
  const mock = {} as { [K in keyof T]: jest.Mock };

  Object.keys(methods).forEach((key) => {
    mock[key as keyof T] = jest.fn().mockResolvedValue(methods[key]);
  });

  return mock;
};

export const mockContactService = createMockService({
  create: { success: true, data: mockContact },
  update: { success: true, data: mockContact },
  delete: { success: true },
  getById: mockContact,
  getAll: [mockContact],
  search: [mockContact],
});

export const mockNoteService = createMockService({
  create: { success: true, data: mockNote },
  update: { success: true, data: mockNote },
  delete: { success: true },
  getByContactId: mockNotes,
});

// ===== MOCK API RESPONSES =====

export const createMockApiResponse = <T>(
  data: T,
  success = true,
  error?: string
) => ({
  success,
  data: success ? data : undefined,
  error: error || (success ? undefined : 'Mock API error'),
});

export const setupStandardApiMocks = () => {
  setupApiMocks();

  beforeEach(() => {
    // Default successful responses
    mockApi.invoke.mockImplementation((channel: string, ...args: any[]) => {
      switch (channel) {
        // Contact operations
        case 'contact:getById':
          return Promise.resolve(createMockApiResponse(mockContact));
        case 'contact:getAll':
          return Promise.resolve(createMockApiResponse([mockContact]));
        case 'contact:create':
          return Promise.resolve(createMockApiResponse(mockContact));
        case 'contact:update':
          return Promise.resolve(createMockApiResponse(mockContact));
        case 'contact:delete':
          return Promise.resolve(createMockApiResponse(true));

        // Note operations
        case 'note:getByContactId':
          return Promise.resolve(createMockApiResponse(mockNotes));
        case 'note:create':
          return Promise.resolve(createMockApiResponse(mockNote));
        case 'note:update':
          return Promise.resolve(createMockApiResponse(mockNote));
        case 'note:delete':
          return Promise.resolve(createMockApiResponse(true));

        // Default fallback
        default:
          return Promise.resolve(createMockApiResponse(null));
      }
    });
  });
};

// ===== MOCK REACT ROUTER =====

export const mockNavigate = jest.fn();
export const mockUseParams = jest.fn();

export const setupRouterMocks = (params: Record<string, string> = {}) => {
  jest.mock('react-router-dom', () => ({
    ...jest.requireActual('react-router-dom'),
    useNavigate: () => mockNavigate,
    useParams: () => mockUseParams(),
  }));

  beforeEach(() => {
    mockUseParams.mockReturnValue(params);
    mockNavigate.mockClear();
  });
};

// ===== MOCK TOAST NOTIFICATIONS =====

export const mockToast = {
  success: jest.fn(),
  error: jest.fn(),
  warning: jest.fn(),
  info: jest.fn(),
};

export const setupToastMocks = () => {
  jest.mock('react-hot-toast', () => ({
    toast: mockToast,
    Toaster: () => null,
  }));

  beforeEach(() => {
    Object.values(mockToast).forEach((mock) => mock.mockClear());
  });
};

// ===== MOCK LOGGER =====

export const mockLogger = {
  info: jest.fn(),
  error: jest.fn(),
  warn: jest.fn(),
  debug: jest.fn(),
};

export const setupLoggerMocks = () => {
  jest.mock('../../utils/logger', () => ({
    logger: mockLogger,
  }));

  beforeEach(() => {
    Object.values(mockLogger).forEach((mock) => mock.mockClear());
  });
};

// ===== COMPONENT MOCKS =====

export const createMockComponent = (name: string, props?: string[]) => {
  return jest.fn(({ children, ...componentProps }: any) => {
    const testId = `mock-${name.toLowerCase()}`;
    const forwarded: Record<string, any> = {};
    if (props && Array.isArray(props)) {
      for (const p of props) {
        if (p in componentProps) {
          forwarded[`data-prop-${p}`] = String(componentProps[p]);
        }
      }
    }
    return React.createElement(
      'div',
      { 'data-testid': testId, ...forwarded },
      children
    );
  });
};

// ===== ERROR BOUNDARIES FOR TESTING =====

export class TestErrorBoundary extends React.Component<
  { children: React.ReactNode; onError?: (error: Error) => void },
  { hasError: boolean; error?: Error }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    this.props.onError?.(error);
  }

  render() {
    if (this.state.hasError) {
      return React.createElement(
        'div',
        { 'data-testid': 'error-boundary' },
        'Error caught by boundary'
      );
    }

    return this.props.children;
  }
}

// ===== ASYNC TEST HELPERS =====

export const flushPromises = () =>
  new Promise((resolve) => setTimeout(resolve, 0));

export const waitForNextTick = () =>
  new Promise((resolve) => process.nextTick(resolve));

// ===== PERFORMANCE MOCKS =====

export const mockPerformanceObserver = {
  observe: jest.fn(),
  disconnect: jest.fn(),
  takeRecords: jest.fn().mockReturnValue([]),
};

export const setupPerformanceMocks = () => {
  Object.defineProperty(window, 'PerformanceObserver', {
    value: jest.fn().mockImplementation(() => mockPerformanceObserver),
    writable: true,
  });
};

// ===== INTERSECTION OBSERVER MOCK =====

export const mockIntersectionObserver = {
  observe: jest.fn(),
  unobserve: jest.fn(),
  disconnect: jest.fn(),
};

export const setupIntersectionObserverMock = () => {
  Object.defineProperty(window, 'IntersectionObserver', {
    value: jest.fn().mockImplementation(() => mockIntersectionObserver),
    writable: true,
  });
};

// ===== COMMON TEST SETUP =====

export const setupCommonMocks = () => {
  setupStandardApiMocks();
  setupToastMocks();
  setupLoggerMocks();
  setupPerformanceMocks();
  setupIntersectionObserverMock();
};

// ===== EXPORT COLLECTIONS =====

export const MOCK_DATA = {
  user: mockUser,
  organization: mockOrganization,
  contact: mockContact,
  minimalContact: mockMinimalContact,
  contactWithAllFields: mockContactWithAllFields,
  note: mockNote,
  notes: mockNotes,
};

export const MOCK_SERVICES = {
  contact: mockContactService,
  note: mockNoteService,
};

export const MOCK_UTILITIES = {
  api: mockApi,
  navigate: mockNavigate,
  useParams: mockUseParams,
  toast: mockToast,
  logger: mockLogger,
};
