import { useEffect, useState } from 'react'
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native'
import { ErrorBoundary as ExpoRouterErrorBoundary, type ErrorBoundaryProps } from 'expo-router'
import { BUG_CONTROLS, BUG_SCREENS } from '../lib/bugScreens'
import { bugContext, createAnonymousBugSender } from '../lib/feedbackContext'
import { FEEDBACK_DETAILS_MAX, FEEDBACK_TITLE_MAX } from '../lib/feedbackValidation'
import { captureBoundaryError } from '../lib/sentry'

export interface RootErrorBoundaryProps extends ErrorBoundaryProps {
  /** Test-only override for rendering the production fallback in dev/Jest */
  forceProductionFallback?: boolean
}

/**
 * Root Expo Router ErrorBoundary wired into Sentry.
 *
 * - Reports every caught render error once to Sentry (deduplicated by error instance).
 * - In development, delegates rendering to Expo Router's default ErrorBoundary so
 *   stack traces, route diagnostics, and fast reload stay intact.
 * - In production, renders a zero-provider-dependency fallback screen using plain
 *   React Native primitives so it cannot crash even if RootLayout failed before
 *   TamaguiProvider or SafeAreaProvider mounted.
 */
export function RootErrorBoundary({
  error,
  retry,
  forceProductionFallback = false,
}: RootErrorBoundaryProps) {
  useEffect(() => {
    captureBoundaryError(error, { boundary: 'root' })
  }, [error])

  if (__DEV__ && !forceProductionFallback) {
    return <ExpoRouterErrorBoundary error={error} retry={retry} />
  }

  return <RootErrorFallback onRetry={retry} />
}

interface RootErrorFallbackProps {
  onRetry: () => Promise<void> | void
}

export function RootErrorFallback({ onRetry }: RootErrorFallbackProps) {
  const [mode, setMode] = useState<'closed' | 'writing' | 'sending' | 'failed' | 'sent'>('closed')
  const [title, setTitle] = useState('')
  const [details, setDetails] = useState('')
  const writing = mode !== 'closed' && mode !== 'sent'
  const [postAnonymousBug] = useState(createAnonymousBugSender)
  const context = bugContext('root_error')
  const canSend = mode !== 'sending' && Boolean(title.trim() && details.trim())
  const send = async () => {
    if (!canSend) return
    setMode('sending')
    try {
      await postAnonymousBug(
        { title: title.trim(), details: details.trim(), severity: 'blocking' },
        context,
        'error'
      )
      setMode('sent')
      setTitle('')
      setDetails('')
    } catch {
      setMode('failed')
    }
  }
  const isDark = useColorScheme() === 'dark'

  const bg = isDark ? '#0B0F17' : '#F8FAFC'
  const surface = isDark ? '#141B29' : '#FFFFFF'
  const border = isDark ? '#232F46' : '#E2E8F0'
  const titleColor = isDark ? '#F8FAFC' : '#0F172A'
  const bodyColor = isDark ? '#94A3B8' : '#475569'

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      enabled={Platform.OS === 'ios'}
      style={{ flex: 1, backgroundColor: bg }}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        testID="root-error-fallback"
        {...(Platform.OS === 'web' ? { dataSet: { phNoCapture: 'true' } } : {})}
      >
        <View style={[styles.card, { backgroundColor: surface, borderColor: border }]}>
          {writing ? (
            <>
              <Text accessibilityRole="header" style={[styles.heading, { color: titleColor }]}>
                Report a bug
              </Text>
              <Text
                style={[styles.body, { color: bodyColor }]}
              >{`${BUG_SCREENS.root_error} · ${BUG_CONTROLS.error} · Blocking · App ${context.appVersion} · ${context.platform}`}</Text>
              <Text style={[styles.body, { color: bodyColor }]}>
                Text only. Leave out names, sign-in details and health information.
              </Text>
              <Text style={{ color: titleColor }}>Short summary</Text>
              <TextInput
                accessibilityLabel="Short summary"
                editable={mode !== 'sending'}
                value={title}
                onChangeText={setTitle}
                maxLength={FEEDBACK_TITLE_MAX}
                style={[styles.input, { color: titleColor, borderColor: bodyColor }]}
              />
              <Text style={{ color: titleColor }}>What happened?</Text>
              <TextInput
                accessibilityLabel="What happened?"
                editable={mode !== 'sending'}
                value={details}
                onChangeText={setDetails}
                maxLength={FEEDBACK_DETAILS_MAX}
                multiline
                style={[styles.input, { color: titleColor, borderColor: bodyColor, minHeight: 96 }]}
              />
              {mode === 'failed' ? (
                <Text role="alert" style={{ color: bodyColor }}>
                  Could not send your report. Try again.
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                disabled={!canSend}
                accessibilityState={{ disabled: !canSend }}
                onPress={send}
                style={({ pressed }) => [
                  styles.button,
                  (pressed || !canSend) && styles.buttonPressed,
                ]}
              >
                <Text style={styles.buttonText}>
                  {mode === 'sending' ? 'Sending…' : 'Send bug report'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={mode === 'sending'}
                style={({ pressed }) => [styles.link, pressed && styles.buttonPressed]}
                onPress={() => setMode('closed')}
              >
                <Text style={{ color: titleColor }}>Back</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={[styles.heading, { color: titleColor }]}>Something went wrong</Text>
              <Text style={[styles.body, { color: bodyColor }]}>
                We hit an unexpected snag. Your training progress is safe — try reloading to pick up
                where you left off.
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Try again"
                onPress={() => {
                  void onRetry()
                }}
                style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
              >
                <Text style={styles.buttonText}>Try again</Text>
              </Pressable>
              {mode === 'sent' ? (
                <Text role="alert" style={{ color: bodyColor }}>
                  Bug report sent
                </Text>
              ) : (
                <Pressable
                  testID="root-report-bug"
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.link, pressed && styles.buttonPressed]}
                  onPress={() => setMode('writing')}
                >
                  <Text style={{ color: titleColor }}>Report a bug</Text>
                </Pressable>
              )}
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  input: {
    fontSize: 16,
    borderWidth: 1,
    borderRadius: 8,
    minHeight: 44,
    padding: 10,
    width: '100%',
  },
  link: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  container: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 48,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  heading: {
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 8,
  },
  button: {
    backgroundColor: '#2563EB',
    borderRadius: 12,
    minHeight: 48,
    minWidth: 160,
    paddingHorizontal: 24,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPressed: {
    opacity: 0.85,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
})

export default RootErrorBoundary
