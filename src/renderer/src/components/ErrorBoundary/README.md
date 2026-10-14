# Error Boundary System

Comprehensive error handling system for React applications with 4 specialized boundary components.

## Components

### 1. ErrorBoundary (Base)

General-purpose error boundary for top-level app wrapping.

```tsx
import { ErrorBoundary } from '@/components/ErrorBoundary'

<ErrorBoundary>
  <App />
</ErrorBoundary>

// With custom fallback
<ErrorBoundary fallback={<CustomErrorUI />}>
  <App />
</ErrorBoundary>

// With reset keys (resets when dependencies change)
<ErrorBoundary resetKeys={[userId, dataVersion]}>
  <UserProfile />
</ErrorBoundary>
```

### 2. RouteErrorBoundary (Page-Level)

Specialized for route/page-level errors with navigation options. Render it
inside the router: Go home navigates to `/` through the router (never
`window.location.href`), the fallback fills its container (`h-full`, the
shell's content slot) — or the window with `fill="screen"`, for shell-less
routes — and a caught error clears on every navigation (`location.key`).

```tsx
import { RouteErrorBoundary } from '@/components/ErrorBoundary'

<RouteErrorBoundary routeName="Dashboard">
  <Dashboard />
</RouteErrorBoundary>

// With custom navigation (overrides the router's Go home)
<RouteErrorBoundary
  routeName="Profile"
  onNavigateHome={() => navigate('/')}
>
  <UserProfile />
</RouteErrorBoundary>
```

### 3. ComponentErrorBoundary (Widget-Level)

Lightweight boundary for individual components/widgets.

```tsx
import { ComponentErrorBoundary } from '@/components/ErrorBoundary'

// Standard display
<ComponentErrorBoundary componentName="ContactCard">
  <ContactCard contact={contact} />
</ComponentErrorBoundary>

// Inline mode (compact)
<ComponentErrorBoundary componentName="Badge" inline>
  <StatusBadge status={status} />
</ComponentErrorBoundary>

// With custom fallback
<ComponentErrorBoundary
  componentName="Chart"
  fallback={<ChartErrorFallback />}
>
  <AnalyticsChart data={data} />
</ComponentErrorBoundary>
```

### 4. AsyncErrorBoundary (Data Fetching)

Specialized for async operations with loading states.

```tsx
import { AsyncErrorBoundary } from '@/components/ErrorBoundary';

<AsyncErrorBoundary
  isLoading={isLoading}
  loadingFallback={<Spinner />}
  errorTitle="Failed to load data"
  errorMessage="Could not fetch user information"
  onRetry={refetch}
  showRetry={true}
>
  <UserData data={data} />
</AsyncErrorBoundary>;
```

## Testing

### Development Test Page

In development mode, visit:

```
http://localhost:5173/#/dev/error-boundary-test
```

This page provides 6 test scenarios:

1. **Immediate Component Error** - Error during render
2. **Error on User Action** - Error triggered by button click
3. **Async Operation Error** - Error during async operation
4. **Render Error** - Undefined property access
5. **Inline Error Display** - Compact error mode
6. **Nested Error Boundaries** - Boundary containment

### Test Instructions

1. Navigate to `/dev/error-boundary-test` in development
2. Click "Trigger Test" buttons to activate error scenarios
3. Observe error boundary behavior:
   - Error UI displays properly
   - Error is logged to console
   - Try Again/Retry buttons work
   - Errors are contained to their boundaries
4. Check browser console for error logs
5. Use "Reset All Tests" to clear error states

### Manual Testing

```tsx
// Create a test component that throws an error
const TestError = () => {
  throw new Error('Test error!');
};

// Wrap with error boundary
<ComponentErrorBoundary componentName="Test">
  <TestError />
</ComponentErrorBoundary>;
```

## Features

### Error Logging

All boundaries integrate with the app's logger:

```tsx
logger.error('ErrorBoundary caught an error', {
  error: error.toString(),
  componentStack: errorInfo.componentStack,
  routeName, // or componentName
});
```

### Error Recovery

- **Try Again** - Resets error boundary state
- **Go Home** - Navigates to home page (route boundaries)
- **Reload App** - Full page reload as fallback

### Developer Experience

- Detailed error stacks in development mode
- Component stack traces
- Collapsible error details
- Production-safe error messages

### User Experience

- Clean, professional error UI
- Matches app design system
- Clear error messaging
- Multiple recovery options
- Non-blocking errors for widgets

## Best Practices

### 1. Use the Right Boundary

- **ErrorBoundary**: Root app level
- **RouteErrorBoundary**: Page/route level
- **ComponentErrorBoundary**: Individual components/widgets
- **AsyncErrorBoundary**: Data fetching components

### 2. Error Boundary Placement

```tsx
// ✅ Good - Granular boundaries
<ComponentErrorBoundary componentName="Header">
  <Header />
</ComponentErrorBoundary>
<ComponentErrorBoundary componentName="Sidebar">
  <Sidebar />
</ComponentErrorBoundary>
<ComponentErrorBoundary componentName="Content">
  <MainContent />
</ComponentErrorBoundary>

// ❌ Bad - Single boundary for everything
<ComponentErrorBoundary componentName="App">
  <Header />
  <Sidebar />
  <MainContent />
</ComponentErrorBoundary>
```

### 3. Meaningful Names

```tsx
// ✅ Good - Descriptive names
<ComponentErrorBoundary componentName="UserProfileCard">
  <UserProfile />
</ComponentErrorBoundary>

// ❌ Bad - Generic names
<ComponentErrorBoundary componentName="Component">
  <UserProfile />
</ComponentErrorBoundary>
```

### 4. Reset Keys

```tsx
// ✅ Good - Reset when dependencies change
<ErrorBoundary resetKeys={[userId]}>
  <UserDashboard userId={userId} />
</ErrorBoundary>

// User changes trigger automatic error boundary reset
```

### 5. Custom Error Handlers

```tsx
<ErrorBoundary
  onError={(error, errorInfo) => {
    // Send to error tracking service
    trackError(error, errorInfo);
    // Show notification
    showNotification('An error occurred');
  }}
>
  <App />
</ErrorBoundary>
```

## Integration

Error boundaries are integrated at:

- **main.tsx** - Root app level (ErrorBoundary)
- **AppRoutes.tsx** - All routes (RouteErrorBoundary)
- **Individual components** - As needed (ComponentErrorBoundary/AsyncErrorBoundary)

## TypeScript Types

All components are fully typed with exported interfaces:

```tsx
import type {
  ErrorBoundaryProps,
  RouteErrorBoundaryProps,
  ComponentErrorBoundaryProps,
  AsyncErrorBoundaryProps,
} from '@/components/ErrorBoundary';
```

## Limitations

Error boundaries do **not** catch:

- Errors in event handlers (use try-catch)
- Errors in async code (use AsyncErrorBoundary or try-catch)
- Errors in server-side rendering
- Errors thrown in the error boundary itself

For event handlers:

```tsx
const handleClick = async () => {
  try {
    await riskyOperation();
  } catch (error) {
    logger.error('Operation failed', { error });
    showErrorNotification();
  }
};
```
