# Manual Test: Settings Persistence Issue

## Issue Description

Settings changes (language, privacy settings) are saved successfully (console.log confirms), but when navigating away from Settings and returning, the settings reset to defaults.

## Root Cause Analysis

### Architecture Flow

1. **Save Flow**: `updateSetting()` → `window.kg.settings.update()` → `kg:settings:update` handler → `SettingsService.updateSettings()` → Database
2. **Load Flow**: `loadSettings()` → `window.kg.invoke('kg:settings:get-all')` → `kg:settings:get-all` handler → `SettingsService.getAllSettings()` → Database

### Potential Issues Identified

#### Issue #1: Empty Properties Filter

- **Location**: `SettingsService.getAllSettings()` line 246
- **Code**: `properties: userId ? { user_id: userId } : {}`
- **Behavior**: When no userId is provided, uses empty object `{}` which correctly returns ALL settings
- **Status**: ✅ WORKING AS EXPECTED

#### Issue #2: Bulk Update without userId

- **Location**: `settingsHandlers.ts` line 54
- **Code**: `updateSettings(params)` - params contains setting key-value pairs but no userId
- **Behavior**: Settings saved without user_id association
- **Status**: ✅ ACCEPTABLE (global settings)

#### Issue #3: State Initialization Race Condition

- **Location**: `useSettings.ts` lines 44-54 and 70-73
- **Behavior**:
  - Component initializes with default values
  - `useEffect` calls `loadSettings()` only on mount
  - If `loadSettings()` returns before state update, settings would be correct
  - If navigation happens during load, stale state might persist
- **Status**: ⚠️ **LIKELY CAUSE**

## Test Plan

### Test 1: Verify Database Persistence

```bash
# Run the app in development mode
npm run dev

# In Electron DevTools Console:
# 1. Open Settings
# 2. Change language to 'fr'
# 3. Check console for "Settings saved" message
# 4. Query database directly:
await window.kg.invoke('kg:entity:search', {type: 'Setting'})

# Expected: Should see Setting entities with key='language', value='fr'
```

### Test 2: Verify Load After Navigation

```bash
# In Electron DevTools Console:
# 1. Navigate away from Settings (e.g., to Contacts)
# 2. Navigate back to Settings
# 3. Check if settings persist

# Debug load:
const result = await window.kg.invoke('kg:settings:get-all');
console.log('Loaded settings:', result);

# Expected: result.data should contain {language: 'fr', ...}
```

### Test 3: Check State Update Timing

```typescript
// Add debug logging to useSettings.ts loadSettings():
const loadSettings = async () => {
  try {
    setIsLoading(true);
    console.log('[DEBUG] Loading settings from database...');
    const result = await window.kg.invoke('kg:settings:get-all');
    console.log('[DEBUG] Settings loaded:', result);

    if (result.success && result.data) {
      console.log('[DEBUG] Updating local state with:', result.data);
      setSettings((prevSettings) => {
        const merged = { ...prevSettings, ...result.data };
        console.log('[DEBUG] Merged settings:', merged);
        return merged;
      });
    }
  } catch (error) {
    logger.error('Failed to load settings:', error);
  } finally {
    setIsLoading(false);
  }
};
```

## Expected Fix

If the issue is a race condition or stale state, the fix would be:

### Option 1: Force reload on navigation

```typescript
// In SettingsPage or useSettingsLogic
useEffect(() => {
  loadSettings(); // Reload every time the page is shown
}, [activeTab]); // Or use a navigation event
```

### Option 2: Global settings cache

```typescript
// Use a global cache or context to maintain settings across navigation
// This prevents re-initialization with defaults
```

### Option 3: Fix getAllSettings to return proper format

```typescript
// Ensure getAllSettings always returns the full settings object,
// not just the changed values
```

## Test Results

### Manual Test Results (To Be Filled)

- [ ] Database contains saved settings after save
- [ ] getAllSettings returns correct data after navigation
- [ ] Local state properly updates with loaded data
- [ ] Settings persist after navigation

### Debug Logs (To Be Filled)

```
Paste debug console output here
```

## Recommended Solution

Based on testing results, implement the appropriate fix from above options.
