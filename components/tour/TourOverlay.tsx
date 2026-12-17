import { useEffect, useRef } from 'react'
import {
  AccessibilityInfo,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type HostInstance,
} from 'react-native'
import { XStack, YStack } from 'tamagui'
import { BugAction } from '../feedback/BugAction'
import { useSportScheme } from '../../hooks/useSportScheme'
import { DEFAULT_SPORT } from '../../lib/sportTokens'
import {
  ActionButton,
  Body,
  DIVIDER_OPACITY,
  Overline,
  SCRIM_OPACITY,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  systemRoles,
} from '../system'
import type { locate, Screen } from './placement'
import type { Step } from './targets'

interface Props {
  step: Step
  hint: string
  placement: ReturnType<typeof locate>
  screen: Screen
  onBack?: () => void
  onReport: () => void
  onSkip: () => void
  onNext: () => void
  last: boolean
}

export function TourOverlay({
  step,
  hint,
  placement,
  screen,
  onBack,
  onReport,
  onSkip,
  onNext,
  last,
}: Props) {
  const scheme = useSportScheme()
  const roles = systemRoles(DEFAULT_SPORT, scheme)
  const shade = hexWithAlpha(roles.scrimColor, SCRIM_OPACITY)
  const message = useRef<HostInstance>(null)
  const { insets, width } = screen
  const title = { today: 'Today', program: 'Program', history: 'History', profile: 'Profile' }[
    step.tab
  ]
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
              <View style={{ height: target.height, flexDirection: 'row' }}>
                <View style={{ width: target.left, backgroundColor: shade }} />
                <View style={{ width: target.width }} testID={`tour-highlight-${step.id}`} />
                <View style={{ flex: 1, backgroundColor: shade }} />
              </View>
              <View style={{ flex: 1, backgroundColor: shade }} />
            </View>
          ) : null}
          <View
            style={{
              position: 'absolute',
              left: insets.left + 12,
              right: insets.right + 12,
              alignItems: 'center',
              ...(placement?.position ?? { bottom: insets.bottom + 12 }),
            }}
          >
            <YStack
              width="100%"
              maxW={420}
              maxH={placement?.position.maxHeight}
              bg={roles.instrumentBackground}
              rounded="$5"
              borderWidth={1}
              borderColor={hexWithAlpha(roles.words, DIVIDER_OPACITY)}
              px="$4"
              py="$3"
              gap="$2"
            >
              {placement ? (
                <ScrollView key={step.id} style={{ flexShrink: 1, flexGrow: 0 }}>
                  <View
                    ref={message}
                    accessible
                    accessibilityRole="text"
                    accessibilityLabel={`${title}. ${hint}`}
                    {...(Platform.OS === 'web' ? { tabIndex: 0 } : null)}
                  >
                    <Overline>{title}</Overline>
                    <Body mt="$1" testID={`tour-hint-${step.id}`}>
                      {hint}
                    </Body>
                  </View>
                </ScrollView>
              ) : null}
              <XStack items="center" gap="$3" flexWrap="wrap">
                <TextAction label="Skip" testID="tour-skip" onPress={onSkip} />
                <BugAction testID="tour-report-bug" control="dialog" onOpen={onReport} />
                <YStack grow={1} />
                {placement && onBack ? (
                  <TextAction label="Back" testID="tour-back" onPress={onBack} />
                ) : null}
                {placement ? (
                  <YStack width={Math.min(100, width * 0.29)}>
                    <ActionButton
                      label={last ? 'Done' : 'Next'}
                      testID={last ? 'tour-done' : 'tour-next'}
                      onPress={onNext}
                    />
                  </YStack>
                ) : null}
              </XStack>
            </YStack>
          </View>
        </View>
      </SystemThemeProvider>
    </Modal>
  )
}
