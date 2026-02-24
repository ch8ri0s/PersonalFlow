import { vi } from 'vitest';
import React from 'react';
import { render, renderHook, act } from '@testing-library/react';

// Mock the analytics utils completely
vi.mock('../../../../src/renderer/src/utils/analytics', () => ({
  analytics: {
    getStatus: vi.fn(),
    track: vi.fn(),
    page: vi.fn(),
    trackError: vi.fn(),
  },
  trackEvent: vi.fn(),
  trackPage: vi.fn(),
  trackError: vi.fn(),
}));

// Mock window.location
(global as any).window = {
  location: {
    pathname: '/contacts',
    href: 'http://localhost:3003/contacts',
    search: '',
    hash: '',
  },
};

// Import after mocking
import {
  useAnalytics,
  withAnalytics,
  useTrackInteraction,
} from '../../../../src/renderer/src/hooks/app/useAnalytics';
import {
  analytics,
  trackEvent,
  trackPage,
  trackError,
} from '../../../../src/renderer/src/utils/analytics';

describe('useAnalytics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(analytics.getStatus).mockResolvedValue({
      enabled: true,
      userId: 'test-user',
      sessionId: 'test-session',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should track page view on mount', () => {
    renderHook(() => useAnalytics());

    expect(vi.mocked(trackPage)).toHaveBeenCalledWith('contacts');
  });

  it('should track home page when pathname is empty', () => {
    (global as any).window.location.pathname = '/';

    renderHook(() => useAnalytics());

    expect(vi.mocked(trackPage)).toHaveBeenCalledWith('home');
  });

  it('should provide track function', async () => {
    const { result } = renderHook(() => useAnalytics());

    await act(async () => {
      await result.current.track('test_event', { prop: 'value' });
    });

    expect(vi.mocked(trackEvent)).toHaveBeenCalledWith('test_event', {
      prop: 'value',
    });
  });

  it('should provide trackClick function', async () => {
    const { result } = renderHook(() => useAnalytics());

    await act(async () => {
      await result.current.trackClick('button', { id: 'save-btn' });
    });

    expect(vi.mocked(trackEvent)).toHaveBeenCalledWith('click', {
      element: 'button',
      id: 'save-btn',
    });
  });

  it('should provide trackFormSubmit function', async () => {
    const { result } = renderHook(() => useAnalytics());

    await act(async () => {
      await result.current.trackFormSubmit('contact-form', { fields: 3 });
    });

    expect(vi.mocked(trackEvent)).toHaveBeenCalledWith('form_submit', {
      form_name: 'contact-form',
      fields: 3,
    });
  });

  it('should provide trackFeatureUsage function', async () => {
    const { result } = renderHook(() => useAnalytics());

    await act(async () => {
      await result.current.trackFeatureUsage('export', { format: 'csv' });
    });

    expect(vi.mocked(trackEvent)).toHaveBeenCalledWith('feature_used', {
      feature: 'export',
      format: 'csv',
    });
  });

  it('should provide trackError function', async () => {
    const { result } = renderHook(() => useAnalytics());
    const error = new Error('Test error');

    await act(async () => {
      await result.current.trackError(error, { context: 'test' });
    });

    expect(vi.mocked(analytics.trackError)).toHaveBeenCalledWith(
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
        sessionId: 'test-session',
      });
    });

    expect(vi.mocked(analytics.getStatus)).toHaveBeenCalled();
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
    vi.clearAllMocks();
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

    render(React.createElement(WrappedComponent));

    expect(vi.mocked(trackEvent)).toHaveBeenCalledWith('feature_used', {
      feature: 'component_viewed',
      component: 'TestComponent',
    });
  });
});

describe('useTrackInteraction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should track event and execute action successfully', async () => {
    const { result } = renderHook(() => useTrackInteraction());
    const mockAction = vi.fn().mockResolvedValue(undefined);

    await act(async () => {
      await result.current('button_click', mockAction, { button: 'save' });
    });

    expect(vi.mocked(trackEvent)).toHaveBeenCalledWith('button_click', {
      button: 'save',
    });
    expect(mockAction).toHaveBeenCalled();
  });

  it('should track event and execute synchronous action', async () => {
    const { result } = renderHook(() => useTrackInteraction());
    const mockAction = vi.fn();

    await act(async () => {
      await result.current('button_click', mockAction, { button: 'save' });
    });

    expect(vi.mocked(trackEvent)).toHaveBeenCalledWith('button_click', {
      button: 'save',
    });
    expect(mockAction).toHaveBeenCalled();
  });

  it('should track error when action fails', async () => {
    const { result } = renderHook(() => useTrackInteraction());
    const error = new Error('Action failed');
    const mockAction = vi.fn().mockRejectedValue(error);

    await act(async () => {
      await expect(
        result.current('button_click', mockAction, { button: 'save' })
      ).rejects.toThrow('Action failed');
    });

    expect(vi.mocked(trackEvent)).toHaveBeenCalledWith('button_click', {
      button: 'save',
    });
    expect(vi.mocked(analytics.trackError)).toHaveBeenCalledWith(
      error,
      { event: 'button_click', button: 'save' },
      'renderer',
      'ui_interaction'
    );
  });

  it('should track error when synchronous action throws', async () => {
    const { result } = renderHook(() => useTrackInteraction());
    const error = new Error('Sync action failed');
    const mockAction = vi.fn(() => {
      throw error;
    });

    await act(async () => {
      await expect(result.current('button_click', mockAction)).rejects.toThrow(
        'Sync action failed'
      );
    });

    expect(vi.mocked(trackEvent)).toHaveBeenCalledWith(
      'button_click',
      undefined
    );
    expect(vi.mocked(analytics.trackError)).toHaveBeenCalledWith(
      error,
      { event: 'button_click' },
      'renderer',
      'ui_interaction'
    );
  });

  it('should re-throw error after tracking', async () => {
    const { result } = renderHook(() => useTrackInteraction());
    const error = new Error('Test error');
    const mockAction = vi.fn().mockRejectedValue(error);

    await act(async () => {
      await expect(result.current('test_event', mockAction)).rejects.toThrow(
        'Test error'
      );
    });
  });

  it('should memoize trackInteraction function', () => {
    const { result, rerender } = renderHook(() => useTrackInteraction());

    const firstTrackInteraction = result.current;

    rerender();

    expect(result.current).toBe(firstTrackInteraction);
  });
});
