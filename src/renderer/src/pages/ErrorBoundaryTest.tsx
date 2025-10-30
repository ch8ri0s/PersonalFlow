/**
 * Error Boundary Test Page
 * Test page to verify error boundary functionality
 * This page should only be accessible in development mode
 */

import React, { useState } from 'react'
import {
  ErrorBoundary,
  RouteErrorBoundary,
  ComponentErrorBoundary,
  AsyncErrorBoundary
} from '../components/ErrorBoundary'
import { Button } from '../components/ui'
import { AlertTriangle, Bug, Zap, Loader2 } from 'lucide-react'

// Component that throws an error immediately
const ThrowErrorComponent: React.FC = () => {
  throw new Error('Test error: This component always throws an error!')
}

// Component that throws an error on button click
const ThrowErrorOnClick: React.FC = () => {
  const [shouldThrow, setShouldThrow] = useState(false)

  if (shouldThrow) {
    throw new Error('Test error: Error thrown on button click!')
  }

  return (
    <Button onClick={() => setShouldThrow(true)} variant="destructive">
      Click to Throw Error
    </Button>
  )
}

// Component that throws an error after a delay
const ThrowErrorDelayed: React.FC = () => {
  const [shouldThrow, setShouldThrow] = useState(false)

  React.useEffect(() => {
    if (shouldThrow) {
      setTimeout(() => {
        throw new Error('Test error: Delayed error after 1 second!')
      }, 1000)
    }
  }, [shouldThrow])

  return (
    <Button onClick={() => setShouldThrow(true)} variant="destructive">
      Click to Throw Delayed Error
    </Button>
  )
}

// Component that throws an error in async operation
const ThrowAsyncError: React.FC = () => {
  const [isLoading, setIsLoading] = useState(false)
  const [shouldThrow, setShouldThrow] = useState(false)

  const handleClick = async () => {
    setIsLoading(true)
    await new Promise((resolve) => setTimeout(resolve, 1000))
    setIsLoading(false)
    setShouldThrow(true)
  }

  if (shouldThrow) {
    throw new Error('Test error: Async operation failed!')
  }

  return (
    <Button onClick={handleClick} disabled={isLoading}>
      {isLoading ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading...
        </>
      ) : (
        'Click to Throw Async Error'
      )}
    </Button>
  )
}

// Component that throws an error during render
const ThrowRenderError: React.FC<{ data?: unknown }> = ({ data }) => {
  // Simulate accessing undefined property
  const result = (data as any).nonExistent.property.access

  return <div>{result}</div>
}

// Test card component
const TestCard: React.FC<{
  title: string
  description: string
  children: React.ReactNode
}> = ({ title, description, children }) => {
  return (
    <div className="p-6 bg-card rounded-lg border border-border">
      <h3 className="text-lg font-semibold mb-2">{title}</h3>
      <p className="text-sm text-muted-foreground mb-4">{description}</p>
      <div className="mt-4">{children}</div>
    </div>
  )
}

/**
 * Main Error Boundary Test Page
 */
const ErrorBoundaryTest: React.FC = () => {
  const [testNumber, setTestNumber] = useState(0)

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-full bg-yellow-500/10 flex items-center justify-center">
            <Bug className="w-6 h-6 text-yellow-500" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Error Boundary Test Page</h1>
            <p className="text-muted-foreground">
              Test different error boundary scenarios
            </p>
          </div>
        </div>

        <div className="p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-lg flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-medium text-yellow-500 mb-1">Development Only</p>
            <p className="text-muted-foreground">
              This page is for testing error boundaries. Each test will throw
              an error that should be caught by the appropriate error boundary.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Test 1: Component Error Boundary - Immediate Error */}
        <TestCard
          title="Test 1: Immediate Component Error"
          description="Error thrown during component render. Should be caught by ComponentErrorBoundary."
        >
          <ComponentErrorBoundary componentName="TestComponent">
            {testNumber === 1 ? <ThrowErrorComponent /> : <p>Ready to test</p>}
          </ComponentErrorBoundary>
          <Button
            onClick={() => setTestNumber(1)}
            variant="outline"
            className="mt-4"
          >
            <Zap className="mr-2 h-4 w-4" />
            Trigger Test 1
          </Button>
        </TestCard>

        {/* Test 2: Component Error Boundary - Click Error */}
        <TestCard
          title="Test 2: Error on User Action"
          description="Error thrown when user clicks a button. Should be caught by ComponentErrorBoundary."
        >
          <ComponentErrorBoundary componentName="ClickTestComponent">
            {testNumber === 2 ? (
              <ThrowErrorOnClick />
            ) : (
              <p>Ready to test</p>
            )}
          </ComponentErrorBoundary>
          <Button
            onClick={() => setTestNumber(2)}
            variant="outline"
            className="mt-4"
          >
            <Zap className="mr-2 h-4 w-4" />
            Trigger Test 2
          </Button>
        </TestCard>

        {/* Test 3: Async Error Boundary */}
        <TestCard
          title="Test 3: Async Operation Error"
          description="Error thrown during async operation. Should be caught by AsyncErrorBoundary."
        >
          <AsyncErrorBoundary
            errorTitle="Async Operation Failed"
            errorMessage="The async operation encountered an error."
            showRetry={true}
          >
            {testNumber === 3 ? (
              <ThrowAsyncError />
            ) : (
              <p>Ready to test</p>
            )}
          </AsyncErrorBoundary>
          <Button
            onClick={() => setTestNumber(3)}
            variant="outline"
            className="mt-4"
          >
            <Zap className="mr-2 h-4 w-4" />
            Trigger Test 3
          </Button>
        </TestCard>

        {/* Test 4: Render Error */}
        <TestCard
          title="Test 4: Render Error (Undefined Access)"
          description="Error accessing undefined property during render. Should be caught by ComponentErrorBoundary."
        >
          <ComponentErrorBoundary componentName="RenderErrorComponent">
            {testNumber === 4 ? (
              <ThrowRenderError data={undefined} />
            ) : (
              <p>Ready to test</p>
            )}
          </ComponentErrorBoundary>
          <Button
            onClick={() => setTestNumber(4)}
            variant="outline"
            className="mt-4"
          >
            <Zap className="mr-2 h-4 w-4" />
            Trigger Test 4
          </Button>
        </TestCard>

        {/* Test 5: Inline Component Error */}
        <TestCard
          title="Test 5: Inline Error Display"
          description="Small inline error boundary. Should show compact error message."
        >
          <ComponentErrorBoundary componentName="InlineTest" inline={true}>
            {testNumber === 5 ? <ThrowErrorComponent /> : <p>Ready to test</p>}
          </ComponentErrorBoundary>
          <Button
            onClick={() => setTestNumber(5)}
            variant="outline"
            className="mt-4"
          >
            <Zap className="mr-2 h-4 w-4" />
            Trigger Test 5
          </Button>
        </TestCard>

        {/* Test 6: Nested Error Boundaries */}
        <TestCard
          title="Test 6: Nested Error Boundaries"
          description="Error in nested component. Inner boundary should catch it."
        >
          <ComponentErrorBoundary componentName="OuterBoundary">
            <div className="p-3 bg-muted rounded">
              <p className="text-sm mb-2">Outer Boundary</p>
              <ComponentErrorBoundary componentName="InnerBoundary">
                {testNumber === 6 ? (
                  <ThrowErrorComponent />
                ) : (
                  <p className="text-sm">Ready to test</p>
                )}
              </ComponentErrorBoundary>
            </div>
          </ComponentErrorBoundary>
          <Button
            onClick={() => setTestNumber(6)}
            variant="outline"
            className="mt-4"
          >
            <Zap className="mr-2 h-4 w-4" />
            Trigger Test 6
          </Button>
        </TestCard>
      </div>

      <div className="mt-8 flex gap-4">
        <Button onClick={() => setTestNumber(0)} variant="secondary">
          Reset All Tests
        </Button>
        <Button onClick={() => window.location.reload()} variant="outline">
          Reload Page
        </Button>
      </div>

      <div className="mt-8 p-4 bg-muted rounded-lg">
        <h3 className="font-semibold mb-2">Test Instructions</h3>
        <ol className="text-sm text-muted-foreground space-y-2 list-decimal list-inside">
          <li>Click "Trigger Test" buttons to activate each error scenario</li>
          <li>
            Observe how each error boundary catches and displays the error
          </li>
          <li>Try the "Try Again" or "Retry" buttons in error displays</li>
          <li>Check browser console for error logs</li>
          <li>Use "Reset All Tests" to clear all error states</li>
          <li>Verify that errors are contained to their boundaries</li>
        </ol>
      </div>
    </div>
  )
}

export default ErrorBoundaryTest
