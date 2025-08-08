# Contact Deduplication Fix

## Issues Identified

### 1. Missing Handler Registration
- Frontend calls `contact:checkDuplicates` but the handler isn't registered in the main contact handlers
- The `contactDeduplicationHandlers.ts` exists but isn't being included properly

### 2. Data Transformation Problem
- The duplicate detection is logging `emails: Array(0), phones: Array(0)` even though frontend shows `emails: Array(1), phones: Array(1)`
- This suggests data is being lost during the transformation process

### 3. Contact Creation Failure
- "No contact ID returned from creation" error indicates the contact creation is failing
- This might be related to the ContactHandlers migration status

## Root Cause Analysis

Looking at the logs:
1. **Frontend**: `emails: Array(1), phones: Array(1)` - Data is present
2. **Backend**: `emails: Array(0), phones: Array(0)` - Data is lost
3. **Error**: Contact creation fails with no ID returned

The issue is in the data flow:
```
Frontend (duplicateDetection.ts) → IPC call → Backend (missing handler)
```

## Fix Implementation

### Step 1: Register Contact Deduplication Handlers

The `contactDeduplicationHandlers.ts` exists but isn't being registered with the main contact handlers. We need to ensure it's included.

### Step 2: Fix Data Transformation

The issue is in `duplicateDetection.ts` line 22-23:
```typescript
emails: formData.emails?.filter(e => e.value?.trim()).map(e => e.value.trim()) || [],
phones: formData.phones?.filter(p => p.value?.trim()).map(p => p.value.trim()) || [],
```

This assumes `emails` and `phones` are arrays of objects with `value` property, but they might be simple strings or have a different structure.

### Step 3: Ensure Contact Creation Works

The contact creation is failing because the ContactHandlers might not be properly migrated or the response format is incorrect.
