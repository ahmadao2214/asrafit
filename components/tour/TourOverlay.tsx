import { useEffect, useLayoutEffect, useRef } from 'react'
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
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
import { keepFocus } from './keepFocus'
import type { locate, Rect, Screen } from './placement'
import { steps, type Step } from './targets'

/** A tap outside the card this soon after it appears was meant for what was there before. */
export const IGNORE_OUTSIDE_TAP_MS = 600

interface Props {
  step: Step
  hint: string
  placement: ReturnType<typeof locate>
  screen: Screen
  onBack?: () => void
  index: number
  onSkip: () => void
  onTapOutside: () => void
  onNext: () => void
  last: boolean
}

// Mounted once per stop so following a moving target never repeats the entrance.
function Outline({ color, target }: { color: string; target?: Rect }) {
  const shown = useRef(false)
  const visible = !!target
  const reduced = useReducedMotion()
  const progress = useRef(new Animated.Value(reduced === false ? 0 : 1)).current
  useEffect(() => {
    if (!visible) return
    if (shown.current || reduced !== false) {
      shown.current = true
      progress.setValue(1)
      return
    }
    shown.current = true
    const settle = Animated.timing(progress, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    })
    settle.start()
    return () => settle.stop()
  }, [progress, reduced, visible])

  if (!target) return null

  return (
    <Animated.View
      aria-hidden
      pointerEvents="none"
      testID="tour-outline"
      style={{
        position: 'absolute',
        left: target.left - 3,
        top: target.top - 3,
        width: target.width + 6,
        height: target.height + 6,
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
  onTapOutside,
  onNext,
  last,
}: Props) {
  const scheme = useSportScheme()
  const reduced = useReducedMotion()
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

  const shownAt = useRef(0)
  useLayoutEffect(() => {
    if (visible) shownAt.current = performance.now()
  }, [visible, step.id])
  const closes = useRef(false)

  // The transparent opening is visual only. The modal still owns all touches,
  // keyboard focus and Escape, even while we wait for the next tab to lay out.
  // With a card up, a tap anywhere outside it closes the tour, the opening included.
  const target = placement?.target
  const face = roles.buttonFace
  const ink = roles.buttonLabel
  const secondary = hexWithAlpha(ink, 0.74)
  return (
    <Modal
      transparent
      // Once, as the tour opens: the stops change inside this one modal
      animationType={reduced === false ? 'fade' : 'none'}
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
            <Pressable
              testID="tour-outside"
              style={[StyleSheet.absoluteFill, Platform.OS === 'web' && { cursor: 'auto' }]}
              // Skip does the same for a screen reader or a keyboard
              accessible={false}
              aria-hidden
              focusable={false}
              tabIndex={-1}
              // An ignored tap must not leave Enter pointing at this layer
              {...keepFocus}
              // When the tap began decides, so a slow second tap on Next is ignored too
              onPressIn={() => {
                closes.current = performance.now() - shownAt.current >= IGNORE_OUTSIDE_TAP_MS
              }}
              onPress={() => {
                if (closes.current) onTapOutside()
              }}
            >
              <View style={{ height: target.top, backgroundColor: shade }} />
              <View style={{ height: target.height, flexDirection: 'row' }}>
                <View style={{ width: target.left, backgroundColor: shade }} />
                <View style={{ width: target.width }} testID={`tour-highlight-${step.id}`} />
                <View style={{ flex: 1, backgroundColor: shade }} />
              </View>
              <View style={{ flex: 1, backgroundColor: shade }} />
            </Pressable>
          ) : null}
          <Outline key={step.id} color={roles.marker} target={target} />
          {placement ? (
            <View
              // As wide as the screen: only the card in it takes touches
              pointerEvents="box-none"
              testID="tour-card-row"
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
                testID="tour-card"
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
                          width: i === index ? 22 : 12,
                          borderRadius: 2,
                          backgroundColor: i <= index ? ink : hexWithAlpha(ink, 0.56),
                        }}
                      />
                    ))}
                  </XStack>
                  <View
                    ref={message}
                    accessible
                    accessibilityRole="text"
                    accessibilityLabel={`${title}. ${hint}`}
                    // Focused so a screen reader starts here. It does nothing when
                    // pressed, so it wears no ring; Skip, Back and Next keep theirs.
                    {...(Platform.OS === 'web'
                      ? { tabIndex: 0, style: { outlineStyle: 'none' } as object }
                      : null)}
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
          ) : (
            <YStack
              position="absolute"
              t={insets.top + 8}
              r={insets.right + 16}
              bg={face}
              rounded={22}
              px={16}
            >
              <TextAction label="Skip" color={ink} testID="tour-skip" onPress={onSkip} />
            </YStack>
          )}
        </View>
      </SystemThemeProvider>
    </Modal>
  )
}
