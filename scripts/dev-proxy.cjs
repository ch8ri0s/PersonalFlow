#!/usr/bin/env node

/**
 * Development Proxy Server for API Mocking
 *
 * Features:
 * - Mock external API responses (LinkedIn, PostHog, Opik)
 * - Record/replay mode for real API interactions
 * - Configurable delays and error simulation
 * - Request/response logging
 * - CORS support for local development
 *
 * Usage:
 *   npm run proxy              # Start proxy on port 3100
 *   npm run proxy:record       # Record mode (proxy to real APIs)
 *   npm run proxy:replay       # Replay mode (use recorded responses)
 */

const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PROXY_PORT || 3100;
const MODE = process.argv[2] || process.env.PROXY_MODE || 'mock'; // mock, record, replay
const RECORDINGS_DIR = path.join(process.cwd(), '.proxy-recordings');

// Ensure recordings directory exists
if (!fs.existsSync(RECORDINGS_DIR)) {
  fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
}

const app = express();

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logging middleware
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.path}`);

  if (Object.keys(req.query).length > 0) {
    console.log('  Query:', req.query);
  }

  if (req.body && Object.keys(req.body).length > 0) {
    console.log('  Body:', JSON.stringify(req.body, null, 2));
  }

  next();
});

/**
 * Mock Response Database
 */
const MOCK_RESPONSES = {
  linkedin: {
    '/v2/me': {
      id: 'mock-user-123',
      firstName: { localized: { en_US: 'John' } },
      lastName: { localized: { en_US: 'Doe' } },
      profilePicture: {
        'displayImage~': {
          elements: [{
            identifiers: [{
              identifier: 'https://media.licdn.com/dms/image/mock-profile.jpg'
            }]
          }]
        }
      }
    },
    '/v2/emailAddress': {
      elements: [{
        'handle~': {
          emailAddress: 'john.doe@example.com'
        }
      }]
    },
    '/v2/people': {
      elements: [
        {
          id: 'person-1',
          firstName: 'Sarah',
          lastName: 'Chen',
          headline: 'VP of Engineering at TechCorp',
          profilePicture: 'https://example.com/sarah.jpg'
        },
        {
          id: 'person-2',
          firstName: 'Michael',
          lastName: 'Johnson',
          headline: 'Product Manager at InnovateCo',
          profilePicture: 'https://example.com/michael.jpg'
        }
      ],
      paging: {
        count: 2,
        start: 0,
        total: 2
      }
    }
  },
  posthog: {
    '/capture': {
      status: 'success',
      message: 'Event captured'
    },
    '/decide': {
      featureFlags: {
        'new-contact-ui': true,
        'ai-deduplication': true,
        'advanced-search': false
      },
      isAuthenticated: true
    }
  },
  opik: {
    '/v1/traces': {
      id: 'trace-mock-123',
      name: 'contact-deduplication',
      startTime: new Date().toISOString(),
      status: 'success'
    },
    '/v1/spans': {
      id: 'span-mock-456',
      traceId: 'trace-mock-123',
      name: 'semantic-search',
      duration: 45
    }
  }
};

/**
 * Configurable error simulation
 */
const ERROR_SCENARIOS = {
  rateLimit: {
    status: 429,
    body: { error: 'Rate limit exceeded', retryAfter: 60 }
  },
  unauthorized: {
    status: 401,
    body: { error: 'Unauthorized', message: 'Invalid or expired token' }
  },
  serverError: {
    status: 500,
    body: { error: 'Internal server error' }
  },
  timeout: {
    delay: 30000,
    status: 504,
    body: { error: 'Gateway timeout' }
  }
};

/**
 * Get recording file path for a request
 */
function getRecordingPath(method, pathname) {
  const sanitized = pathname.replace(/[^a-zA-Z0-9]/g, '_');
  return path.join(RECORDINGS_DIR, `${method.toLowerCase()}_${sanitized}.json`);
}

/**
 * Save recording
 */
function saveRecording(method, pathname, request, response) {
  const recordingPath = getRecordingPath(method, pathname);
  const recording = {
    method,
    pathname,
    request: {
      query: request.query,
      body: request.body,
      headers: request.headers
    },
    response: {
      status: response.statusCode,
      body: response.body,
      headers: response.headers
    },
    timestamp: new Date().toISOString()
  };

  fs.writeFileSync(recordingPath, JSON.stringify(recording, null, 2));
  console.log(`  💾 Saved recording: ${recordingPath}`);
}

/**
 * Load recording
 */
function loadRecording(method, pathname) {
  const recordingPath = getRecordingPath(method, pathname);

  if (!fs.existsSync(recordingPath)) {
    return null;
  }

  try {
    const recording = JSON.parse(fs.readFileSync(recordingPath, 'utf8'));
    console.log(`  📼 Loaded recording: ${recordingPath}`);
    return recording;
  } catch (error) {
    console.error(`  ❌ Failed to load recording: ${error.message}`);
    return null;
  }
}

/**
 * Get mock response for a service and endpoint
 */
function getMockResponse(service, endpoint) {
  const serviceResponses = MOCK_RESPONSES[service];
  if (!serviceResponses) {
    return null;
  }

  // Try exact match first
  if (serviceResponses[endpoint]) {
    return serviceResponses[endpoint];
  }

  // Try pattern matching
  for (const [pattern, response] of Object.entries(serviceResponses)) {
    if (endpoint.startsWith(pattern)) {
      return response;
    }
  }

  return null;
}

/**
 * LinkedIn API Mock Routes
 */
app.use('/linkedin', async (req, res) => {
  const endpoint = req.path || '/';

  // Check for error simulation
  const errorType = req.query.simulateError;
  if (errorType && ERROR_SCENARIOS[errorType]) {
    const scenario = ERROR_SCENARIOS[errorType];
    if (scenario.delay) {
      await new Promise(resolve => setTimeout(resolve, scenario.delay));
    }
    return res.status(scenario.status).json(scenario.body);
  }

  // Replay mode
  if (MODE === 'replay') {
    const recording = loadRecording(req.method, endpoint);
    if (recording) {
      return res.status(recording.response.status).json(recording.response.body);
    }
    console.log(`  ⚠️  No recording found for ${req.method} ${endpoint}`);
  }

  // Record mode (would proxy to real API - not implemented for security)
  if (MODE === 'record') {
    return res.status(501).json({
      error: 'Record mode requires real API credentials',
      message: 'Use mock mode or manually create recordings'
    });
  }

  // Mock mode
  const mockResponse = getMockResponse('linkedin', endpoint);
  if (mockResponse) {
    console.log('  ✅ Returning mock response');
    return res.json(mockResponse);
  }

  // No mock available
  console.log(`  ⚠️  No mock response for ${endpoint}`);
  res.status(404).json({
    error: 'No mock response available',
    endpoint,
    hint: 'Add mock response to MOCK_RESPONSES.linkedin in dev-proxy.cjs'
  });
});

/**
 * PostHog API Mock Routes
 */
app.use('/posthog', async (req, res) => {
  const endpoint = req.path || '/';

  const mockResponse = getMockResponse('posthog', endpoint);
  if (mockResponse) {
    console.log('  ✅ Returning mock response');
    return res.json(mockResponse);
  }

  console.log(`  ⚠️  No mock response for ${endpoint}`);
  res.status(404).json({
    error: 'No mock response available',
    endpoint
  });
});

/**
 * Opik API Mock Routes
 */
app.use('/opik', async (req, res) => {
  const endpoint = req.path || '/';

  const mockResponse = getMockResponse('opik', endpoint);
  if (mockResponse) {
    console.log('  ✅ Returning mock response');
    return res.json(mockResponse);
  }

  console.log(`  ⚠️  No mock response for ${endpoint}`);
  res.status(404).json({
    error: 'No mock response available',
    endpoint
  });
});

/**
 * Generic proxy route for any service
 */
app.use('/proxy/:service', async (req, res) => {
  const service = req.params.service;
  const endpoint = req.path || '/';

  console.log(`  🔀 Proxying to ${service}${endpoint}`);

  if (MODE === 'replay') {
    const recording = loadRecording(req.method, `${service}${endpoint}`);
    if (recording) {
      return res.status(recording.response.status).json(recording.response.body);
    }
  }

  const mockResponse = getMockResponse(service, endpoint);
  if (mockResponse) {
    return res.json(mockResponse);
  }

  res.status(404).json({
    error: 'No mock response available',
    service,
    endpoint
  });
});

/**
 * Health check endpoint
 */
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    mode: MODE,
    port: PORT,
    recordingsDir: RECORDINGS_DIR,
    timestamp: new Date().toISOString()
  });
});

/**
 * List available mocks
 */
app.get('/mocks', (req, res) => {
  const mocks = {};

  for (const [service, endpoints] of Object.entries(MOCK_RESPONSES)) {
    mocks[service] = Object.keys(endpoints).map(endpoint => ({
      endpoint,
      method: 'ALL',
      url: `http://localhost:${PORT}/${service}${endpoint}`
    }));
  }

  res.json({
    mode: MODE,
    services: Object.keys(MOCK_RESPONSES),
    mocks,
    errorSimulation: Object.keys(ERROR_SCENARIOS)
  });
});

/**
 * List recordings
 */
app.get('/recordings', (req, res) => {
  const recordings = [];

  if (fs.existsSync(RECORDINGS_DIR)) {
    const files = fs.readdirSync(RECORDINGS_DIR);
    for (const file of files) {
      if (file.endsWith('.json')) {
        const filePath = path.join(RECORDINGS_DIR, file);
        try {
          const recording = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          recordings.push({
            file,
            method: recording.method,
            pathname: recording.pathname,
            timestamp: recording.timestamp
          });
        } catch (error) {
          console.error(`Failed to read recording ${file}:`, error.message);
        }
      }
    }
  }

  res.json({
    count: recordings.length,
    recordings
  });
});

/**
 * Start server
 */
app.listen(PORT, () => {
  console.log('\n🚀 Development Proxy Server Started\n');
  console.log(`📍 Port: ${PORT}`);
  console.log(`🎭 Mode: ${MODE}`);
  console.log(`📁 Recordings: ${RECORDINGS_DIR}\n`);
  console.log('📚 Available Endpoints:');
  console.log(`  GET  http://localhost:${PORT}/health - Health check`);
  console.log(`  GET  http://localhost:${PORT}/mocks - List available mocks`);
  console.log(`  GET  http://localhost:${PORT}/recordings - List recordings`);
  console.log(`  ALL  http://localhost:${PORT}/linkedin/* - LinkedIn API mock`);
  console.log(`  ALL  http://localhost:${PORT}/posthog/* - PostHog API mock`);
  console.log(`  ALL  http://localhost:${PORT}/opik/* - Opik API mock`);
  console.log(`  ALL  http://localhost:${PORT}/proxy/:service/* - Generic proxy\n`);
  console.log('💡 Tips:');
  console.log('  - Add ?simulateError=rateLimit to test error handling');
  console.log('  - Use MODE=replay to replay recorded responses');
  console.log('  - Add custom mocks to MOCK_RESPONSES in dev-proxy.cjs\n');
});
