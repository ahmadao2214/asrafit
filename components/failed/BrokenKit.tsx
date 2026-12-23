import { useCallback } from 'react'
import { StyleSheet } from 'react-native'
import {
  Canvas,
  Picture,
  Skia,
  createPicture,
  type SkCanvas,
  type SkPicture,
} from '@shopify/react-native-skia'
import { useSharedValue } from 'react-native-reanimated'
import { BOARD_INK } from '../../lib/boardInk'
import { drawBrokenKit, type KitMoment } from '../../lib/brokenKit'
import { chalkTooth, inkInChalk } from '../boardInk/skiaInk'
import { skiaPen } from '../boardInk/skiaPen'
import { UNDER_FLOOR, useKitFrames, type BrokenKitProps } from './brokenKitProps'

const blank = createPicture(() => {})

/**
 * The sport's kit, broken, drawn on the board. Nothing else is going on in
 * JavaScript on a failed screen, so its frames are drawn there. The browser's
 * is BrokenKit.web.tsx.
 */
export function BrokenKit({ sport, scheme, width, height, ground, fixing, still }: BrokenKitProps) {
  // The UI thread may still hold an earlier picture, so none is disposed here
  const picture = useSharedValue<SkPicture>(blank)
  const draw = useCallback(
    (moment: KitMoment) => {
      const board = { width, floor: height - UNDER_FLOOR, colors: BOARD_INK[scheme], ground }
      const paint = (canvas: SkCanvas, extra: number) =>
        drawBrokenKit(skiaPen(canvas, { scheme, detail: 1, extra }), sport, board, moment)
      picture.set(
        createPicture(
          (canvas) => {
            if (scheme === 'whiteboard') paint(canvas, 0)
            else inkInChalk(canvas, Skia.XYWHRect(0, 0, width, height), chalkTooth(1), 1, paint)
          },
          { width, height }
        )
      )
    },
    [sport, scheme, width, height, ground, picture]
  )
  useKitFrames(draw, { fixing, still })
  return (
    <Canvas
      testID="broken-kit"
      style={[StyleSheet.absoluteFill, { width, height }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Picture picture={picture} />
    </Canvas>
  )
}
