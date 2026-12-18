import React, { Component, ReactNode } from 'react'
import { YStack } from 'tamagui'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useRouter } from 'expo-router'
import { useSportScheme } from '../hooks/useSportScheme'
import { captureBoundaryError } from '../lib/sentry'
import { DEFAULT_SPORT } from '../lib/sportTokens'
import { BugAction } from './feedback/BugAction'
import {
  ActionButton,
  Caption,
  Display,
  Supporting,
  SystemThemeProvider,
  TextAction,
  useSystemRoles,
} from './system'

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────

interface FlowErrorBoundaryProps {
  children: ReactNode
  /** Where to redirect when the athlete taps "Go home" */
  fallbackRoute?: string
  /** Custom error message */
  errorMessage?: string
  /** Flow identifier tagged on Sentry error reports (e.g. "first-run", "reassessment") */
  flowName?: string
}

interface FlowErrorBoundaryState {
  hasError: boolean
  error: Error | null
}

// ─────────────────────────────────────────────────────────────────────────────
// ERROR FALLBACK UI
// ─────────────────────────────────────────────────────────────────────────────

interface ErrorFallbackProps {
  error: Error | null
  onRetry: () => void
  fallbackRoute?: string
  errorMessage?: string
}

function ErrorFallback(props: ErrorFallbackProps) {
  // An instrument screen (DESIGN.md) on the device scheme, like sign-in.
  const scheme = useSportScheme()
  return (
    <SystemThemeProvider sport={DEFAULT_SPORT} scheme={scheme}>
      <ErrorFallbackBody {...props} />
    </SystemThemeProvider>
  )
}

function ErrorFallbackBody({
  error,
  onRetry,
  fallbackRoute = '/',
  errorMessage,
}: ErrorFallbackProps) {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const roles = useSystemRoles()

  const handleGoHome = () => {
    router.replace(fallbackRoute as any)
    // The fallback can sit inside this boundary's own flow (the First Run's
    // does), so clear the error too, or the boundary keeps showing it there.
    onRetry()
  }

  return (
    <YStack
      flex={1}
      bg={roles.instrumentBackground}
      justify="center"
      gap="$5"
      px="$4"
      pt={insets.top + 16}
      pb={insets.bottom + 16}
    >
      <YStack gap="$2">
        <Display>Something went wrong</Display>
        <Supporting>
          {errorMessage || "We hit a snag. Don't worry, your progress is saved."}
        </Supporting>
      </YStack>

      {__DEV__ && error && (
        <Caption>
          {error.message.slice(0, 200)}
          {error.message.length > 200 ? '...' : ''}
        </Caption>
      )}

      <ActionButton label="Try again" onPress={onRetry} />
      <YStack items="center">
        <TextAction label="Go home" onPress={handleGoHome} />
        <BugAction control="error" testID="error-boundary-report-bug" />
      </YStack>
    </YStack>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// ERROR BOUNDARY CLASS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * FlowErrorBoundary
 *
 * A custom error boundary for multi-step flows (the First Run, reassessment).
 * Provides a friendly UI when errors occur and allows users
 * to retry or navigate away.
 *
 * @example
 * <FlowErrorBoundary fallbackRoute="/(first-run)">
 *   <MyScreen />
 * </FlowErrorBoundary>
 */
export class FlowErrorBoundary extends Component<FlowErrorBoundaryProps, FlowErrorBoundaryState> {
  constructor(props: FlowErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): FlowErrorBoundaryState {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Log error to console in development
    if (__DEV__) {
      console.error('FlowErrorBoundary caught an error:', error)
      console.error('Component stack:', errorInfo.componentStack)
    }

    captureBoundaryError(error, {
      boundary: this.props.flowName ?? 'flow',
      componentStack: errorInfo.componentStack,
      route: this.props.fallbackRoute,
    })
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null })
  }

  render() {
    if (this.state.hasError) {
      return (
        <ErrorFallback
          error={this.state.error}
          onRetry={this.handleRetry}
          fallbackRoute={this.props.fallbackRoute}
          errorMessage={this.props.errorMessage}
        />
      )
    }

    return this.props.children
  }
}

export default FlowErrorBoundary
