import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Dimensions,
  PixelRatio,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeTouchEvent,
} from 'react-native'
import * as Haptics from 'expo-haptics'
import {
  BlendMode,
  Canvas,
  ClipOp,
  FilterMode,
  MipmapMode,
  PaintStyle,
  Picture,
  PointMode,
  Skia,
  StrokeCap,
  StrokeJoin,
  TileMode,
  createPicture,
  type SkCanvas,
  type SkFont,
  type SkImage,
  type SkPicture,
  type SkPoint,
  type SkTypeface,
} from '@shopify/react-native-skia'
import Animated, {
  useAnimatedStyle,
  useReducedMotion as useStartupReducedMotion,
  useSharedValue,
} from 'react-native-reanimated'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import type { FinishClapCard } from '../../lib/workoutScreens'
import {
  ENAMEL,
  EYEBROW_BASELINE,
  EYEBROW_SPACING,
  FLIP_PERSPECTIVE,
  LANDING_MS,
  REVEAL_RADIUS,
  SEAL_OVERLAP,
  SEAL_SEED,
  UNIT_BASELINE,
  UNIT_SPACING,
  createCoachSeal,
  createSealFrameLoop,
  eraserSweeps,
  heroLayout,
  labelLayout,
  lcg,
  odometerColumns,
  radialTicks,
  sealCutouts,
  sealEdgeGrains,
  sealRing,
  sealScale,
  slateTooth,
  smudgeRing,
  understrokeLength,
  understrokePoints,
  washGeometry,
  type CoachSeal,
  type CoachSealState,
  type HeroLayout,
  type LabelLayout,
  type Measure,
  type Point,
  type Speck,
} from '../../lib/coachSealEngine'
import { BODY_TTF, DISPLAY_TTF, useBoardFace, type BoardFonts } from './boardFaces'
import {
  CHALK_CLAP_HEIGHT,
  chalkClapPalette,
  deckKey,
  remapIndex,
  rgba,
  useActiveCard,
  type ChalkClapBoardProps,
  type ChalkClapPalette,
} from './chalkClapShared'

const TURN = Math.PI * 2
const color = (css: string) => Skia.Color(css)

/**
 * Release a JS-only offscreen surface now rather than at garbage collection
 * (mocks have no dispose). Never a picture handed to the UI thread, nor an
 * image a picture draws: the UI runtime may still hold them.
 */
const dispose = (object: { dispose?: () => void } | null | undefined) => object?.dispose?.()

/** RN's frame callback (its timestamp is `performance.now()`, like the browser's). */
const nativeFrames = {
  request: (callback: (timestamp: number) => void) => requestAnimationFrame(callback),
  cancel: (handle: number) => cancelAnimationFrame(handle),
}

/** A blank picture for the first frame. A recorder must begin before it finishes. */
const emptyPicture = () => createPicture(() => {}, { width: 1, height: 1 })

type Fit = ReturnType<typeof sealScale>

/** The three textures a board draws from, made once per size and palette. */
interface Textures {
  field: SkImage | null
  seal: SkImage | null
  closure: SkImage | null
}

/** One card, laid out inside the seal. */
interface SealCard {
  hero: string
  heroLayout: HeroLayout
  eyebrow: LabelLayout
  unit: LabelLayout
  understroke: number
}

function strokePoints(
  c: SkCanvas,
  points: readonly Point[],
  css: string,
  width: number,
  alpha: number
) {
  if (points.length < 2 || alpha <= 0) return
  const paint = Skia.Paint()
  paint.setAntiAlias(true)
  paint.setStyle(PaintStyle.Stroke)
  paint.setStrokeCap(StrokeCap.Round)
  paint.setStrokeJoin(StrokeJoin.Round)
  paint.setStrokeWidth(width)
  paint.setColor(color(rgba(css, Math.min(1, alpha))))
  const path = Skia.PathBuilder.Make()
    .addPoly(
      points.map(([x, y]) => ({ x, y })),
      false
    )
    .build()
  c.drawPath(path, paint)
}

/** Specks in batches: one draw per colour, alpha step and size. */
function drawSpecks(
  c: SkCanvas,
  specks: readonly Speck[],
  pick: (speck: Speck) => string,
  blend?: BlendMode
) {
  const groups = new Map<string, { css: string; alpha: number; size: number; pts: SkPoint[] }>()
  for (const speck of specks) {
    const alpha =
      speck.alpha < 0.1 ? Math.round(speck.alpha * 200) / 200 : Math.round(speck.alpha * 50) / 50
    if (alpha <= 0) continue
    const size = speck.w + speck.h > 1.1 ? 0.8 : 0.5
    const css = pick(speck)
    const key = `${css}|${alpha}|${size}`
    let group = groups.get(key)
    if (!group) {
      group = { css, alpha, size, pts: [] }
      groups.set(key, group)
    }
    group.pts.push({ x: speck.x + speck.w / 2, y: speck.y + speck.h / 2 })
  }
  const paint = Skia.Paint()
  paint.setStrokeCap(StrokeCap.Square)
  if (blend !== undefined) paint.setBlendMode(blend)
  for (const group of groups.values()) {
    paint.setStrokeWidth(group.size)
    paint.setColor(color(rgba(group.css, group.alpha)))
    c.drawPoints(PointMode.Points, group.pts, paint)
  }
}

/** An offscreen canvas in the seal's reference space, at the screen's density. */
function offscreen(W: number, H: number, fit: Fit) {
  const density = Math.min(3, PixelRatio.get())
  const surface = Skia.Surface.Make(Math.round(W * density), Math.round(H * density))
  if (!surface) return null
  const c = surface.getCanvas()
  c.scale(density, density)
  const toReference = () => {
    c.translate(fit.cx, fit.cy)
    c.scale(fit.scale, fit.scale)
  }
  return { surface, c, toReference }
}

function snapshot(surface: ReturnType<typeof Skia.Surface.Make>): SkImage | null {
  if (!surface) return null
  surface.flush()
  const image = surface.makeImageSnapshot()
  // The surface is JS-only; the image may be drawn by a published picture and is kept
  dispose(surface)
  return image
}

/** One stretch of the seal: shadow, marker, and on chalk its tooth and grains. */
function drawSealLine(
  c: SkCanvas,
  length: number,
  closing: boolean,
  T: ChalkClapPalette,
  random: () => number
) {
  const samples = sealRing(length, closing, T.dark ? random : undefined)
  c.save()
  c.translate(-0.6, 1.05)
  strokePoints(c, samples, T.words, T.dark ? 5.3 : 4.4, T.dark ? 0.37 : 0.13)
  c.restore()
  strokePoints(c, samples, T.marker, T.dark ? 4.3 : 3.9, T.dark ? 0.96 : 0.84)
  if (!T.dark) return
  // Slate showing through the chalk, then grains either side of it
  drawSpecks(c, sealCutouts(samples, random), () => T.words, BlendMode.DstOut)
  drawSpecks(c, sealEdgeGrains(length, samples.length - 1, random), (speck) =>
    speck.chalk ? T.chalk : T.marker
  )
}

/** The board's ground and the seal's two strokes, as images. */
function makeTextures(W: number, H: number, T: ChalkClapPalette, fit: Fit): Textures {
  const random = lcg(SEAL_SEED)
  const { halfWidth, halfHeight } = fit
  const cover = Skia.XYWHRect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2)

  let field: SkImage | null = null
  const ground = offscreen(W, H, fit)
  if (ground) {
    const { c } = ground
    const fill = Skia.Paint()
    fill.setColor(color(T.surface))
    c.drawRect(Skia.XYWHRect(0, 0, W, H), fill)
    ground.toReference()
    if (!T.dark) {
      // Enamel: a diagonal sheen in instrumentBackground, never raw white
      const sheen = Skia.Paint()
      sheen.setShader(
        Skia.Shader.MakeLinearGradient(
          { x: ENAMEL.start[0], y: ENAMEL.start[1] },
          { x: ENAMEL.end[0], y: ENAMEL.end[1] },
          ENAMEL.stops.map((_, i) =>
            color(i === ENAMEL.sheenStop ? T.instrumentBackground : T.surface)
          ),
          [...ENAMEL.stops],
          TileMode.Clamp
        )
      )
      sheen.setAlphaf(ENAMEL.alpha)
      c.drawRect(cover, sheen)
    }
    const strand = Skia.Paint()
    strand.setAntiAlias(true)
    strand.setStyle(PaintStyle.Stroke)
    strand.setStrokeCap(StrokeCap.Round)
    for (const sweep of eraserSweeps(halfWidth, halfHeight, T.dark, random)) {
      c.save()
      c.translate(sweep.x, sweep.y)
      c.rotate((sweep.rotation * 180) / Math.PI, 0, 0)
      for (const s of sweep.strands) {
        strand.setStrokeWidth(s.width)
        strand.setColor(color(rgba(T.dark ? T.chalk : T.marker, s.alpha)))
        const path = Skia.PathBuilder.Make()
          .moveTo(s.from[0], s.from[1])
          .quadTo(s.control[0], s.control[1], s.to[0], s.to[1])
          .build()
        c.drawPath(path, strand)
      }
      c.restore()
    }
    if (T.dark) drawSpecks(c, slateTooth(halfWidth, halfHeight, random), () => T.chalk)
    field = snapshot(ground.surface)
  }

  let seal: SkImage | null = null
  const ring = offscreen(W, H, fit)
  if (ring) {
    ring.toReference()
    if (T.dark) {
      // A soft chalk smudge just inside the line
      for (let pass = 0; pass < 10; pass++)
        strokePoints(ring.c, smudgeRing(pass, random), T.chalk, 5.2, 0.014 * (1 - pass / 10))
    }
    drawSealLine(ring.c, TURN, false, T, random)
    seal = snapshot(ring.surface)
  }

  let closure: SkImage | null = null
  const end = offscreen(W, H, fit)
  if (end) {
    end.toReference()
    drawSealLine(end.c, SEAL_OVERLAP, true, T, random)
    closure = snapshot(end.surface)
  }
  return { field, seal, closure }
}

/** Advance widths (not ink bounds), so spaces and letter spacing read right. */
function advance(font: SkFont, text: string): number {
  if (typeof font.getGlyphIDs === 'function' && typeof font.getGlyphWidths === 'function') {
    const widths = font.getGlyphWidths(font.getGlyphIDs(text))
    if (Array.isArray(widths)) return widths.reduce((sum, w) => sum + w, 0)
  }
  return font.measureText(text)?.width ?? 0
}

/** A face's fonts by size and its letters' widths, kept for the board's life. */
function typesetter(face: SkTypeface) {
  const fonts = new Map<number, SkFont>()
  const widths = new Map<string, number>()
  const font = (size: number) => {
    let f = fonts.get(size)
    if (!f) {
      f = Skia.Font(face, size)
      fonts.set(size, f)
    }
    return f
  }
  const measure: Measure = (text, size) => {
    const key = `${size}|${text}`
    let w = widths.get(key)
    if (w === undefined) {
      w = advance(font(size), text)
      widths.set(key, w)
    }
    return w
  }
  return { font, measure }
}

type Typesetter = ReturnType<typeof typesetter>

function layoutCard(card: FinishClapCard, display: Typesetter, body: Typesetter): SealCard {
  // The ink box of an "8" at 75: digits sit centred on the seal
  const ink = display.font(75).measureText('8')
  const ascent = -(ink?.y ?? 0)
  const descent = (ink?.y ?? 0) + (ink?.height ?? 0)
  const unit = labelLayout(card.unit, body.measure, {
    baseline: UNIT_BASELINE,
    spacing: UNIT_SPACING,
    wrap: false,
  })
  return {
    hero: card.hero,
    heroLayout: heroLayout(card.hero, display.measure, { ascent, descent }),
    eyebrow: labelLayout(card.eyebrow, body.measure, {
      baseline: EYEBROW_BASELINE,
      spacing: EYEBROW_SPACING,
      wrap: true,
    }),
    unit,
    understroke: understrokeLength((unit.lines[0]?.width ?? 0) * unit.squeeze),
  }
}

function drawLabel(
  c: SkCanvas,
  layout: LabelLayout,
  type: Typesetter,
  paint: ReturnType<typeof Skia.Paint>
) {
  const font = type.font(layout.size)
  c.save()
  c.scale(layout.squeeze, 1)
  for (const line of layout.lines) {
    let left = -line.width / 2
    for (const letter of Array.from(line.text)) {
      c.drawText(letter, left, line.baseline, paint, font)
      left += type.measure(letter, layout.size) + layout.spacing
    }
  }
  c.restore()
}

/** The hero as an odometer: digits roll into place inside a window, punctuation stays. */
function drawHero(
  c: SkCanvas,
  card: SealCard,
  time: number,
  type: Typesetter,
  paint: ReturnType<typeof Skia.Paint>
) {
  const L = card.heroLayout
  const font = type.font(L.size)
  c.save()
  c.scale(L.squeeze, 1)
  c.clipRect(
    Skia.XYWHRect(-L.total / 2 - 3, L.clipTop, L.total + 6, L.clipHeight),
    ClipOp.Intersect,
    true
  )
  let left = -L.total / 2
  odometerColumns(card.hero, time).forEach((column, index) => {
    const center = left + L.cells[index] / 2
    left += L.cells[index]
    const put = (char: string, y: number) =>
      c.drawText(char, center - type.measure(char, L.size) / 2, y, paint, font)
    put(column.char, L.baseline + column.offsetY * L.size)
    if (column.nextChar) put(column.nextChar, L.baseline + (column.offsetY - 1) * L.size)
  })
  c.restore()
}

/** The stationary layer: the ground and the win wash. */
function recordSurface(
  st: CoachSealState,
  W: number,
  H: number,
  T: ChalkClapPalette,
  fit: Fit,
  field: SkImage | null
): SkPicture {
  const recorder = Skia.PictureRecorder()
  const c = recorder.beginRecording(Skia.XYWHRect(0, 0, W, H))
  if (field)
    c.drawImageRect(
      field,
      Skia.XYWHRect(0, 0, field.width(), field.height()),
      Skia.XYWHRect(0, 0, W, H),
      Skia.Paint()
    )
  const wash = washGeometry(st.washBloom, st.washPulse, T.dark)
  if (wash.alpha > 0) {
    c.save()
    c.translate(fit.cx, fit.cy)
    c.scale(fit.scale, fit.scale)
    c.translate(0, wash.top)
    c.scale(wash.stretchX, 1)
    const flood = Skia.Paint()
    flood.setShader(
      Skia.Shader.MakeRadialGradient(
        { x: 0, y: 0 },
        wash.radius,
        [color(T.marker), color(rgba(T.marker, 0))],
        null,
        TileMode.Clamp
      )
    )
    flood.setAlphaf(Math.min(1, wash.alpha))
    const half = fit.halfWidth / wash.stretchX
    c.drawRect(Skia.XYWHRect(-half, 0, half * 2, fit.halfHeight * 2), flood)
    c.restore()
  }
  return recorder.finishRecordingAsPicture()
}

/** The turning layer: the seal, the lettering, the understroke and the ticks. */
function recordFace(
  st: CoachSealState,
  W: number,
  H: number,
  T: ChalkClapPalette,
  fit: Fit,
  textures: Textures,
  card: SealCard | undefined,
  fonts: { display: Typesetter; body: Typesetter },
  lettering: boolean
): SkPicture {
  const recorder = Skia.PictureRecorder()
  const c = recorder.beginRecording(Skia.XYWHRect(0, 0, W, H))
  c.save()
  c.translate(fit.cx, fit.cy)
  c.scale(fit.scale, fit.scale)
  const cover = Skia.XYWHRect(
    -fit.halfWidth,
    -fit.halfHeight,
    fit.halfWidth * 2,
    fit.halfHeight * 2
  )
  const reveal = (image: SkImage | null, angle: number) => {
    if (!image || angle <= 0) return
    if (angle >= TURN) {
      c.drawImageRect(
        image,
        Skia.XYWHRect(0, 0, image.width(), image.height()),
        cover,
        Skia.Paint()
      )
      return
    }
    // The wedge is filled with the stroke's image rather than clipped to:
    // an antialiased clip path builds a mask on the UI thread every frame,
    // which stalled the sweep for about 600 ms and showed the seal only once
    // it had locked
    const wedge = Skia.PathBuilder.Make()
      .moveTo(0, 0)
      .arcToOval(
        Skia.XYWHRect(-REVEAL_RADIUS, -REVEAL_RADIUS, REVEAL_RADIUS * 2, REVEAL_RADIUS * 2),
        -90,
        (angle * 180) / Math.PI,
        false
      )
      .close()
      .build()
    const fill = Skia.Paint()
    fill.setAntiAlias(true)
    fill.setShader(
      image.makeShaderOptions(
        TileMode.Decal,
        TileMode.Decal,
        FilterMode.Nearest,
        MipmapMode.None,
        Skia.Matrix()
          .translate(cover.x, cover.y)
          .scale(cover.width / image.width(), cover.height / image.height())
      )
    )
    c.drawPath(wedge, fill)
  }
  reveal(textures.seal, st.sealSweep)
  reveal(textures.closure, st.closureSweep)
  if (card) {
    const text = Skia.Paint()
    text.setAntiAlias(true)
    text.setColor(color(T.words))
    if (lettering) drawLabel(c, card.eyebrow, fonts.body, text)
    if (lettering && st.labelAlpha > 0) {
      const hero = Skia.Paint()
      hero.setAntiAlias(true)
      hero.setColor(color(rgba(T.words, st.labelAlpha)))
      drawHero(c, card, st.odometerTime, fonts.display, hero)
    }
    if (lettering) drawLabel(c, card.unit, fonts.body, text)
    const under = understrokePoints(card.understroke, st.understrokeProgress, T.dark)
    strokePoints(c, under, T.marker, 3.5, 0.92)
    if (T.dark)
      strokePoints(
        c,
        under.map(([x, y]) => [x, y + 1.5] as const),
        T.chalk,
        0.8,
        0.38
      )
  }
  for (const tick of radialTicks(st.tickTime))
    strokePoints(c, tick.points, tick.words ? T.words : T.marker, tick.width, tick.alpha)
  c.restore()
  return recorder.finishRecordingAsPicture()
}

/** The last width a board measured: the next board's guess before its own layout. */
let lastBoardWidth = 0

/**
 * Under Reduce Motion, the one scale for the lettering and the seal. Before
 * the board is measured it guesses from the last board (else the window), so
 * the lettering is there on the first paint; once measured both layers use
 * the board's own fit, as Skia does.
 */
const boardScale = (width: number, height: number) =>
  sealScale(
    width > 0 ? width : lastBoardWidth > 0 ? lastBoardWidth : Dimensions.get('window').width,
    height
  ).scale

/** Advance widths in em, a little generous: before Skia's fonts load, the lettering is laid out with these. */
const bodyEm: Measure = (text, size) =>
  Array.from(text).reduce(
    (sum, ch) =>
      sum +
      size *
        (/[MW]/.test(ch)
          ? 0.92
          : /[I1.,:·'’]/.test(ch)
            ? 0.3
            : ch === ' '
              ? 0.28
              : /[a-z]/.test(ch)
                ? 0.6
                : 0.72),
    0
  )
const displayEm: Measure = (text, size) =>
  Array.from(text).reduce(
    (sum, ch) =>
      sum + size * (/[.,]/.test(ch) ? 0.22 : ch === ' ' ? 0.2 : ch === '/' ? 0.36 : 0.52),
    0
  )

/** A line box's top for a baseline, at `lineHeight` 1.25: the faces sit about 0.95 em down it. */
const lineTop = (baseline: number, size: number) => baseline - size * 0.95

/**
 * Under Reduce Motion, the active card's lettering in the app's own faces,
 * laid out by the seal's own label and hero layouts at the seal's scale, from
 * the first paint and above both canvases. It is part of the graphic, so it
 * keeps the seal's fixed metrics (no system text scaling); the button's label
 * carries the full text. Skia adds only the decoration (ground, seal line,
 * understroke). Hidden from screen readers and touches.
 */
function StaticCard({
  card,
  scale: s,
  height,
  words,
}: {
  card: FinishClapCard
  scale: number
  height: number
  words: string
}) {
  const cy = height / 2
  const eyebrow = labelLayout(card.eyebrow, bodyEm, {
    baseline: EYEBROW_BASELINE,
    spacing: EYEBROW_SPACING,
    wrap: true,
  })
  const unit = labelLayout(card.unit, bodyEm, {
    baseline: UNIT_BASELINE,
    spacing: UNIT_SPACING,
    wrap: false,
  })
  const hero = heroLayout(card.hero, displayEm)
  const label = (layout: LabelLayout) =>
    layout.lines.map((line) => (
      <Text
        key={`${line.baseline}|${line.text}`}
        allowFontScaling={false}
        numberOfLines={1}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: cy + lineTop(line.baseline, layout.size) * s,
          // RN spaces after the last letter too: pad it back to the centre
          paddingLeft: layout.spacing * s,
          textAlign: 'center',
          color: words,
          includeFontPadding: false,
          fontFamily: 'PlusJakartaSansBold',
          fontSize: layout.size * s,
          lineHeight: layout.size * 1.25 * s,
          letterSpacing: layout.spacing * s,
          transform: [{ scaleX: layout.squeeze }],
        }}
      >
        {line.text}
      </Text>
    ))
  return (
    <>
      {label(eyebrow)}
      {/* The hero, centred in the odometer's window: above the unit, below the eyebrow */}
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: cy + hero.clipTop * s,
          height: hero.clipHeight * s,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={{
            color: words,
            includeFontPadding: false,
            fontFamily: 'BarlowCondensedBold',
            fontSize: hero.size * s,
            lineHeight: hero.size * s,
            transform: [{ scaleX: hero.squeeze }],
          }}
        >
          {card.hero}
        </Text>
      </View>
      {label(unit)}
    </>
  )
}

/**
 * The finish strip's Coach Seal on iOS and Android (Coach Seal A, the Drawn
 * Coach Seal), drawn with Skia: a hand-drawn scalloped seal around the day's
 * best number. Tap it to flip to the next card; drag to turn it either way.
 * Nothing on the board says so. Screen readers get a button whose label is
 * the active card, and activating it moves to the next card with no motion.
 *
 * Two canvases: the ground and its wash stay still; the face turns in 3D on
 * the UI thread (Reanimated), so a drag only moves a transform.
 */
export function CoachSealBoard({
  sport,
  scheme,
  deck,
  height = CHALK_CLAP_HEIGHT,
  onTouchingChange,
  testID,
}: ChalkClapBoardProps) {
  // The live setting once it answers; until then the one the app started with,
  // which Reanimated reads synchronously, so the first paint knows
  const startupReduceMotion = useStartupReducedMotion()
  const reduceMotion = useReducedMotion() ?? startupReduceMotion
  const { card, activeRef, engagedRef, select, advance } = useActiveCard(deck)
  const [width, setWidth] = useState(0)
  const display = useBoardFace(DISPLAY_TTF, 'display')
  const body = useBoardFace(BODY_TTF, 'body')
  // Pictures handed to the UI thread are never disposed from JS: the UI
  // runtime may still hold one, so they are left to garbage collection
  const blank = useMemo(() => emptyPicture(), [])
  const surfacePicture = useSharedValue<SkPicture>(blank)
  const facePicture = useSharedValue<SkPicture>(blank)
  const faceShift = useSharedValue(0)
  const faceTurn = useSharedValue(0)
  const faceStyle = useAnimatedStyle(() => ({
    transform: [
      { perspective: FLIP_PERSPECTIVE },
      { translateX: faceShift.get() },
      { rotateY: `${faceTurn.get()}rad` },
    ],
  }))
  const simRef = useRef<CoachSeal | null>(null)
  const wakeRef = useRef<() => void>(() => {})
  // Under Reduce Motion: draws the decoration, once Skia is ready
  const drawRef = useRef<() => void>(() => {})
  // The deck the seal was given, and how to lay a new one out at its size
  const deckRef = useRef(deck)
  const relayoutRef = useRef<((next: readonly FinishClapCard[]) => void) | null>(null)
  const key = deckKey(deck)
  const palette = useMemo(() => chalkClapPalette(sport, scheme), [sport, scheme])

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const measured = Math.round(event.nativeEvent.layout.width)
    if (measured > 0) lastBoardWidth = measured
    setWidth(measured)
  }, [])

  // Under Reduce Motion the lettering is live from the first paint, so the
  // engine is too: taps and screen-reader steps work before Skia's fonts land,
  // and the decoration attaches to this same engine
  useEffect(() => {
    if (!reduceMotion) return
    const sim = createCoachSeal({
      slideCount: deckRef.current.length,
      reduceMotion: true,
      startAt: engagedRef.current || activeRef.current > 0 ? activeRef.current : undefined,
      unit: boardScale(0, height),
      onSlideChange: (index) => select(index, true),
    })
    simRef.current = sim
    // Every step is a jump: draw once
    wakeRef.current = () => drawRef.current()
    return () => {
      simRef.current = null
      wakeRef.current = () => {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduceMotion, height])

  useEffect(() => {
    if (width <= 0 || !display || !body) return
    const W = width
    const H = height
    const T = palette
    const fit = sealScale(W, H)
    const textures = makeTextures(W, H, T, fit)
    const faces: BoardFonts = { display, body }
    const type = { display: typesetter(faces.display), body: typesetter(faces.body) }
    const lay = (next: readonly FinishClapCard[]) =>
      next.map((slide) => layoutCard(slide, type.display, type.body))
    let cards = lay(deckRef.current)
    // Bumped with every new deck, so the face redraws its lettering
    let version = 0
    relayoutRef.current = (next) => {
      cards = lay(next)
      version++
    }
    // Once the board has been used (or a screen reader moved on before the
    // first layout), a rebuilt board starts settled on the card shown
    const startAt = engagedRef.current || activeRef.current > 0 ? activeRef.current : undefined
    const sim = reduceMotion
      ? simRef.current
      : createCoachSeal({
          slideCount: deckRef.current.length,
          startAt,
          unit: fit.scale,
          onSlideChange: (index) => select(index, true),
          onLock: (index) => {
            engagedRef.current = true
            if (deckRef.current[index]?.kind === 'pr')
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
            else void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
          },
        })
    if (!sim) return
    if (!reduceMotion) simRef.current = sim
    let surfaceKey = ''
    let faceKey = ''
    const draw = () => {
      const st = sim.state()
      const wash = `${st.washBloom.toFixed(4)}|${st.washPulse.toFixed(4)}`
      if (wash !== surfaceKey) {
        surfaceKey = wash
        surfacePicture.value = recordSurface(st, W, H, T, fit, textures.field)
      }
      const ticks = st.tickTime > 0 && st.tickTime < LANDING_MS ? st.tickTime : -1
      const face = `${version}|${st.displayIndex}|${st.elapsed}|${ticks}`
      if (face !== faceKey) {
        faceKey = face
        facePicture.value = recordFace(
          st,
          W,
          H,
          T,
          fit,
          textures,
          cards[st.displayIndex],
          type,
          !reduceMotion
        )
      }
      faceShift.set(st.translateX * fit.scale)
      faceTurn.set(st.rotation)
    }
    if (reduceMotion) {
      // The engine belongs to the effect above; this only draws for it
      drawRef.current = draw
      draw()
    }
    const loop = reduceMotion
      ? null
      : createSealFrameLoop({ seal: sim, draw, scheduler: nativeFrames })
    if (loop) {
      // Frames only while something moves; a step with no motion draws once
      const wake = () => {
        if (sim.settled()) draw()
        else loop.wake()
      }
      wakeRef.current = wake
      draw()
      wake()
    }
    return () => {
      relayoutRef.current = null
      drawRef.current = () => {}
      if (loop) {
        loop.stop()
        simRef.current = null
        wakeRef.current = () => {}
      }
      // Back to the blank picture, which lives as long as the board
      surfacePicture.value = blank
      facePicture.value = blank
      faceShift.set(0)
      faceTurn.set(0)
    }
    // The deck reaches the seal through deckRef and the deck effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, palette, display, body, reduceMotion])

  // Late data (the week, a new best) changes the deck. Before the board is
  // used, the opening keeps its time and lands on the new deck's first card
  // (a new best leads), with one lock and one buzz; after, the card on screen
  // and any drag in progress stay, and later flips take the new cards.
  useEffect(() => {
    const previous = deckRef.current
    if (deckKey(previous) === key) return
    deckRef.current = deck
    const sim = simRef.current
    const engaged = engagedRef.current || Boolean(sim?.engaged())
    if (!engaged) {
      select(0)
      relayoutRef.current?.(deck)
      sim?.updateSlides(deck.length, 0)
      wakeRef.current()
      return
    }
    const outgoing = sim?.outgoingIndex()
    const index = remapIndex(previous, deck, activeRef.current)
    const nextFrom = outgoing != null ? remapIndex(previous, deck, outgoing) : undefined
    select(index)
    relayoutRef.current?.(deck)
    sim?.updateSlides(deck.length, index, nextFrom)
    wakeRef.current()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // Every finger the board owns, by id. Fabric can send a finger's end just
  // before cancelling the whole gesture, so an end is held for a tick and
  // becomes a cancel if the terminate follows: no flip, no buzz.
  const ownedRef = useRef(new Set<number>())
  const pendingUpsRef = useRef<{ id: number; x: number; y: number; time?: number }[]>([])
  const flushRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const touchTime = (t: NativeTouchEvent) =>
    typeof t.timestamp === 'number' && Number.isFinite(t.timestamp) ? t.timestamp : undefined
  const report = useCallback(
    (wasTouching: boolean) => {
      const touching = ownedRef.current.size > 0
      if (wasTouching !== touching) onTouchingChange?.(touching)
    },
    [onTouchingChange]
  )
  const flushUps = useCallback(() => {
    if (flushRef.current) clearTimeout(flushRef.current)
    flushRef.current = null
    const ups = pendingUpsRef.current
    pendingUpsRef.current = []
    for (const up of ups) simRef.current?.pointer('up', up.id, up.x, up.y, up.time)
    if (ups.length) wakeRef.current()
  }, [])
  useEffect(
    () => () => {
      if (flushRef.current) clearTimeout(flushRef.current)
    },
    []
  )

  const onDown = useCallback(
    (event: GestureResponderEvent) => {
      flushUps()
      const owned = ownedRef.current
      const was = owned.size > 0
      for (const t of event.nativeEvent.changedTouches) {
        if (owned.has(t.identifier)) continue
        owned.add(t.identifier)
        engagedRef.current = true
        // The seal follows the first finger; later ones only hold the scroll
        simRef.current?.pointer('down', t.identifier, t.locationX, t.locationY, touchTime(t))
      }
      report(was)
      wakeRef.current()
    },
    [flushUps, report, engagedRef]
  )
  const onMove = useCallback((event: GestureResponderEvent) => {
    const owned = ownedRef.current
    for (const t of event.nativeEvent.touches as readonly NativeTouchEvent[]) {
      if (owned.has(t.identifier))
        simRef.current?.pointer('move', t.identifier, t.locationX, t.locationY, touchTime(t))
    }
  }, [])
  /** Fingers lifting: only the board's own, each once. */
  const onEnd = useCallback(
    (event: GestureResponderEvent, final: boolean) => {
      const owned = ownedRef.current
      const was = owned.size > 0
      for (const t of event.nativeEvent.changedTouches) {
        if (!owned.delete(t.identifier)) continue
        pendingUpsRef.current.push({
          id: t.identifier,
          x: t.locationX,
          y: t.locationY,
          time: touchTime(t),
        })
      }
      if (final) {
        // The gesture is over for the board, whatever a sibling view still holds
        for (const id of owned) pendingUpsRef.current.push({ id, x: 0, y: 0 })
        owned.clear()
      }
      report(was)
      if (final) flushUps()
      else if (!flushRef.current && pendingUpsRef.current.length)
        flushRef.current = setTimeout(flushUps, 0)
    },
    [report, flushUps]
  )
  /** The system took the gesture: every finger lets go, and the seal springs home. */
  const onTerminate = useCallback(() => {
    if (flushRef.current) clearTimeout(flushRef.current)
    flushRef.current = null
    const sim = simRef.current
    for (const up of pendingUpsRef.current) sim?.pointer('cancel', up.id, up.x, up.y, up.time)
    pendingUpsRef.current = []
    for (const id of ownedRef.current) sim?.pointer('cancel', id, 0, 0)
    ownedRef.current.clear()
    onTouchingChange?.(false)
    wakeRef.current()
  }, [onTouchingChange])

  /** VoiceOver and TalkBack: the next card, with no motion, announced. */
  const advanceForAssistive = useCallback(() => {
    engagedRef.current = true
    const sim = simRef.current
    if (!sim) {
      advance()
      return
    }
    sim.next(false)
    wakeRef.current()
  }, [advance, engagedRef])

  return (
    <View
      onLayout={onLayout}
      testID={testID}
      accessible
      accessibilityRole="button"
      accessibilityLabel={card?.accessibilityLabel}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'activate') advanceForAssistive()
      }}
      // iOS routes VoiceOver's double-tap here, not to the activate action
      onAccessibilityTap={advanceForAssistive}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onStartShouldSetResponderCapture={() => true}
      onMoveShouldSetResponderCapture={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={onDown}
      onResponderStart={onDown}
      onResponderMove={onMove}
      onResponderEnd={(event) => onEnd(event, false)}
      onResponderRelease={(event) => onEnd(event, true)}
      onResponderTerminate={onTerminate}
      style={{ height, width: '100%', backgroundColor: palette.surface, overflow: 'hidden' }}
    >
      <Canvas
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Picture picture={surfacePicture} />
      </Canvas>
      <Animated.View
        style={[StyleSheet.absoluteFill, faceStyle]}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Canvas style={{ flex: 1 }}>
          <Picture picture={facePicture} />
        </Canvas>
      </Animated.View>
      {reduceMotion && card ? (
        <View
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID={testID ? `${testID}-static` : undefined}
        >
          <StaticCard
            card={card}
            scale={boardScale(width, height)}
            height={height}
            words={palette.words}
          />
        </View>
      ) : null}
    </View>
  )
}
