import React from 'react'
import { Image } from 'react-native'
import { YStack } from 'tamagui'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import { skinToneHexes } from '../../../lib/exerciseFigure/skinTone'
import { EXERCISE_PICTURES } from '../../../lib/exercisePictures'
import { stripCell, stripSize } from '../../../lib/exercisePictureStrip'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import type { Scheme } from '../../../lib/sportTokens'
import { useActiveSkinTone } from '../../../hooks/useFigureSkinTone'
import { ReplayExcludedSurface } from '../../ReplayExcludedSurface'
import { hexWithAlpha, useSystemRoles } from '../../system'

/** The picture beside an exercise in a list, points. */
export const ROW_PICTURE = 46
/** Just enough to hold a picture that is cut off at its edge. */
const TILE_OPACITY = 0.06

/**
 * The athlete doing one exercise, still, in their own skin tone. Decorative: the name beside it
 * says it. An exercise without a picture keeps the empty tile, so the names stay in line, and
 * never borrows another's. `bun scripts/exercise-art/build.ts` draws them.
 */
export function ExercisePicture({
  slug,
  athlete = 'standard',
  scheme,
  size = ROW_PICTURE,
  testID,
}: {
  slug: string | undefined
  /** `athleteForGender` of the athlete's gender. It goes to the picture and nowhere else. */
  athlete?: Athlete
  scheme: Scheme
  size?: number
  testID?: string
}) {
  const roles = useSystemRoles()
  const [, skin] = skinToneHexes(useActiveSkinTone())
  const picture = slug && Object.hasOwn(EXERCISE_PICTURES, slug) ? EXERCISE_PICTURES[slug] : null
  return (
    <YStack
      width={size}
      height={size}
      shrink={0}
      rounded={RADIUS_ROLES.control}
      overflow="hidden"
      bg={hexWithAlpha(roles.words, TILE_OPACITY)}
      pointerEvents="none"
      aria-hidden
      testID={testID}
    >
      {picture ? (
        // The picture is drawn from the athlete's gender, so a replay never shows it
        <ReplayExcludedSurface style={{ width: size, height: size }}>
          {(['skin', scheme] as const).map((layer) => {
            const { left, top } = stripCell(athlete, layer, size)
            return (
              <Image
                key={layer}
                source={picture}
                style={[
                  { position: 'absolute', left: -left, top: -top },
                  stripSize(size),
                  layer === 'skin' && { tintColor: skin },
                ]}
                resizeMode="stretch"
                // Android halves a downloaded image to save memory, which would blur it
                resizeMethod="scale"
                // Android fades images in unless told not to
                fadeDuration={0}
                accessible={false}
              />
            )
          })}
        </ReplayExcludedSurface>
      ) : null}
    </YStack>
  )
}
