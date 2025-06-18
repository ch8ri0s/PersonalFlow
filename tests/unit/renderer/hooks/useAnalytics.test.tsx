import React from 'react';
import { renderHook, act } from '@testing-library/react';
import { useAnalytics, withAnalytics, useTrackInteraction } from '../../../../src/renderer/src/hooks/useAnalytics';
import * as analyticsUtils from '../../../../src/renderer/src/utils/analytics';

// Mock the analytics utils
jest.mock('../../../../src/renderer/src/utils/analytics', () => ({
  analytics: {
    getStatus: jest.fn()
  },
  trackEvent: jest.fn(),
  trackPage: jest.fn(),
  trackError: jest.fn()
}));

// Mock window.location
const mockLocation = {
  pathname: '/contacts',
  href: 'http://localhost:3003/contacts',
  search: '',
  hash: ''
};

Object.defineProperty(window, 'location', {
  value: mockLocation,
  writable: true
});

const mockAnalyticsUtils = analyticsUtils as jest.Mocked<typeof analyticsUtils>;

describe('useAnalytics', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAnalyticsUtils.analytics.getStatus.mockResolvedValue({
      enabled: true,
      userId: 'test-user',
      sessionId: 'test-session'
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should track page view on mount', () => {
    renderHook(() => useAnalytics());

    expect(mockAnalyticsUtils.trackPage).toHaveBeenCalledWith('contacts');
  });

  it('should track home page when pathname is empty', () => {
    mockLocation.pathname = '/';
    
    renderHook(() => useAnalytics());

    expect(mockAnalyticsUtils.trackPage).toHaveBeenCalledWith('home');
  });

  it('should provide track function', async () => {
    const { result } = renderHook(() => useAnalytics());

    await act(async () => {
      await result.current.track('test_event', { prop: 'value' });
    });

    expect(mockAnalyticsUtils.trackEvent).toHaveBeenCalledWith('test_event', { prop: 'value' });
  });

  it('should provide trackClick function', async () => {
    const { result } = renderHook(() => useAnalytics());

    await act(async () => {
      await result.current.trackClick('button', { id: 'save-btn' });
    });

    expect(mockAnalyticsUtils.trackEvent).toHaveBeenCalledWith('click', { 
      element: 'button', 
      id: 'save-btn' 
    });
  });

  it('should provide trackFormSubmit function', async () => {
    const { result } = renderHook(() => useAnalytics());

    await act(async () => {
      await result.current.trackFormSubmit('contact-form', { fields: 3 });
    });

    expect(mockAnalyticsUtils.trackEvent).toHaveBeenCalledWith('form_submit', { 
      form_name: 'contact-form', 
      fields: 3 
    });
  });

  it('should provide trackFeatureUsage function', async () => {
    const { result } = renderHook(() => useAnalytics());

    await act(async () => {
      await result.current.trackFeatureUsage('export', { format: 'csv' });
    });

    expect(mockAnalyticsUtils.trackEvent).toHaveBeenCalledWith('feature_used', { 
      feature: 'export', 
      format: 'csv' 
    });
  });

  it('should provide trackError function', async () => {
    const { result } = renderHook(() => useAnalytics());
    const error = new Error('Test error');

    await act(async () => {
      await result.current.trackError(error, { context: 'test' });
    });

    expect(mockAnalyticsUtils.analytics.trackError).toHaveBeenCalledWith(
      error, 
      { context: 'test' }, 
      'renderer', 
      'ui_interaction'
    );
  });

  it('should provide getStatus function', async () => {
    const { result } = renderHook(() => useAnalytics());

    await act(async () => {
      const status = await result.current.getStatus();
      expect(status).toEqual({
        enabled: true,
        userId: 'test-user',
        sessionId: 'test-session'
      });
    });

    expect(mockAnalyticsUtils.analytics.getStatus).toHaveBeenCalled();
  });

  it('should memoize tracking functions', () => {
    const { result, rerender } = renderHook(() => useAnalytics());

    const firstTrack = result.current.track;
    const firstTrackClick = result.current.trackClick;

    rerender();

    expect(result.current.track).toBe(firstTrack);
    expect(result.current.trackClick).toBe(firstTrackClick);
  });
});

describe('withAnalytics', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should create an analytics wrapper component', () => {
    const TestComponent = ({ message }: { message: string }) => (
      <div>{message}</div>
    );

    const WrappedComponent = withAnalytics('TestComponent')(TestComponent);

    expect(WrappedComponent).toBeDefined();
    expect(typeof WrappedComponent).toBe('function');
  });

  it('should track component_viewed event on mount', () => {
    const TestComponent = () => <div>Test</div>;
    const WrappedComponent = withAnalytics('TestComponent')(TestComponent);

    renderHook(() => React.createElement(WrappedComponent));

    expect(mockAnalyticsUtils.trackEvent).toHaveBeenCalledWith('feature_used', {
      component: 'TestComponent'
    });
  });
});

describe('useTrackInteraction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should track event and execute action successfully', async () => {
    const { result } = renderHook(() => useTrackInteraction());
    const mockAction = jest.fn().mockResolvedValue(undefined);

    await act(async () => {
      await result.current.trackInteraction(
        'button_click',
        mockAction,
        { button: 'save' }
      );
    });

    expect(mockAnalyticsUtils.trackEvent).toHaveBeenCalledWith('button_click', { button: 'save' });
    expect(mockAction).toHaveBeenCalled();
  });

  it('should track event and execute synchronous action', async () => {
    const { result } = renderHook(() => useTrackInteraction());
    const mockAction = jest.fn();

    await act(async () => {
      await result.current.trackInteraction(
        'button_click',
        mockAction,
        { button: 'save' }
      );
    });

    expect(mockAnalyticsUtils.trackEvent).toHaveBeenCalledWith('button_click', { button: 'save' });
    expect(mockAction).toHaveBeenCalled();
  });

  it('should track error when action fails', async () => {
    const { result } = renderHook(() => useTrackInteraction());
    const error = new Error('Action failed');
    const mockAction = jest.fn().mockRejectedValue(error);

    await act(async () => {
      await expect(
        result.current.trackInteraction('button_click', mockAction, { button: 'save' })
      ).rejects.toThrow('Action failed');
    });

    expect(mockAnalyticsUtils.trackEvent).toHaveBeenCalledWith('button_click', { button: 'save' });
    expect(mockAnalyticsUtils.analytics.trackError).toHaveBeenCalledWith(
      error,
      { event: 'button_click', button: 'save' }
    );
  });

  it('should track error when synchronous action throws', async () => {
    const { result } = renderHook(() => useTrackInteraction());
    const error = new Error('Sync action failed');
    const mockAction = jest.fn(() => { throw error; });

    await act(async () => {
      await expect(
        result.current.trackInteraction('button_click', mockAction)
      ).rejects.toThrow('Sync action failed');
    });

    expect(mockAnalyticsUtils.trackEvent).toHaveBeenCalledWith('button_click', undefined);
    expect(mockAnalyticsUtils.analytics.trackError).toHaveBeenCalledWith(
      error,
      { event: 'button_click' }
    );
  });

  it('should re-throw error after tracking', async () => {
    const { result } = renderHook(() => useTrackInteraction());
    const error = new Error('Test error');
    const mockAction = jest.fn().mockRejectedValue(error);

    await act(async () => {
      await expect(
        result.current.trackInteraction('test_event', mockAction)
      ).rejects.toThrow('Test error');
    });
  });

  it('should memoize trackInteraction function', () => {
    const { result, rerender } = renderHook(() => useTrackInteraction());

    const firstTrackInteraction = result.current.trackInteraction;

    rerender();

    expect(result.current.trackInteraction).toBe(firstTrackInteraction);
  });
});