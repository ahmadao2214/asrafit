import { Check } from '@tamagui/lucide-icons'
import { useEffect, useRef } from 'react'
import { AccessibilityInfo, Platform, Pressable, Text, View } from 'react-native'
import { XStack, YStack } from 'tamagui'
import type { Athlete } from '../../lib/exerciseFigure/athlete'
import {
  DEFAULT_SKIN_TONE,
  SKIN_TONES,
  skinToneForKey,
  skinToneHexes,
  skinToneLabel,
  type SkinTone,
} from '../../lib/exerciseFigure/skinTone'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { ExerciseDemoFigure } from '../exercise-figure/ExerciseDemoFigure'
import { Body, Supporting, SystemSheet, TextAction } from '../system'
import { useSystemRoles } from '../system/tokens'

/** Compare tones with the athlete standing at the start of the squat. */
export const SKIN_TONE_PREVIEW_SLUG = 'bodyweight_squat'
// 40 pt of color inside a 2 pt ring: a 48 pt target. Five with 8 pt gaps take 272 pt, which
// fits a 320 pt screen inside the sheet's 16 pt padding.
const SWATCH = 40
const TARGET = SWATCH + 8

interface SkinToneSheetProps {
  open: boolean
  value: SkinTone
  onChange: (next: SkinTone) => void
  onClose: () => void
  sport: Sport | string
  scheme: Scheme
  athlete?: Athlete
  /** The last choice was shown but couldn't be kept on this device. */
  saveFailed?: boolean
}

/** Where the live figure can't draw (Expo Go, a browser without WebGPU): the tone, plainly. */
function PreviewUnavailable({
  tone,
  sport,
  scheme,
}: {
  tone: SkinTone
  sport: Sport | string
  scheme: Scheme
}) {
  const [shadow, light] = skinToneHexes(tone)
  return (
    <YStack items="center" gap="$2" testID="settings-skin-tone-preview-fallback">
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        testID={`settings-skin-tone-preview-fallback-${tone}`}
        style={{
          width: 96,
          height: 96,
          borderRadius: 48,
          overflow: 'hidden',
          backgroundColor: light,
        }}
      >
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: 48,
            backgroundColor: shadow,
          }}
        />
      </View>
      <Supporting sport={sport} scheme={scheme} text="center">
        Live preview isn't available on this device.
      </Supporting>
    </YStack>
  )
}

export const SKIN_TONE_SAVE_ERROR =
  "Couldn't save this on your device. It shows until the app closes. Tap a tone to try again."

/** Said when a choice made after the sheet closed couldn't be kept. */
export const SKIN_TONE_NOT_KEPT = "Skin tone couldn't be saved on this device."

/**
 * Settings → Exercise figure → Skin tone. A tap applies at once and the preview redraws the
 * athlete in the same pose, kit and board lighting a workout uses. B is the default and one
 * tap away ("Use default").
 */
export function SkinToneSheet({
  open,
  value,
  onChange,
  onClose,
  sport,
  scheme,
  athlete,
  saveFailed = false,
}: SkinToneSheetProps) {
  const roles = useSystemRoles({ sport, scheme })
  // Say a failure once, when it happens; never again on a remount or on reopening. While
  // open, the sheet's message is a live region (Android, web) and iOS, which has none, is
  // told here. While closed, the Settings row carries the note and nothing announces it, so
  // the native screen readers are told here too.
  const failedBefore = useRef(saveFailed)
  useEffect(() => {
    const appeared = saveFailed && !failedBefore.current
    failedBefore.current = saveFailed
    if (!appeared || Platform.OS === 'web') return
    if (open && Platform.OS !== 'ios') return
    AccessibilityInfo.announceForAccessibility(open ? SKIN_TONE_SAVE_ERROR : SKIN_TONE_NOT_KEPT)
  }, [saveFailed, open])
  const swatches = useRef(new Map<SkinTone, { focus?: () => void } | null>())
  // Web: one tab stop for the group (the chosen tone); arrows move the choice and focus with it
  const radioKeys = (tone: SkinTone) =>
    Platform.OS === 'web'
      ? ({
          tabIndex: tone === value ? 0 : -1,
          onKeyDown: (event: { key: string; repeat?: boolean; preventDefault: () => void }) => {
            if (event.key === ' ' || event.key === 'Spacebar') {
              event.preventDefault()
              if (!event.repeat) onChange(tone)
              return
            }
            const next = skinToneForKey(tone, event.key)
            if (next === null) return
            event.preventDefault()
            onChange(next)
            swatches.current.get(next)?.focus?.()
          },
        } as Record<string, unknown>)
      : null
  // The sheet is a portal. Keep the web live region in the currently accessible view.
  const status =
    Platform.OS === 'web' ? (
      <Text
        testID="settings-skin-tone-status"
        aria-live="polite"
        style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 }}
      >
        {saveFailed ? (open ? SKIN_TONE_SAVE_ERROR : SKIN_TONE_NOT_KEPT) : ''}
      </Text>
    ) : null
  const sheet = (
    <SystemSheet
      sport={sport}
      scheme={scheme}
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title="Skin tone"
      snapPoints={[72]}
      testID="settings-skin-tone-sheet"
      headerAction={<TextAction label="Done" onPress={onClose} testID="settings-skin-tone-done" />}
    >
      <YStack gap="$4">
        {open ? status : null}
        <View testID="settings-skin-tone-preview">
          <ExerciseDemoFigure
            slug={SKIN_TONE_PREVIEW_SLUG}
            sport={sport}
            scheme={scheme}
            athlete={athlete}
            skinTone={value}
            holdOpeningPose
            width={220}
            maxHeight={220}
            hideCanvasFromAccessibility
            fallback={<PreviewUnavailable tone={value} sport={sport} scheme={scheme} />}
          />
        </View>
        <XStack
          gap="$2"
          justify="center"
          role="radiogroup"
          accessibilityRole="radiogroup"
          accessibilityLabel="Skin tone"
        >
          {SKIN_TONES.map((tone) => {
            const selected = tone === value
            const [shadow, light] = skinToneHexes(tone)
            return (
              <Pressable
                key={tone}
                ref={(node) => {
                  swatches.current.set(tone, node as unknown as { focus?: () => void } | null)
                }}
                testID={`settings-skin-tone-${tone}`}
                role="radio"
                accessibilityRole="radio"
                accessibilityLabel={`${skinToneLabel(tone)} skin tone`}
                accessibilityState={{ checked: selected, selected }}
                aria-checked={selected}
                onPress={() => onChange(tone)}
                {...radioKeys(tone)}
                hitSlop={4}
                style={{
                  width: TARGET,
                  height: TARGET,
                  borderRadius: TARGET / 2,
                  // the selection ring and check mark both work without color
                  borderWidth: 2,
                  borderColor: selected ? String(roles.words) : 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <View
                  style={{
                    width: SWATCH,
                    height: SWATCH,
                    borderRadius: SWATCH / 2,
                    overflow: 'hidden',
                    backgroundColor: light,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <View
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: 0,
                      height: SWATCH / 2,
                      backgroundColor: shadow,
                    }}
                  />
                  {selected ? (
                    <View style={{ position: 'relative', zIndex: 1 }}>
                      <Check
                        size={20}
                        color={tone === 'd' || tone === 'e' ? '#ffffff' : '#14181f'}
                        testID={`settings-skin-tone-${tone}-check`}
                      />
                    </View>
                  ) : null}
                </View>
              </Pressable>
            )
          })}
        </XStack>
        {saveFailed ? (
          <Body
            sport={sport}
            scheme={scheme}
            text="center"
            accessibilityLiveRegion={Platform.OS === 'web' ? undefined : 'polite'}
            testID="settings-skin-tone-error"
          >
            {SKIN_TONE_SAVE_ERROR}
          </Body>
        ) : null}
        {value !== DEFAULT_SKIN_TONE ? (
          <XStack justify="center">
            <TextAction
              label="Use default"
              accessibilityLabel={`Use default skin tone, ${skinToneLabel(DEFAULT_SKIN_TONE)}`}
              onPress={() => {
                // the button goes away with the choice: on web, move focus to the tone it
                // chose first, so it isn't dropped on the page behind the sheet
                if (Platform.OS === 'web') swatches.current.get(DEFAULT_SKIN_TONE)?.focus?.()
                onChange(DEFAULT_SKIN_TONE)
              }}
              testID="settings-skin-tone-reset"
            />
          </XStack>
        ) : null}
      </YStack>
    </SystemSheet>
  )
  return (
    <>
      {sheet}
      {open ? null : status}
    </>
  )
}
