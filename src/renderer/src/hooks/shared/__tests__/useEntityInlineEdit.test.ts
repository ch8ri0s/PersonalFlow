// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useEntityInlineEdit } from '../useEntityInlineEdit';
import {
  sanitizeValue,
  toSnakeCase,
  validateFieldValue,
} from '../useEntityInlineEdit';

// Mock toast hook
const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  loading: vi.fn(),
  dismiss: vi.fn(),
};

vi.mock('../../app/useToast', () => ({
  useToast: () => mockToast,
}));

// Mock logger
vi.mock('../../../utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock window.kg.entity.update
const mockEntityUpdate = vi.fn();
const originalWindow = global.window;

interface TestEntity {
  id: string;
  name: string;
  bio?: string;
  email?: string;
  linkedinUrl?: string;
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(global, 'window', {
    value: {
      ...originalWindow,
      kg: {
        entity: {
          update: mockEntityUpdate,
        },
      },
    },
    writable: true,
  });
  mockEntityUpdate.mockResolvedValue({ success: true, data: {} });
});

afterEach(() => {
  Object.defineProperty(global, 'window', {
    value: originalWindow,
    writable: true,
  });
});

describe('useEntityInlineEdit', () => {
  const createMockEntity = (overrides?: Partial<TestEntity>): TestEntity => ({
    id: 'entity-123',
    name: 'Test Entity',
    bio: 'A test bio',
    ...overrides,
  });

  describe('updateField', () => {
    it('should update field with optimistic update', async () => {
      const entity = createMockEntity();
      const setEntity = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({
          entity,
          setEntity,
          entityTypeName: 'Test',
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      // Optimistic update must write the NEW value into state, not merely fire.
      expect(setEntity).toHaveBeenCalledTimes(1);
      const optimisticUpdater = setEntity.mock.calls[0][0] as (
        prev: TestEntity
      ) => TestEntity;
      expect(optimisticUpdater(entity)).toMatchObject({ bio: 'New bio' });

      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'entity-123',
        updates: { bio: 'New bio' },
      });
      expect(mockToast.success).toHaveBeenCalledWith('Saved', {
        duration: 2000,
        description: 'Press \u2318Z to undo',
      });
    });

    it('should rollback on save failure', async () => {
      const entity = createMockEntity({ bio: 'Original bio' });
      const setEntity = vi.fn();
      mockEntityUpdate.mockResolvedValue({
        success: false,
        error: 'Network error',
      });

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({
          entity,
          setEntity,
        })
      );

      await expect(
        act(async () => {
          await result.current.updateField('bio', 'New bio');
        })
      ).rejects.toThrow('Network error');

      // Called twice: optimistic write, then rollback. The rollback MUST restore
      // the OLD value — rolling back to the new value is silent data corruption.
      expect(setEntity).toHaveBeenCalledTimes(2);
      const rollbackUpdater = setEntity.mock.calls[1][0] as (
        prev: TestEntity
      ) => TestEntity;
      expect(rollbackUpdater({ ...entity, bio: 'New bio' })).toMatchObject({
        bio: 'Original bio',
      });
    });

    it('should skip update if value unchanged', async () => {
      const entity = createMockEntity({ bio: 'Same value' });
      const setEntity = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({ entity, setEntity })
      );

      await act(async () => {
        await result.current.updateField('bio', 'Same value');
      });

      expect(setEntity).not.toHaveBeenCalled();
      expect(mockEntityUpdate).not.toHaveBeenCalled();
    });

    it('should throw if no entity loaded', async () => {
      const setEntity = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({
          entity: null,
          setEntity,
          entityTypeName: 'Widget',
        })
      );

      await expect(
        act(async () => {
          await result.current.updateField('bio', 'value');
        })
      ).rejects.toThrow('No widget loaded');
    });

    it('should validate required fields', async () => {
      const entity = createMockEntity();
      const setEntity = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({
          entity,
          setEntity,
          requiredFields: ['name'],
        })
      );

      await expect(
        act(async () => {
          await result.current.updateField('name', '');
        })
      ).rejects.toThrow('name is required');

      expect(mockEntityUpdate).not.toHaveBeenCalled();
    });

    it('should run custom field validators', async () => {
      const entity = createMockEntity({ email: 'test@test.com' });
      const setEntity = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({
          entity,
          setEntity,
          fieldValidators: {
            email: (val) => {
              if (!String(val).includes('@')) return 'Invalid email';
              return null;
            },
          },
        })
      );

      await expect(
        act(async () => {
          await result.current.updateField('email', 'not-an-email');
        })
      ).rejects.toThrow('Invalid email');

      expect(mockEntityUpdate).not.toHaveBeenCalled();
    });

    it('should call onSaveSuccess callback', async () => {
      const entity = createMockEntity();
      const setEntity = vi.fn();
      const onSaveSuccess = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({
          entity,
          setEntity,
          onSaveSuccess,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      expect(onSaveSuccess).toHaveBeenCalledWith('bio', 'New bio');
    });

    it('should call onSaveError callback on failure', async () => {
      const entity = createMockEntity();
      const setEntity = vi.fn();
      const onSaveError = vi.fn();
      mockEntityUpdate.mockResolvedValue({
        success: false,
        error: 'Save failed',
      });

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({
          entity,
          setEntity,
          onSaveError,
        })
      );

      await expect(
        act(async () => {
          await result.current.updateField('bio', 'New bio');
        })
      ).rejects.toThrow();

      expect(onSaveError).toHaveBeenCalled();
    });

    it('should transform a multi-word field to snake_case at the IPC boundary', async () => {
      const entity = createMockEntity({ linkedinUrl: 'old' });
      const setEntity = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({ entity, setEntity })
      );

      await act(async () => {
        await result.current.updateField('linkedinUrl', 'https://x.com/y');
      });

      // A camelCase field name must reach the backend as snake_case. Using `bio`
      // (no camelCase) elsewhere never exercises this — a dropped transform would
      // send `linkedinUrl` and the backend would silently ignore it.
      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'entity-123',
        updates: { linkedin_url: 'https://x.com/y' },
      });
    });

    it('should sanitize XSS before both the optimistic update and the save', async () => {
      const entity = createMockEntity({ bio: 'clean' });
      const setEntity = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({ entity, setEntity })
      );

      await act(async () => {
        await result.current.updateField(
          'bio',
          '<script>alert(1)</script>hello'
        );
      });

      // Backend must receive the sanitized value...
      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'entity-123',
        updates: { bio: 'hello' },
      });
      // ...and the optimistic UI write must be sanitized too, or stored XSS
      // renders in the UI before the round-trip completes.
      const optimisticUpdater = setEntity.mock.calls[0][0] as (
        prev: TestEntity
      ) => TestEntity;
      expect(optimisticUpdater(entity)).toMatchObject({ bio: 'hello' });
    });
  });

  describe('undo functionality', () => {
    it('should track changes for undo', async () => {
      const entity = createMockEntity({ bio: 'Original' });
      const setEntity = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({ entity, setEntity })
      );

      expect(result.current.canUndo()).toBe(false);

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      expect(result.current.canUndo()).toBe(true);
      expect(result.current.getLastChange()).toMatchObject({
        fieldName: 'bio',
        oldValue: 'Original',
        newValue: 'New bio',
        entityId: 'entity-123',
      });
    });

    it('should undo the last change', async () => {
      const entity = createMockEntity({ bio: 'Original' });
      const setEntity = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({ entity, setEntity })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      mockEntityUpdate.mockClear();

      await act(async () => {
        const success = await result.current.undo();
        expect(success).toBe(true);
      });

      expect(setEntity).toHaveBeenCalled();
      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'entity-123',
        updates: { bio: 'Original' },
      });
      expect(mockToast.info).toHaveBeenCalledWith('Undone', { duration: 2000 });
    });

    it('should return false if no changes to undo', async () => {
      const entity = createMockEntity();
      const setEntity = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({ entity, setEntity })
      );

      await act(async () => {
        const success = await result.current.undo();
        expect(success).toBe(false);
      });
    });

    it('should clear undo stack', async () => {
      const entity = createMockEntity({ bio: 'Original' });
      const setEntity = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({ entity, setEntity })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      expect(result.current.canUndo()).toBe(true);

      act(() => {
        result.current.clearUndoStack();
      });

      expect(result.current.canUndo()).toBe(false);
    });

    it('should restore the value and re-enable undo when the undo save fails', async () => {
      const entity = createMockEntity({ bio: 'Original' });
      const setEntity = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({ entity, setEntity })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      // The undo IPC call fails.
      mockEntityUpdate.mockResolvedValueOnce({
        success: false,
        error: 'undo boom',
      });
      setEntity.mockClear();

      await act(async () => {
        const success = await result.current.undo();
        expect(success).toBe(false);
      });

      // Undo stays available (the change is re-pushed to the stack)...
      expect(result.current.canUndo()).toBe(true);
      // ...and the UI is rolled forward to the NEW value, not left showing the
      // undone (old) value — otherwise a failed undo silently drops the edit.
      const restoreUpdater = setEntity.mock.calls.at(-1)?.[0] as (
        prev: TestEntity
      ) => TestEntity;
      expect(restoreUpdater(entity)).toMatchObject({ bio: 'New bio' });
      expect(mockToast.error).toHaveBeenCalledWith('Undo failed', {
        description: 'undo boom',
      });
    });

    it('should clear the undo stack and return false when the entity changes', async () => {
      const entity = createMockEntity({ bio: 'Original' });
      const setEntity = vi.fn();

      const { result, rerender } = renderHook(
        (props: { entity: TestEntity; setEntity: typeof setEntity }) =>
          useEntityInlineEdit<TestEntity>(props),
        { initialProps: { entity, setEntity } }
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });
      expect(result.current.canUndo()).toBe(true);

      // Switch to a different entity — a stale undo must not mutate it.
      rerender({ entity: createMockEntity({ id: 'different-id' }), setEntity });

      await act(async () => {
        const success = await result.current.undo();
        expect(success).toBe(false);
      });
      expect(result.current.canUndo()).toBe(false);
    });

    it('should expire undo entries after the 30-second window', async () => {
      vi.useFakeTimers();
      try {
        const entity = createMockEntity({ bio: 'Original' });
        const setEntity = vi.fn();

        const { result } = renderHook(() =>
          useEntityInlineEdit<TestEntity>({ entity, setEntity })
        );

        await act(async () => {
          await result.current.updateField('bio', 'New bio');
        });
        expect(result.current.canUndo()).toBe(true);

        // Advance past the 30s undo window.
        vi.advanceTimersByTime(30_001);

        expect(result.current.canUndo()).toBe(false);
        expect(result.current.getLastChange()).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('should cap the undo stack at exactly 10 entries', async () => {
      const entity = createMockEntity({ bio: 'Original' });
      const setEntity = vi.fn();

      const { result } = renderHook(() =>
        useEntityInlineEdit<TestEntity>({ entity, setEntity })
      );

      // 12 distinct changes; only the most recent 10 are retained. A regression
      // that dropped the cap to 5 would still satisfy `<= 10`, so assert `=== 10`.
      for (let i = 0; i < 12; i++) {
        await act(async () => {
          await result.current.updateField('bio', `Value ${i}`);
        });
      }

      let undoCount = 0;
      while (result.current.canUndo()) {
        await act(async () => {
          const success = await result.current.undo();
          if (success) undoCount++;
        });
      }

      expect(undoCount).toBe(10);
    });
  });
});

describe('sanitizeValue', () => {
  it('should remove script tags', () => {
    expect(sanitizeValue('<script>alert("xss")</script>')).toBe('');
  });

  it('should remove event handlers', () => {
    expect(sanitizeValue('<img onerror="alert(1)">')).toBe('<img>');
  });

  it('should remove javascript: protocol', () => {
    expect(sanitizeValue('javascript:alert(1)')).toBe('alert(1)');
  });

  it('should pass through non-string values', () => {
    expect(sanitizeValue(42)).toBe(42);
    expect(sanitizeValue(null)).toBe(null);
    expect(sanitizeValue(true)).toBe(true);
  });

  it('should pass through clean strings', () => {
    expect(sanitizeValue('Hello World')).toBe('Hello World');
  });
});

describe('toSnakeCase', () => {
  it('should convert camelCase to snake_case', () => {
    expect(toSnakeCase('firstName')).toBe('first_name');
    expect(toSnakeCase('linkedinUrl')).toBe('linkedin_url');
    expect(toSnakeCase('bio')).toBe('bio');
  });
});

describe('validateFieldValue', () => {
  it('should validate required fields', () => {
    expect(validateFieldValue('name', '', ['name'], {})).toBe(
      'name is required'
    );
    expect(validateFieldValue('name', 'John', ['name'], {})).toBeNull();
  });

  it('should run custom validators', () => {
    const validators = {
      email: (val: unknown) =>
        String(val).includes('@') ? null : 'Invalid email',
    };
    expect(validateFieldValue('email', 'bad', [], validators)).toBe(
      'Invalid email'
    );
    expect(validateFieldValue('email', 'a@b.c', [], validators)).toBeNull();
  });

  it('should skip custom validator for falsy values', () => {
    const validators = {
      email: () => 'Should not run',
    };
    expect(validateFieldValue('email', '', [], validators)).toBeNull();
  });
});
