import { Check } from '@tamagui/lucide-icons'
import { Pressable, View } from 'react-native'
import { XStack, YStack } from 'tamagui'
import type { Athlete } from '../../lib/exerciseFigure/athlete'
import {
  DEFAULT_SKIN_TONE,
  SKIN_TONES,
  skinToneHexes,
  skinToneLabel,
  type SkinTone,
} from '../../lib/exerciseFigure/skinTone'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { ExerciseDemoFigure } from '../exercise-figure/ExerciseDemoFigure'
import { SystemSheet, TextAction, spaceActivates } from '../system'
import { useSystemRoles } from '../system/tokens'

/** The pose the preview holds: the same one a workout shows for the squat. */
export const SKIN_TONE_PREVIEW_SLUG = 'bodyweight_squat'
const SWATCH = 44

interface SkinToneSheetProps {
  open: boolean
  value: SkinTone
  onChange: (next: SkinTone) => void
  onClose: () => void
  sport: Sport | string
  scheme: Scheme
  athlete?: Athlete
}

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
}: SkinToneSheetProps) {
  const roles = useSystemRoles({ sport, scheme })
  return (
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
        <View testID="settings-skin-tone-preview" importantForAccessibility="no-hide-descendants">
          <ExerciseDemoFigure
            slug={SKIN_TONE_PREVIEW_SLUG}
            sport={sport}
            scheme={scheme}
            athlete={athlete}
            skinTone={value}
            width={220}
            maxHeight={220}
            hideCanvasFromAccessibility
            fallback={null}
          />
        </View>
        <XStack
          gap="$3"
          justify="center"
          accessibilityRole="radiogroup"
          accessibilityLabel="Skin tone"
        >
          {SKIN_TONES.map((tone) => {
            const selected = tone === value
            const [shadow, light] = skinToneHexes(tone)
            return (
              <Pressable
                key={tone}
                testID={`settings-skin-tone-${tone}`}
                accessibilityRole="radio"
                accessibilityLabel={`${skinToneLabel(tone)} skin tone`}
                accessibilityState={{ checked: selected, selected }}
                onPress={() => onChange(tone)}
                {...spaceActivates(() => onChange(tone))}
                hitSlop={4}
                style={{
                  width: SWATCH + 8,
                  height: SWATCH + 8,
                  borderRadius: (SWATCH + 8) / 2,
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
                    <Check
                      size={20}
                      color={tone === 'd' || tone === 'e' ? '#ffffff' : '#14181f'}
                      testID={`settings-skin-tone-${tone}-check`}
                    />
                  ) : null}
                </View>
              </Pressable>
            )
          })}
        </XStack>
        {value !== DEFAULT_SKIN_TONE ? (
          <XStack justify="center">
            <TextAction
              label="Use default"
              accessibilityLabel={`Use default skin tone, ${skinToneLabel(DEFAULT_SKIN_TONE)}`}
              onPress={() => onChange(DEFAULT_SKIN_TONE)}
              testID="settings-skin-tone-reset"
            />
          </XStack>
        ) : null}
      </YStack>
    </SystemSheet>
  )
}
