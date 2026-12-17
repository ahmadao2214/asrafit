import { useEffect, useRef } from 'react'
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type HostInstance,
} from 'react-native'
import { XStack, YStack } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { useSportScheme } from '../../hooks/useSportScheme'
import { DEFAULT_SPORT } from '../../lib/sportTokens'
import {
  Body,
  SCRIM_OPACITY,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  systemRoles,
} from '../system'
import type { locate, Screen } from './placement'
import { steps, type Step } from './targets'

interface Props {
  step: Step
  hint: string
  placement: ReturnType<typeof locate>
  screen: Screen
  onBack?: () => void
  index: number
  onSkip: () => void
  onNext: () => void
  last: boolean
}

// Mounted once per stop so following a moving target never repeats the entrance.
function Outline({ color }: { color: string }) {
  const reduced = useReducedMotion()
  const progress = useRef(new Animated.Value(reduced === false ? 0 : 1)).current
  useEffect(() => {
    if (reduced !== false) {
      progress.setValue(1)
      return
    }
    const settle = Animated.timing(progress, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    })
    settle.start()
    return () => settle.stop()
  }, [progress, reduced])

  return (
    <Animated.View
      testID="tour-outline"
      style={{
        position: 'absolute',
        inset: -3,
        borderWidth: 2,
        borderRadius: 12,
        borderColor: color,
        opacity: progress,
        transform: [
          { scaleX: progress.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1] }) },
          { scaleY: progress.interpolate({ inputRange: [0, 1], outputRange: [1.18, 1] }) },
        ],
      }}
    />
  )
}

export function TourOverlay({
  step,
  hint,
  placement,
  screen,
  onBack,
  index,
  onSkip,
  onNext,
  last,
}: Props) {
  const scheme = useSportScheme()
  const roles = systemRoles(DEFAULT_SPORT, scheme)
  const shade = hexWithAlpha(roles.scrimColor, SCRIM_OPACITY)
  const message = useRef<HostInstance>(null)
  const { insets } = screen
  const progress = `${index + 1} of ${steps.length}`
  const title = `${progress}. ${step.title}`
  const visible = !!placement
  useEffect(() => {
    if (!visible) return
    const frame = requestAnimationFrame(() => {
      if (Platform.OS === 'web') message.current?.focus()
      else AccessibilityInfo.announceForAccessibility(`${title}. ${hint}`)
    })
    return () => cancelAnimationFrame(frame)
  }, [visible, title, hint])

  // The transparent opening is visual only. The modal still owns all touches,
  // keyboard focus and Escape, even while we wait for the next tab to lay out.
  const target = placement?.target
  const face = roles.buttonFace
  const ink = roles.buttonLabel
  const secondary = hexWithAlpha(ink, 0.74)
  return (
    <Modal
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onSkip}
    >
      <SystemThemeProvider scheme={scheme} sport={DEFAULT_SPORT}>
        <View
          style={StyleSheet.absoluteFill}
          accessibilityViewIsModal
          onAccessibilityEscape={onSkip}
        >
          {target ? (
            <View style={StyleSheet.absoluteFill} accessible={false} aria-hidden>
              <View style={{ height: target.top, backgroundColor: shade }} />
              <View style={{ height: target.height, flexDirection: 'row', zIndex: 1 }}>
                <View style={{ width: target.left, backgroundColor: shade }} />
                <View
                  style={{ width: target.width, zIndex: 1 }}
                  testID={`tour-highlight-${step.id}`}
                >
                  <Outline key={step.id} color={roles.marker} />
                </View>
                <View style={{ flex: 1, backgroundColor: shade }} />
              </View>
              <View style={{ flex: 1, backgroundColor: shade }} />
            </View>
          ) : null}
          {placement ? (
            <View
              style={{
                position: 'absolute',
                left: insets.left + 12,
                right: insets.right + 12,
                alignItems: 'center',
                ...placement.position,
              }}
            >
              <YStack
                width="100%"
                maxW={296}
                maxH={placement.position.maxHeight}
                bg={face}
                rounded={16}
              >
                <View
                  aria-hidden
                  style={{
                    position: 'absolute',
                    alignSelf: 'center',
                    width: 12,
                    height: 12,
                    transform: [{ rotate: '45deg' }],
                    backgroundColor: face,
                    ...(placement.position.top != null ? { top: -5 } : { bottom: -5 }),
                  }}
                />
                <ScrollView
                  key={step.id}
                  style={{ flexGrow: 0 }}
                  contentContainerStyle={{
                    paddingHorizontal: 16,
                    paddingTop: 14,
                    paddingBottom: 4,
                  }}
                >
                  <XStack gap={4} mb={8} aria-hidden>
                    {steps.map((stop, i) => (
                      <View
                        key={stop.id}
                        style={{
                          height: 3,
                          width: 14,
                          borderRadius: 2,
                          backgroundColor: i <= index ? ink : hexWithAlpha(ink, 0.18),
                        }}
                      />
                    ))}
                  </XStack>
                  <View
                    ref={message}
                    accessible
                    accessibilityRole="text"
                    accessibilityLabel={`${title}. ${hint}`}
                    {...(Platform.OS === 'web' ? { tabIndex: 0 } : null)}
                  >
                    <Body fontWeight="600" color={ink} testID={`tour-hint-${step.id}`}>
                      {hint}
                    </Body>
                  </View>
                  <XStack mt={2} items="center" gap={18} flexWrap="wrap">
                    <TextAction
                      label="Skip"
                      color={secondary}
                      testID="tour-skip"
                      onPress={onSkip}
                    />
                    <View style={{ flexGrow: 1 }} />
                    {onBack ? (
                      <TextAction
                        label="Back"
                        color={secondary}
                        testID="tour-back"
                        onPress={onBack}
                      />
                    ) : null}
                    <TextAction
                      label={step.action}
                      color={ink}
                      testID={last ? 'tour-done' : 'tour-next'}
                      onPress={onNext}
                    />
                  </XStack>
                </ScrollView>
              </YStack>
            </View>
          ) : null}
        </View>
      </SystemThemeProvider>
    </Modal>
  )
}
