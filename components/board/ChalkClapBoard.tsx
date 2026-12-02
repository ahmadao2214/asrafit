import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  PixelRatio,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeTouchEvent,
} from 'react-native'
import * as Haptics from 'expo-haptics'
import {
  AlphaType,
  BlurStyle,
  Canvas,
  ColorType,
  PaintStyle,
  Picture,
  PointMode,
  Skia,
  StrokeCap,
  TileMode,
  createPicture,
  useTypeface,
  type SkCanvas,
  type SkFont,
  type SkImage,
  type SkPicture,
  type SkPoint,
  type SkTypeface,
} from '@shopify/react-native-skia'
import { useSharedValue } from 'react-native-reanimated'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import {
  ALPHA,
  EYEBROW_BASELINE,
  EYEBROW_SIZE,
  HERO_BASELINE,
  UNIT_BASELINE,
  UNIT_SIZE,
  createChalkClap,
  createFrameLoop,
  hazeCells,
  heroFontSize,
  samplePoints,
  type ChalkClap,
  type Point,
} from '../../lib/chalkClapEngine'
import {
  CHALK_CLAP_HEIGHT,
  chalkClapPalette,
  deckKey,
  rgba,
  useActiveCard,
  type ChalkClapBoardProps,
  type ChalkClapPalette,
} from './chalkClapShared'

const DISPLAY_TTF = require('@expo-google-fonts/barlow-condensed/700Bold/BarlowCondensed_700Bold.ttf')
const BODY_TTF = require('@expo-google-fonts/plus-jakarta-sans/700Bold/PlusJakartaSans_700Bold.ttf')

type Fonts = { display: SkTypeface; body: SkTypeface }

const color = (css: string) => Skia.Color(css)

/** Release a Skia object now rather than at garbage collection (mocks have no dispose). */
const dispose = (object: { dispose?: () => void } | null | undefined) => object?.dispose?.()

/** RN's frame callback (its timestamp is `performance.now()`, like the browser's). */
const nativeFrames = {
  request: (callback: (timestamp: number) => void) => requestAnimationFrame(callback),
  cancel: (handle: number) => cancelAnimationFrame(handle),
}

/** The Pure Board, drawn once per size and palette into an image: no court, no route, no copy. */
function makePureBoard(W: number, H: number, T: ChalkClapPalette): SkImage | null {
  const scale = Math.min(3, PixelRatio.get())
  const surface = Skia.Surface.Make(Math.round(W * scale), Math.round(H * scale))
  if (!surface) return null
  const c = surface.getCanvas()
  c.scale(scale, scale)
  const R = Math.random
  const paint = Skia.Paint()
  paint.setColor(color(T.surface))
  c.drawRect(Skia.XYWHRect(0, 0, W, H), paint)
  if (T.dark) {
    for (let i = 0; i < 9; i++) {
      const g = Skia.Paint()
      g.setShader(
        Skia.Shader.MakeRadialGradient(
          { x: R() * W, y: R() * H },
          W * (0.25 + R() * 0.4),
          [color(rgba(T.words, 0.04)), color(rgba(T.words, 0))],
          null,
          TileMode.Clamp
        )
      )
      c.drawRect(Skia.XYWHRect(0, 0, W, H), g)
    }
    const sweep = Skia.Paint()
    sweep.setStyle(PaintStyle.Stroke)
    sweep.setStrokeCap(StrokeCap.Round)
    sweep.setStrokeWidth(H * 0.11)
    sweep.setColor(color(rgba(T.words, 0.025)))
    for (let i = 0; i < 3; i++) {
      const y = H * (0.2 + i * 0.3 + (R() - 0.5) * 0.1)
      const path = Skia.PathBuilder.Make()
        .moveTo(-20, y)
        .cubicTo(W * 0.3, y - 30, W * 0.6, y + 30, W + 20, y + (R() - 0.5) * 40)
        .build()
      c.drawPath(path, sweep)
    }
    // Fine slate grain, in four alpha batches
    const grain = Skia.Paint()
    grain.setStrokeWidth(1)
    grain.setStrokeCap(StrokeCap.Square)
    const batches: SkPoint[][] = [[], [], [], []]
    for (let i = 0; i < (W * H) / 55; i++) batches[(R() * 4) | 0].push({ x: R() * W, y: R() * H })
    batches.forEach((pts, i) => {
      grain.setColor(color(rgba(T.words, 0.03 + (i + 0.5) * 0.0125)))
      c.drawPoints(PointMode.Points, pts, grain)
    })
  } else {
    const sheen = Skia.Paint()
    sheen.setShader(
      Skia.Shader.MakeLinearGradient(
        { x: 0, y: 0 },
        { x: W, y: H },
        [color(rgba(T.chalk, 0.55)), color(rgba(T.chalk, 0)), color(rgba(T.chalk, 0.15))],
        [0, 0.45, 1],
        TileMode.Clamp
      )
    )
    c.drawRect(Skia.XYWHRect(0, 0, W, H), sheen)
    const ghost = Skia.Paint()
    ghost.setStyle(PaintStyle.Stroke)
    ghost.setStrokeCap(StrokeCap.Round)
    ghost.setStrokeWidth(5)
    ghost.setColor(color(rgba(T.words, 0.035)))
    for (let i = 0; i < 4; i++) {
      const path = Skia.PathBuilder.Make()
        .moveTo(R() * W, R() * H)
        .cubicTo(R() * W, R() * H, R() * W, R() * H, R() * W, R() * H)
        .build()
      c.drawPath(path, ghost)
    }
  }
  surface.flush()
  const image = surface.makeImageSnapshot()
  dispose(surface)
  return image
}

/** The hero's glyphs, sampled offscreen in Barlow Condensed. */
function sampleHero(W: number, H: number, text: string, font: SkFont, ink: string): Point[] {
  const surface = Skia.Surface.Make(W, H)
  if (!surface) return [[W / 2, H / 2]]
  const c = surface.getCanvas()
  const paint = Skia.Paint()
  // Only the alpha channel is read, so the ink's own colour doesn't matter
  paint.setColor(color(ink))
  const width = font.measureText(text).width
  c.drawText(text, W * 0.5 - width / 2, H * HERO_BASELINE, paint, font)
  surface.flush()
  const image = surface.makeImageSnapshot()
  const pixels = image.readPixels(0, 0, {
    width: W,
    height: H,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  })
  dispose(image)
  dispose(surface)
  return pixels ? samplePoints(pixels, W, H, 2) : [[W / 2, H / 2]]
}

/** One frame of the simulation, recorded as a picture the Canvas shows. */
function recordFrame(
  sim: ChalkClap,
  W: number,
  H: number,
  T: ChalkClapPalette,
  board: SkImage | null,
  fonts: Fonts,
  labels: { eyebrow: string; unit: string } | undefined
): SkPicture {
  const recorder = Skia.PictureRecorder()
  const c: SkCanvas = recorder.beginRecording(Skia.XYWHRect(0, 0, W, H))
  const paint = Skia.Paint()
  if (board)
    c.drawImageRect(
      board,
      Skia.XYWHRect(0, 0, board.width(), board.height()),
      Skia.XYWHRect(0, 0, W, H),
      paint
    )

  const now = sim.now()
  // Wipes: the board's own colour, stamped clear along the path
  const wipes = sim.wipes()
  if (wipes.length) {
    const levels: SkPoint[][] = [[], [], [], []]
    const widths = [0, 0, 0, 0]
    for (const w of wipes) {
      const k = 1 - (now - w.born) / w.life
      const level = Math.min(3, Math.floor(k * k * 4))
      levels[level].push({ x: w.x, y: w.y })
      widths[level] = Math.max(widths[level], w.r * 2)
    }
    const wipe = Skia.Paint()
    wipe.setStrokeCap(StrokeCap.Round)
    levels.forEach((pts, i) => {
      if (!pts.length) return
      wipe.setStrokeWidth(widths[i])
      wipe.setColor(color(rgba(T.surface, (T.dark ? 0.32 : 0.45) * ((i + 0.5) / 4))))
      c.drawPoints(PointMode.Points, pts, wipe)
    })
  }

  const grains = sim.grains()
  const dabs = sim.dabs()

  // Haze: a soft quarter-resolution cloud under the dust
  const haze = hazeCells(W, H, grains, dabs)
  const hazeLevels: SkPoint[][] = [[], [], [], []]
  const per = T.dark ? 0.075 : 0.035
  for (let j = 0; j < haze.rows; j++) {
    for (let i = 0; i < haze.cols; i++) {
      const n = haze.cells[j * haze.cols + i]
      if (!n) continue
      const a = 1 - Math.pow(1 - per, n)
      hazeLevels[Math.min(3, Math.floor(a * 8))].push({ x: i * 4 + 2, y: j * 4 + 2 })
    }
  }
  const hazePaint = Skia.Paint()
  hazePaint.setStrokeWidth(4)
  hazePaint.setStrokeCap(StrokeCap.Square)
  hazePaint.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 2.5, true))
  hazeLevels.forEach((pts, i) => {
    if (!pts.length) return
    hazePaint.setColor(
      color(rgba(T.dark ? T.words : T.marker, (T.dark ? 0.58 : 0.22) * Math.min(1, (i + 0.5) / 8)))
    )
    c.drawPoints(PointMode.Points, pts, hazePaint)
  })

  // Grains: two colours × four alpha buckets × two sizes, one batch each
  const batches: SkPoint[][] = Array.from({ length: 16 }, () => [])
  for (const p of grains) {
    const big = p.s > 2.2 ? 1 : 0
    batches[p.c * 8 + p.b * 2 + big].push({ x: p.x + p.s / 2, y: p.y + p.s / 2 })
  }
  const grainPaint = Skia.Paint()
  grainPaint.setStrokeCap(StrokeCap.Square)
  batches.forEach((pts, index) => {
    if (!pts.length) return
    const ci = index >> 3
    const b = (index >> 1) & 3
    const big = index & 1
    grainPaint.setStrokeWidth(big ? 2.8 : T.dark ? 1.6 : 1.45)
    grainPaint.setColor(color(rgba(ci ? T.marker : T.words, ALPHA[b])))
    c.drawPoints(PointMode.Points, pts, grainPaint)
  })

  // Dabs: the striated smear a wipe leaves, fading
  if (dabs.length) {
    const levels: SkPoint[][] = [[], [], [], []]
    for (const d of dabs) {
      const k = 1 - (now - d.born) / d.life
      const a = d.a * Math.pow(k, 1.4)
      levels[Math.min(3, Math.floor(a * 6))].push({ x: d.x + d.w / 2, y: d.y + d.h / 2 })
    }
    const dabPaint = Skia.Paint()
    dabPaint.setStrokeWidth(1.6)
    dabPaint.setStrokeCap(StrokeCap.Square)
    levels.forEach((pts, i) => {
      if (!pts.length) return
      dabPaint.setColor(color(rgba(T.words, (i + 0.5) / 6)))
      c.drawPoints(PointMode.Points, pts, dabPaint)
    })
  }

  const la = sim.labelAlpha()
  if (la > 0 && labels) {
    const text = Skia.Paint()
    text.setColor(color(rgba(T.words, la * 0.85)))
    const eyebrowFont = Skia.Font(fonts.body, EYEBROW_SIZE)
    const unitFont = Skia.Font(fonts.display, UNIT_SIZE)
    const ew = eyebrowFont.measureText(labels.eyebrow).width
    const uw = unitFont.measureText(labels.unit).width
    c.drawText(labels.eyebrow, W / 2 - ew / 2, H * EYEBROW_BASELINE, text, eyebrowFont)
    c.drawText(labels.unit, W / 2 - uw / 2, H * UNIT_BASELINE, text, unitFont)
  }
  return recorder.finishRecordingAsPicture()
}

/** A blank picture for the first frame. A recorder must begin before it finishes. */
const emptyPicture = () => createPicture(() => {}, { width: 1, height: 1 })

/**
 * The finish strip's Pure Board on iOS and Android, drawn with Skia. Drag to
 * wipe; hold, then let go (or bring two fingers together), to clap to the
 * next card. Nothing on the board says so. Screen readers get a button whose
 * label is the active card, and activating it moves to the next card with no
 * motion.
 */
export function ChalkClapBoard({
  sport,
  scheme,
  deck,
  height = CHALK_CLAP_HEIGHT,
  onTouchingChange,
  testID,
}: ChalkClapBoardProps) {
  const reduceMotion = useReducedMotion()
  const { card, setActive, announce, advance } = useActiveCard(deck)
  const [width, setWidth] = useState(0)
  const display = useTypeface(DISPLAY_TTF)
  const body = useTypeface(BODY_TTF)
  const blank = useMemo(() => emptyPicture(), [])
  const picture = useSharedValue<SkPicture>(blank)
  const simRef = useRef<ChalkClap | null>(null)
  const wakeRef = useRef<() => void>(() => {})
  // The card the athlete is on and the deck it belongs to, so a board rebuilt
  // for a new size stays on that card
  const activeRef = useRef(0)
  const builtKeyRef = useRef<string | null>(null)
  const touchIds = useRef(new Set<number>())
  const key = deckKey(deck)
  const palette = useMemo(() => chalkClapPalette(sport, scheme), [sport, scheme])

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setWidth(Math.round(event.nativeEvent.layout.width))
  }, [])

  useEffect(() => {
    if (width <= 0 || !display || !body || reduceMotion === null) return
    const W = width
    const H = height
    const T = palette
    const fonts: Fonts = { display, body }
    const board = makePureBoard(W, H, T)
    const slides = deck.map((slide) =>
      sampleHero(W, H, slide.hero, Skia.Font(display, heroFontSize(slide.kind, W, H)), T.words)
    )
    const resume = builtKeyRef.current === key ? activeRef.current : undefined
    builtKeyRef.current = key
    if (resume === undefined) activeRef.current = 0
    const sim = createChalkClap({
      width: W,
      height: H,
      dark: T.dark,
      slides,
      reduceMotion,
      startAt: resume,
      onSlideChange: (index) => {
        activeRef.current = index
        setActive(index)
        announce(index)
      },
      onClap: (index) => {
        if (reduceMotion) return
        if (deck[index]?.kind === 'pr')
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        else void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      },
    })
    simRef.current = sim
    // A replaced picture may still be on screen for a frame, so it is released two frames later
    const shown: SkPicture[] = []
    const draw = () => {
      const slide = deck[sim.activeIndex()]
      const next = recordFrame(sim, W, H, T, board, fonts, slide)
      picture.value = next
      shown.push(next)
      if (shown.length > 2) dispose(shown.shift())
    }
    const loop = createFrameLoop({ sim, draw, scheduler: nativeFrames })
    wakeRef.current = loop.wake
    draw()
    if (!reduceMotion) loop.wake()
    return () => {
      loop.stop()
      simRef.current = null
      wakeRef.current = () => {}
      picture.value = blank
      shown.forEach(dispose)
      dispose(board)
    }
    // The deck is read through its key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, key, palette, display, body, reduceMotion])

  useEffect(() => () => dispose(blank), [blank])

  // Every finger is its own hand. The board keeps the responder, and the
  // screen's scroll is switched off while a finger is down, so a vertical wipe
  // isn't taken for a scroll.
  const touches = useCallback(
    (event: GestureResponderEvent, type: 'down' | 'move' | 'up' | 'cancel') => {
      const ids = touchIds.current
      const wasTouching = ids.size > 0
      const sim = simRef.current
      if (type === 'cancel') {
        // The system took the touch: every finger on the board lets go
        for (const id of ids) sim?.pointer('cancel', id, 0, 0)
        ids.clear()
      } else {
        const list: readonly NativeTouchEvent[] =
          type === 'move' ? event.nativeEvent.touches : event.nativeEvent.changedTouches
        for (const t of list) {
          if (type === 'down') ids.add(t.identifier)
          if (type === 'up') ids.delete(t.identifier)
          sim?.pointer(type, t.identifier, t.locationX, t.locationY)
        }
      }
      if (wasTouching !== ids.size > 0) onTouchingChange?.(ids.size > 0)
      wakeRef.current()
    },
    [onTouchingChange]
  )

  /** VoiceOver and TalkBack: the next card, with no motion, announced. */
  const advanceForAssistive = useCallback(() => {
    const sim = simRef.current
    if (!sim) {
      advance()
      return
    }
    sim.next()
    wakeRef.current()
  }, [advance])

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
      onResponderGrant={(event) => touches(event, 'down')}
      onResponderStart={(event) => {
        // A second finger landing (the first came through grant)
        if (event.nativeEvent.touches.length > 1) touches(event, 'down')
      }}
      onResponderMove={(event) => touches(event, 'move')}
      onResponderEnd={(event) => {
        // A finger lifting while others stay down
        if (event.nativeEvent.touches.length > 0) touches(event, 'up')
      }}
      onResponderRelease={(event) => touches(event, 'up')}
      onResponderTerminate={(event) => touches(event, 'cancel')}
      style={{ height, width: '100%', backgroundColor: palette.surface }}
    >
      <Canvas
        style={{ flex: 1 }}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Picture picture={picture} />
      </Canvas>
    </View>
  )
}
