import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals'
import { OpikService } from '../OpikService'
import { SettingsService } from '../SettingsService'
import { ServiceResult } from '../../types/services'

// Mock the opik package
jest.mock('opik', () => ({
  Opik: jest.fn().mockImplementation(() => ({
    trace: jest.fn(),
    updateTrace: jest.fn(),
    createDataset: jest.fn(),
    logFeedbackScore: jest.fn(),
    getOrCreateProject: jest.fn(),
    flush: jest.fn()
  }))
}), { virtual: true })

describe('OpikService', () => {
  let service: OpikService
  let mockSettingsService: jest.Mocked<SettingsService>
  let mockOpikClient: any

  beforeEach(() => {
    // Create mock settings service
    mockSettingsService = {
      getAll: jest.fn(),
      saveSettings: jest.fn(),
      get: jest.fn(),
      set: jest.fn(),
      resetSettings: jest.fn(),
      initialize: jest.fn(),
      shutdown: jest.fn()
    } as any

    // Mock successful settings response
    mockSettingsService.getAll.mockResolvedValue({
      opikEnabled: true,
      opikApiKey: 'test-api-key',
      opikEndpoint: 'https://test.opik.com/api',
      opikProjectName: 'test-project',
      opikWorkspace: 'test-workspace'
    })

    mockSettingsService.saveSettings.mockResolvedValue({ success: true })

    // Mock Opik client
    mockOpikClient = {
      trace: jest.fn().mockResolvedValue('trace-123'),
      updateTrace: jest.fn().mockResolvedValue(undefined),
      createDataset: jest.fn().mockResolvedValue({ id: 'dataset-123' }),
      logFeedbackScore: jest.fn().mockResolvedValue(undefined),
      getOrCreateProject: jest.fn().mockResolvedValue({ id: 'project-123' }),
      flush: jest.fn().mockResolvedValue(undefined)
    }

    // Mock require to return the mocked Opik
    global.eval = jest.fn().mockImplementation((code) => {
      if (code === 'require') {
        return jest.fn().mockReturnValue({ Opik: jest.fn(() => mockOpikClient) })
      }
      return jest.requireActual('eval')(code)
    })

    service = new OpikService(mockSettingsService)
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  describe('initialization', () => {
    it('should initialize successfully when enabled with valid config', async () => {
      await service.initialize()

      expect(mockSettingsService.getAll).toHaveBeenCalled()
      expect(service.isEnabled()).toBe(true)
    })

    it('should not enable when disabled in settings', async () => {
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: false,
        opikApiKey: 'test-api-key'
      })

      await service.initialize()

      expect(service.isEnabled()).toBe(false)
    })

    it('should not enable when API key is missing', async () => {
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: true,
        opikApiKey: null
      })

      await service.initialize()

      expect(service.isEnabled()).toBe(false)
    })

    it('should handle missing opik package gracefully', async () => {
      global.eval = jest.fn().mockImplementation((code) => {
        if (code === 'require') {
          return jest.fn().mockImplementation(() => {
            throw new Error('Module not found')
          })
        }
        return jest.requireActual('eval')(code)
      })

      await service.initialize()

      expect(service.isEnabled()).toBe(false)
    })
  })

  describe('configuration management', () => {
    beforeEach(async () => {
      await service.initialize()
    })

    it('should get current configuration', () => {
      const config = service.getConfiguration()

      expect(config).toEqual({
        enabled: true,
        apiKey: 'test-api-key',
        endpoint: 'https://test.opik.com/api',
        projectName: 'test-project',
        workspace: 'test-workspace'
      })
    })

    it('should update configuration successfully', async () => {
      const newConfig = {
        enabled: true,
        apiKey: 'new-api-key',
        endpoint: 'https://new.opik.com/api',
        projectName: 'new-project'
      }

      const result = await service.updateConfiguration(newConfig)

      expect(result.success).toBe(true)
      expect(mockSettingsService.saveSettings).toHaveBeenCalledWith({
        opikApiKey: 'new-api-key',
        opikEndpoint: 'https://new.opik.com/api',
        opikProjectName: 'new-project',
        opikEnabled: true
      })
    })

    it('should handle configuration update errors', async () => {
      mockSettingsService.saveSettings.mockResolvedValue({ 
        success: false, 
        error: 'Settings error' 
      })

      const result = await service.updateConfiguration({ enabled: false })

      expect(result.success).toBe(false)
      expect(result.error).toBe('Settings error')
    })
  })

  describe('tracing operations', () => {
    beforeEach(async () => {
      await service.initialize()
    })

    it('should create traces successfully', async () => {
      const traceId = await service.createTrace(
        'test-operation',
        { input: 'test' },
        { metadata: 'test' },
        ['tag1', 'tag2']
      )

      expect(traceId).toBe('trace-123')
      expect(mockOpikClient.trace).toHaveBeenCalledWith({
        name: 'test-operation',
        input: { input: 'test' },
        startTime: expect.any(Date),
        metadata: {
          metadata: 'test',
          service: 'PersonalFlow-CRM',
          version: '1.0.5'
        },
        tags: ['personalflow-crm', 'tag1', 'tag2']
      })
    })

    it('should complete traces successfully', async () => {
      await service.completeTrace(
        'trace-123',
        { output: 'result' },
        { success: true },
        [{ name: 'quality', value: 0.9, reason: 'Good response' }]
      )

      expect(mockOpikClient.updateTrace).toHaveBeenCalledWith('trace-123', {
        output: { output: 'result' },
        endTime: expect.any(Date),
        metadata: { success: true },
        feedbackScores: [{ name: 'quality', value: 0.9, reason: 'Good response' }]
      })
    })

    it('should return null when service is disabled', async () => {
      mockSettingsService.getAll.mockResolvedValue({ opikEnabled: false })
      await service.initialize()

      const traceId = await service.createTrace('test', { input: 'test' })

      expect(traceId).toBeNull()
      expect(mockOpikClient.trace).not.toHaveBeenCalled()
    })

    it('should handle trace creation errors gracefully', async () => {
      mockOpikClient.trace.mockRejectedValue(new Error('Trace error'))

      const traceId = await service.createTrace('test', { input: 'test' })

      expect(traceId).toBeNull()
    })
  })

  describe('LLM call logging', () => {
    beforeEach(async () => {
      await service.initialize()
    })

    it('should log LLM calls with metadata', async () => {
      await service.logLLMCall(
        'gpt-4',
        'openai',
        'Hello world',
        'Hi there!',
        {
          temperature: 0.7,
          maxTokens: 100,
          inputTokens: 10,
          outputTokens: 5,
          totalTokens: 15,
          cost: 0.001,
          latencyMs: 500,
          contactId: 'contact-123',
          feature: 'chat'
        }
      )

      expect(mockOpikClient.trace).toHaveBeenCalledWith({
        name: 'openai:gpt-4',
        input: { prompt: 'Hello world' },
        output: { response: 'Hi there!' },
        startTime: expect.any(Date),
        endTime: expect.any(Date),
        metadata: {
          model: 'gpt-4',
          provider: 'openai',
          temperature: 0.7,
          maxTokens: 100,
          inputTokens: 10,
          outputTokens: 5,
          totalTokens: 15,
          cost: 0.001,
          latencyMs: 500,
          contactId: 'contact-123',
          feature: 'chat',
          service: 'PersonalFlow-CRM'
        },
        tags: ['llm-call', 'openai', 'gpt-4', 'chat']
      })
    })

    it('should handle LLM logging errors gracefully', async () => {
      mockOpikClient.trace.mockRejectedValue(new Error('Logging error'))

      // Should not throw
      await service.logLLMCall('gpt-4', 'openai', 'test', 'response', {})
    })
  })

  describe('dataset operations', () => {
    beforeEach(async () => {
      await service.initialize()
    })

    it('should create datasets successfully', async () => {
      const datasetId = await service.createDataset('test-dataset', 'Test description')

      expect(datasetId).toBe('dataset-123')
      expect(mockOpikClient.createDataset).toHaveBeenCalledWith({
        name: 'test-dataset',
        description: 'Test description'
      })
    })

    it('should handle dataset creation errors', async () => {
      mockOpikClient.createDataset.mockRejectedValue(new Error('Dataset error'))

      const datasetId = await service.createDataset('test-dataset')

      expect(datasetId).toBeNull()
    })
  })

  describe('feedback operations', () => {
    beforeEach(async () => {
      await service.initialize()
    })

    it('should add feedback scores successfully', async () => {
      await service.addFeedbackScore('trace-123', 'quality', 0.8, 'Good response')

      expect(mockOpikClient.logFeedbackScore).toHaveBeenCalledWith('trace-123', {
        name: 'quality',
        value: 0.8,
        reason: 'Good response'
      })
    })

    it('should handle feedback score errors gracefully', async () => {
      mockOpikClient.logFeedbackScore.mockRejectedValue(new Error('Feedback error'))

      // Should not throw
      await service.addFeedbackScore('trace-123', 'quality', 0.8)
    })
  })

  describe('enable/disable operations', () => {
    beforeEach(async () => {
      await service.initialize()
    })

    it('should enable service successfully', async () => {
      const result = await service.setEnabled(true)

      expect(result.success).toBe(true)
      expect(result.data).toBe(true)
      expect(mockSettingsService.saveSettings).toHaveBeenCalledWith({ opikEnabled: true })
    })

    it('should disable service successfully', async () => {
      const result = await service.setEnabled(false)

      expect(result.success).toBe(true)
      expect(result.data).toBe(false)
      expect(mockSettingsService.saveSettings).toHaveBeenCalledWith({ opikEnabled: false })
    })
  })

  describe('shutdown', () => {
    beforeEach(async () => {
      await service.initialize()
    })

    it('should shutdown successfully', async () => {
      await service.shutdown()

      expect(mockOpikClient.flush).toHaveBeenCalled()
    })

    it('should handle shutdown errors gracefully', async () => {
      mockOpikClient.flush.mockRejectedValue(new Error('Shutdown error'))

      // Should not throw
      await service.shutdown()
    })
  })
})