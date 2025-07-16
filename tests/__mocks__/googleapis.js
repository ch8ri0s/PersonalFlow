// Mock for googleapis library
const mockOAuth2Client = {
  generateAuthUrl: jest.fn().mockReturnValue('https://accounts.google.com/oauth/authorize?...'),
  getToken: jest.fn().mockResolvedValue({
    tokens: {
      access_token: 'mock-access-token',
      refresh_token: 'mock-refresh-token',
      scope: 'https://www.googleapis.com/auth/gmail.readonly',
      token_type: 'Bearer',
      expiry_date: Date.now() + 3600000
    }
  }),
  setCredentials: jest.fn(),
  revokeToken: jest.fn().mockResolvedValue(true)
};

const mockGmail = {
  users: {
    getProfile: jest.fn().mockResolvedValue({
      data: { emailAddress: 'test@example.com' }
    }),
    messages: {
      list: jest.fn().mockResolvedValue({
        data: {
          messages: [
            { id: 'msg1', threadId: 'thread1' },
            { id: 'msg2', threadId: 'thread2' }
          ]
        }
      }),
      get: jest.fn().mockResolvedValue({
        data: {
          id: 'msg1',
          threadId: 'thread1',
          payload: {
            headers: [
              { name: 'From', value: 'sender@example.com' },
              { name: 'To', value: 'test@example.com' },
              { name: 'Subject', value: 'Test Subject' },
              { name: 'Date', value: 'Thu, 08 Jun 2025 10:00:00 GMT' }
            ]
          },
          snippet: 'Test email snippet'
        }
      })
    }
  }
};

const mockCalendar = {
  events: {
    list: jest.fn().mockResolvedValue({
      data: {
        items: [
          {
            id: 'event1',
            summary: 'Test Meeting',
            start: { dateTime: '2025-06-08T10:00:00Z' },
            end: { dateTime: '2025-06-08T11:00:00Z' },
            attendees: [
              { email: 'test@example.com' },
              { email: 'attendee@example.com' }
            ]
          }
        ]
      }
    })
  }
};

module.exports = {
  google: {
    auth: {
      OAuth2: jest.fn().mockImplementation(() => mockOAuth2Client)
    },
    gmail: jest.fn().mockReturnValue(mockGmail),
    calendar: jest.fn().mockReturnValue(mockCalendar)
  },
  // Export individual mocks for direct access in tests
  __mocks: {
    oAuth2Client: mockOAuth2Client,
    gmail: mockGmail,
    calendar: mockCalendar
  }
}; 