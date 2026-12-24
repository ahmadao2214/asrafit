/**
 * A Jest stand-in for `@shopify/react-native-skia`: the native Skia binaries
 * don't load in Node. `Canvas` renders a plain View; drawing calls do nothing.
 *
 * Like the real binary, a recorder must begin before it finishes: Skia
 * dereferences a null record otherwise and crashes the app on mount.
 */
import React from 'react'
import { View, type ViewProps } from 'react-native'

const noop = () => {}
let recordingCalls = false
const canvasCalls: string[] = []
/**
 * Record the names of the drawing calls every canvas receives (off by default).
 */
export function recordMockCanvasCalls(on: boolean) {
  recordingCalls = on
  canvasCalls.length = 0
}
/** The drawing calls recorded since `recordMockCanvasCalls(true)` or the last clear. */
export const mockCanvasCalls = () => canvasCalls
export function clearMockCanvasCalls() {
  canvasCalls.length = 0
}
const canvas = new Proxy(
  {},
  {
    get:
      (_t, key) =>
      () => {
        if (recordingCalls) canvasCalls.push(String(key))
      },
  }
)
const paint: object = new Proxy({}, { get: () => noop })
const picture = { __picture: true, dispose: noop }
const builder: Record<string, unknown> = new Proxy(
  {},
  { get: (_t, key) => (key === 'build' ? () => ({}) : () => builder) }
)
const matrix: Record<string, unknown> = new Proxy({}, { get: () => () => matrix })

export const Skia = {
  Color: (value: string) => value,
  Paint: () => paint,
  XYWHRect: (x: number, y: number, width: number, height: number) => ({ x, y, width, height }),
  RRectXY: (rect: object, rx: number, ry: number) => ({ rect, rx, ry }),
  PictureRecorder: () => {
    let began = false
    return {
      beginRecording: (_bounds?: unknown) => {
        began = true
        return canvas
      },
      finishRecordingAsPicture: () => {
        if (!began)
          throw new Error('finishRecordingAsPicture() before beginRecording(): crashes Skia')
        return picture
      },
    }
  },
  Surface: {
    // As on a device with no Skia surface
    Make: () => null,
    MakeOffscreen: () => null,
  },
  Matrix: () => matrix,
  PathBuilder: { Make: () => builder },
  Path: { MakeFromSVGString: (d: string) => ({ d }) },
  PathEffect: { MakeDash: (intervals: number[], phase: number) => ({ intervals, phase }) },
  RuntimeEffect: { Make: () => ({ makeShader: () => ({}) }) },
  Font: () => ({ measureText: () => ({ x: 0, y: 0, width: 0, height: 0 }) }),
  Shader: { MakeRadialGradient: noop, MakeLinearGradient: noop },
  MaskFilter: { MakeBlur: noop },
}

export function createPicture(
  draw: (c: typeof canvas) => void,
  rect?: { width: number; height: number }
) {
  const recorder = Skia.PictureRecorder()
  const c = recorder.beginRecording(Skia.XYWHRect(0, 0, rect?.width ?? 1, rect?.height ?? 1))
  draw(c)
  return recorder.finishRecordingAsPicture()
}
export const useFont = () => null

export function Canvas({
  children: _children,
  ...props
}: ViewProps & { children?: React.ReactNode }) {
  return <View {...props} testID={props.testID ?? 'skia-canvas'} />
}
export const Picture = () => null

export enum PointMode {
  Points = 0,
  Lines = 1,
  Polygon = 2,
}
export enum StrokeCap {
  Butt = 0,
  Round = 1,
  Square = 2,
}
export enum PaintStyle {
  Fill = 0,
  Stroke = 1,
}
export enum BlurStyle {
  Normal = 0,
  Solid = 1,
  Outer = 2,
  Inner = 3,
}
export enum TileMode {
  Clamp = 0,
  Repeat = 1,
  Mirror = 2,
  Decal = 3,
}
export enum ColorType {
  RGBA_8888 = 4,
}
export enum AlphaType {
  Unpremul = 3,
}
export enum FontWeight {
  Normal = 400,
  Bold = 700,
}
export enum FontSlant {
  Upright = 0,
  Italic = 1,
  Oblique = 2,
}
export enum StrokeJoin {
  Miter = 0,
  Round = 1,
  Bevel = 2,
}
export enum FilterMode {
  Nearest = 0,
  Linear = 1,
}
export enum MipmapMode {
  None = 0,
  Nearest = 1,
  Linear = 2,
}
export enum FillType {
  Winding = 0,
  EvenOdd = 1,
}
export enum ClipOp {
  Difference = 0,
  Intersect = 1,
}
export enum BlendMode {
  Clear = 0,
  Src = 1,
  Dst = 2,
  SrcOver = 3,
  DstOver = 4,
  SrcIn = 5,
  DstIn = 6,
  SrcOut = 7,
  DstOut = 8,
}
