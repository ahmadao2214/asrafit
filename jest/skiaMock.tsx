/**
 * A Jest stand-in for `@shopify/react-native-skia`: the native Skia binaries
 * don't load in Node. `Canvas` renders a plain View; drawing calls do nothing;
 * `useTypeface` stays null, so a board never starts its simulation in a test.
 */
import React from 'react'
import { View, type ViewProps } from 'react-native'

const noop = () => {}
const canvas = new Proxy({}, { get: () => noop })
const paint = new Proxy({}, { get: () => noop })
const picture = { __picture: true }
const builder: Record<string, unknown> = new Proxy(
  {},
  { get: (_t, key) => (key === 'build' ? () => ({}) : () => builder) }
)

export const Skia = {
  Color: (value: string) => value,
  Paint: () => paint,
  XYWHRect: (x: number, y: number, width: number, height: number) => ({ x, y, width, height }),
  PictureRecorder: () => ({
    beginRecording: () => canvas,
    finishRecordingAsPicture: () => picture,
  }),
  Surface: { Make: () => null, MakeOffscreen: () => null },
  PathBuilder: { Make: () => builder },
  Font: () => ({ measureText: () => ({ x: 0, y: 0, width: 0, height: 0 }) }),
  Shader: { MakeRadialGradient: noop, MakeLinearGradient: noop },
  MaskFilter: { MakeBlur: noop },
}

export const useTypeface = () => null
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
