import { useLayoutEffect } from 'react'
import { StyleSheet } from 'react-native'
import { Canvas, Picture, createPicture, type SkPicture } from '@shopify/react-native-skia'
import { useSharedValue } from 'react-native-reanimated'
import { skiaPen } from '../boardInk/skiaPen'
import type { PenCanvasProps } from './penCanvasProps'

const blank = createPicture(() => {})

/** Flat shapes in Skia, over its parent. The browser's is PenCanvas.web.tsx. */
export function PenCanvas({ width, height, drawRef }: PenCanvasProps) {
  // The UI thread may still hold an earlier picture, so none is disposed here
  const picture = useSharedValue<SkPicture>(blank)
  useLayoutEffect(() => {
    drawRef.current = (paint) =>
      picture.set(
        createPicture(
          (canvas) => paint(skiaPen(canvas, { scheme: 'chalkboard', detail: 1, extra: 0 })),
          { width, height }
        )
      )
    return () => {
      drawRef.current = null
    }
  }, [drawRef, picture, width, height])
  return (
    <Canvas style={[StyleSheet.absoluteFill, { width, height }]} pointerEvents="none">
      <Picture picture={picture} />
    </Canvas>
  )
}
