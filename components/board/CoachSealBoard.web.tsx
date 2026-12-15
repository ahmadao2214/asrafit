import { useCallback, useEffect, useRef, useState } from 'react'
import { Text, View, type LayoutChangeEvent } from 'react-native'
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
  wrapIndex,
  type CoachSeal,
  type CoachSealState,
  type HeroLayout,
  type LabelLayout,
  type Measure,
  type Point,
  type Speck,
} from '../../lib/coachSealEngine'
import {
  BODY_FONT_WEB,
  CHALK_CLAP_HEIGHT,
  DISPLAY_FONT_WEB,
  chalkClapPalette,
  deckKey,
  remapIndex,
  rgba,
  useActiveCard,
  type ChalkClapBoardProps,
  type ChalkClapPalette,
} from './chalkClapShared'

const TURN = Math.PI * 2
const DPR = () => Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1)

const browserFrames = {
  request: (callback: (timestamp: number) => void) => requestAnimationFrame(callback),
  cancel: (handle: number) => cancelAnimationFrame(handle),
}

/** Read by screen readers, never seen. */
const VISUALLY_HIDDEN = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  opacity: 0,
} as const

type Fit = ReturnType<typeof sealScale>
type Ctx = CanvasRenderingContext2D

/** Point a context at the seal's reference space: centred, `fit.scale` points a unit. */
function toReference(x: Ctx, fit: Fit, dpr: number) {
  x.setTransform(dpr * fit.scale, 0, 0, dpr * fit.scale, dpr * fit.cx, dpr * fit.cy)
  x.lineCap = 'round'
  x.lineJoin = 'round'
}

/** An offscreen layer the size of the board, drawn in reference space. */
function layer(W: number, H: number, fit: Fit, dpr: number): Ctx | null {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(W * dpr)
  canvas.height = Math.round(H * dpr)
  const x = canvas.getContext('2d')
  if (!x) return null
  toReference(x, fit, dpr)
  return x
}

/** Copy a layer pixel for pixel (inside whatever clip is set). */
function stamp(x: Ctx, source: Ctx | null) {
  if (!source) return
  x.save()
  x.setTransform(1, 0, 0, 1, 0, 0)
  x.drawImage(source.canvas, 0, 0)
  x.restore()
}

function polyline(x: Ctx, points: readonly Point[], css: string, width: number, alpha: number) {
  if (points.length < 2 || alpha <= 0) return
  x.beginPath()
  x.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i++) x.lineTo(points[i][0], points[i][1])
  x.strokeStyle = css
  x.lineWidth = width
  x.globalAlpha = Math.min(1, alpha)
  x.stroke()
  x.globalAlpha = 1
}

function specks(x: Ctx, list: readonly Speck[], pick: (speck: Speck) => string) {
  for (const s of list) {
    x.globalAlpha = s.alpha
    x.fillStyle = pick(s)
    x.fillRect(s.x, s.y, s.w, s.h)
  }
  x.globalAlpha = 1
}

interface Textures {
  field: Ctx | null
  seal: Ctx | null
  closure: Ctx | null
}

/** One stretch of the seal: shadow, marker, and on chalk its tooth and grains. */
function sealLine(
  x: Ctx,
  length: number,
  closing: boolean,
  T: ChalkClapPalette,
  random: () => number
) {
  const samples = sealRing(length, closing, T.dark ? random : undefined)
  x.save()
  x.translate(-0.6, 1.05)
  polyline(x, samples, T.words, T.dark ? 5.3 : 4.4, T.dark ? 0.37 : 0.13)
  x.restore()
  polyline(x, samples, T.marker, T.dark ? 4.3 : 3.9, T.dark ? 0.96 : 0.84)
  if (!T.dark) return
  x.save()
  x.globalCompositeOperation = 'destination-out'
  specks(x, sealCutouts(samples, random), () => T.words)
  x.restore()
  specks(x, sealEdgeGrains(length, samples.length - 1, random), (s) =>
    s.chalk ? T.chalk : T.marker
  )
}

/** The board's ground and the seal's two strokes, drawn once per size and palette. */
function makeTextures(W: number, H: number, T: ChalkClapPalette, fit: Fit, dpr: number): Textures {
  const random = lcg(SEAL_SEED)
  const { halfWidth, halfHeight } = fit
  const field = layer(W, H, fit, dpr)
  if (field) {
    field.fillStyle = T.surface
    field.fillRect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2)
    if (!T.dark) {
      // Enamel: a diagonal sheen in instrumentBackground, never raw white
      const sheen = field.createLinearGradient(
        ENAMEL.start[0],
        ENAMEL.start[1],
        ENAMEL.end[0],
        ENAMEL.end[1]
      )
      ENAMEL.stops.forEach((stop, i) =>
        sheen.addColorStop(stop, i === ENAMEL.sheenStop ? T.instrumentBackground : T.surface)
      )
      field.fillStyle = sheen
      field.globalAlpha = ENAMEL.alpha
      field.fillRect(-halfWidth, -halfHeight, halfWidth * 2, halfHeight * 2)
      field.globalAlpha = 1
    }
    field.strokeStyle = T.dark ? T.chalk : T.marker
    for (const sweep of eraserSweeps(halfWidth, halfHeight, T.dark, random)) {
      field.save()
      field.translate(sweep.x, sweep.y)
      field.rotate(sweep.rotation)
      for (const s of sweep.strands) {
        field.beginPath()
        field.moveTo(s.from[0], s.from[1])
        field.quadraticCurveTo(s.control[0], s.control[1], s.to[0], s.to[1])
        field.globalAlpha = s.alpha
        field.lineWidth = s.width
        field.stroke()
      }
      field.restore()
    }
    field.globalAlpha = 1
    if (T.dark) specks(field, slateTooth(halfWidth, halfHeight, random), () => T.chalk)
  }
  const seal = layer(W, H, fit, dpr)
  if (seal) {
    if (T.dark)
      for (let pass = 0; pass < 10; pass++)
        polyline(seal, smudgeRing(pass, random), T.chalk, 5.2, 0.014 * (1 - pass / 10))
    sealLine(seal, TURN, false, T, random)
  }
  const closure = layer(W, H, fit, dpr)
  if (closure) sealLine(closure, SEAL_OVERLAP, true, T, random)
  return { field, seal, closure }
}

/** Widths in a face, at any size, from one measuring context. */
function typesetter(family: string) {
  const ruler = document.createElement('canvas').getContext('2d')
  const widths = new Map<string, number>()
  const font = (size: number) => `700 ${size}px ${family}`
  const measure: Measure = (text, size) => {
    const key = `${size}|${text}`
    let w = widths.get(key)
    if (w === undefined) {
      if (ruler) ruler.font = font(size)
      w = ruler?.measureText(text)?.width ?? 0
      widths.set(key, w)
    }
    return w
  }
  const ink = (text: string, size: number) => {
    if (ruler) ruler.font = font(size)
    const m = ruler?.measureText(text)
    return { ascent: m?.actualBoundingBoxAscent ?? 0, descent: m?.actualBoundingBoxDescent ?? 0 }
  }
  return { font, measure, ink }
}

type Typesetter = ReturnType<typeof typesetter>

interface SealCard {
  hero: string
  heroLayout: HeroLayout
  eyebrow: LabelLayout
  unit: LabelLayout
  understroke: number
}

function layoutCard(card: FinishClapCard, display: Typesetter, body: Typesetter): SealCard {
  const unit = labelLayout(card.unit, body.measure, {
    baseline: UNIT_BASELINE,
    spacing: UNIT_SPACING,
    wrap: false,
  })
  return {
    hero: card.hero,
    heroLayout: heroLayout(card.hero, display.measure, display.ink('8', 75)),
    eyebrow: labelLayout(card.eyebrow, body.measure, {
      baseline: EYEBROW_BASELINE,
      spacing: EYEBROW_SPACING,
      wrap: true,
    }),
    unit,
    understroke: understrokeLength((unit.lines[0]?.width ?? 0) * unit.squeeze),
  }
}

function label(x: Ctx, layout: LabelLayout, type: Typesetter) {
  x.save()
  x.font = type.font(layout.size)
  x.textAlign = 'left'
  x.scale(layout.squeeze, 1)
  for (const line of layout.lines) {
    let left = -line.width / 2
    for (const letter of Array.from(line.text)) {
      x.fillText(letter, left, line.baseline)
      left += type.measure(letter, layout.size) + layout.spacing
    }
  }
  x.restore()
}

/** The hero as an odometer: digits roll into place inside a window, punctuation stays. */
function odometer(x: Ctx, card: SealCard, time: number, type: Typesetter) {
  const L = card.heroLayout
  x.save()
  x.font = type.font(L.size)
  x.textAlign = 'center'
  x.scale(L.squeeze, 1)
  x.beginPath()
  x.rect(-L.total / 2 - 3, L.clipTop, L.total + 6, L.clipHeight)
  x.clip()
  let left = -L.total / 2
  odometerColumns(card.hero, time).forEach((column, index) => {
    const center = left + L.cells[index] / 2
    left += L.cells[index]
    x.fillText(column.char, center, L.baseline + column.offsetY * L.size)
    if (column.nextChar)
      x.fillText(column.nextChar, center, L.baseline + (column.offsetY - 1) * L.size)
  })
  x.restore()
}

function paintSurface(
  x: Ctx,
  st: CoachSealState,
  T: ChalkClapPalette,
  fit: Fit,
  field: Ctx | null
) {
  x.save()
  x.setTransform(1, 0, 0, 1, 0, 0)
  x.clearRect(0, 0, x.canvas.width, x.canvas.height)
  x.restore()
  stamp(x, field)
  const wash = washGeometry(st.washBloom, st.washPulse, T.dark)
  if (wash.alpha <= 0) return
  x.save()
  x.translate(0, wash.top)
  x.scale(wash.stretchX, 1)
  const flood = x.createRadialGradient(0, 0, 0, 0, 0, wash.radius)
  flood.addColorStop(0, T.marker)
  flood.addColorStop(1, rgba(T.marker, 0))
  x.fillStyle = flood
  x.globalAlpha = Math.min(1, wash.alpha)
  const half = fit.halfWidth / wash.stretchX
  x.fillRect(-half, 0, half * 2, fit.halfHeight * 2)
  x.restore()
}

function paintFace(
  x: Ctx,
  st: CoachSealState,
  T: ChalkClapPalette,
  textures: Textures,
  card: SealCard | undefined,
  type: { display: Typesetter; body: Typesetter }
) {
  x.save()
  x.setTransform(1, 0, 0, 1, 0, 0)
  x.clearRect(0, 0, x.canvas.width, x.canvas.height)
  x.restore()
  const reveal = (source: Ctx | null, angle: number) => {
    if (!source || angle <= 0) return
    x.save()
    if (angle < TURN) {
      x.beginPath()
      x.moveTo(0, 0)
      x.arc(0, 0, REVEAL_RADIUS, -Math.PI / 2, angle - Math.PI / 2)
      x.closePath()
      x.clip()
    }
    stamp(x, source)
    x.restore()
  }
  reveal(textures.seal, st.sealSweep)
  reveal(textures.closure, st.closureSweep)
  if (card) {
    x.fillStyle = T.words
    label(x, card.eyebrow, type.body)
    if (st.labelAlpha > 0) {
      x.globalAlpha = st.labelAlpha
      odometer(x, card, st.odometerTime, type.display)
      x.globalAlpha = 1
    }
    label(x, card.unit, type.body)
    const under = understrokePoints(card.understroke, st.understrokeProgress, T.dark)
    polyline(x, under, T.marker, 3.5, 0.92)
    if (T.dark)
      polyline(
        x,
        under.map(([px, py]) => [px, py + 1.5] as const),
        T.chalk,
        0.8,
        0.38
      )
  }
  for (const tick of radialTicks(st.tickTime))
    polyline(x, tick.points, tick.words ? T.words : T.marker, tick.width, tick.alpha)
}

/**
 * The finish strip's Coach Seal on the web (Coach Seal A, the Drawn Coach
 * Seal): two canvases, the ground still and the face turning in 3D. Tap to
 * flip to the next card, drag to turn it either way, Enter, Space or the
 * arrow keys to step. Nothing on the board says so.
 */
export function CoachSealBoard({
  sport,
  scheme,
  deck,
  height = CHALK_CLAP_HEIGHT,
  onTouchingChange,
  testID,
}: ChalkClapBoardProps) {
  const reduceMotion = useReducedMotion()
  const { card, activeRef, engagedRef, select, advance } = useActiveCard(deck)
  const [width, setWidth] = useState(0)
  // The device pixel ratio changes when the window moves to another screen
  const [dpr, setDpr] = useState(DPR)
  // What a keyboard or screen-reader step says (RN Web's announce is a no-op)
  const [liveText, setLiveText] = useState('')
  const surfaceRef = useRef<HTMLCanvasElement>(null)
  const faceRef = useRef<HTMLCanvasElement>(null)
  const simRef = useRef<CoachSeal | null>(null)
  const wakeRef = useRef<() => void>(() => {})
  // The deck the seal was given, and how to lay a new one out at its size
  const deckRef = useRef(deck)
  const relayoutRef = useRef<((next: readonly FinishClapCard[]) => void) | null>(null)
  // Bumped to rebuild the seal for a new deck before anyone has used the board
  const [generation, setGeneration] = useState(0)
  const touchingRef = useRef(new Set<number>())
  const key = deckKey(deck)
  const palette = chalkClapPalette(sport, scheme)
  const paletteKey = `${palette.surface}|${palette.words}|${palette.marker}|${palette.chalk}|${palette.instrumentBackground}`

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setWidth(Math.round(event.nativeEvent.layout.width))
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onResize = () => setDpr(DPR())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    const surfaceCanvas = surfaceRef.current
    const faceCanvas = faceRef.current
    if (!surfaceCanvas || !faceCanvas || width <= 0 || reduceMotion === null) return
    const W = width
    const H = height
    const T = palette
    const fit = sealScale(W, H)
    for (const canvas of [surfaceCanvas, faceCanvas]) {
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
    }
    const surface = surfaceCanvas.getContext('2d')
    const face = faceCanvas.getContext('2d')
    if (!surface || !face) return
    toReference(surface, fit, dpr)
    toReference(face, fit, dpr)
    let cancelled = false
    let loop: ReturnType<typeof createSealFrameLoop> | null = null

    const start = () => {
      if (cancelled) return
      const textures = makeTextures(W, H, T, fit, dpr)
      const type = { display: typesetter(DISPLAY_FONT_WEB), body: typesetter(BODY_FONT_WEB) }
      const lay = (next: readonly FinishClapCard[]) =>
        next.map((slide) => layoutCard(slide, type.display, type.body))
      let cards = lay(deckRef.current)
      // Bumped with every new deck, so the face redraws its lettering
      let version = 0
      relayoutRef.current = (next) => {
        cards = lay(next)
        version++
      }
      // Once the board has been used (or moved on before it was laid out), a
      // rebuilt board starts settled on the card shown
      const resume = engagedRef.current || activeRef.current > 0 ? activeRef.current : undefined
      const sim = createCoachSeal({
        slideCount: deckRef.current.length,
        reduceMotion,
        startAt: resume,
        unit: fit.scale,
        onSlideChange: (index) => select(index, true),
        onLock: () => {
          engagedRef.current = true
        },
      })
      simRef.current = sim
      let surfaceKey = ''
      let faceKey = ''
      const draw = () => {
        const st = sim.state()
        const wash = `${st.washBloom.toFixed(4)}|${st.washPulse.toFixed(4)}`
        if (wash !== surfaceKey) {
          surfaceKey = wash
          paintSurface(surface, st, T, fit, textures.field)
        }
        const ticks = st.tickTime > 0 && st.tickTime < LANDING_MS ? st.tickTime : -1
        const content = `${version}|${st.displayIndex}|${st.elapsed}|${ticks}`
        if (content !== faceKey) {
          faceKey = content
          paintFace(face, st, T, textures, cards[st.displayIndex], type)
        }
        faceCanvas.style.transform = st.angle
          ? `perspective(${FLIP_PERSPECTIVE}px) translateX(${st.translateX * fit.scale}px) rotateY(${st.rotation}rad)`
          : 'none'
      }
      loop = createSealFrameLoop({ seal: sim, draw, scheduler: browserFrames })
      const frames = loop
      // Frames only while something moves; a step with no motion draws once
      const wake = () => {
        if (sim.settled()) draw()
        else frames.wake()
      }
      wakeRef.current = wake
      draw()
      wake()
    }
    // The lettering is measured in its own faces: wait for them before laying out
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined
    if (fonts?.load) {
      Promise.all([
        fonts.load(`700 75px ${DISPLAY_FONT_WEB}`),
        fonts.load(`700 11px ${BODY_FONT_WEB}`),
      ]).then(start, start)
    } else start()

    return () => {
      cancelled = true
      loop?.stop()
      simRef.current = null
      relayoutRef.current = null
      wakeRef.current = () => {}
    }
    // palette is read through paletteKey; the deck through deckRef and the deck effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, dpr, paletteKey, reduceMotion, generation])

  // Late data (the week, a new best) changes the deck. Before the board is
  // used, it opens on the new deck's first card; after, the card on screen and
  // any drag in progress stay, and later flips take the new cards.
  useEffect(() => {
    const previous = deckRef.current
    if (deckKey(previous) === key) return
    deckRef.current = deck
    setLiveText('')
    const sim = simRef.current
    const engaged = engagedRef.current || Boolean(sim?.engaged())
    if (!engaged) {
      select(0)
      if (sim) setGeneration((n) => n + 1)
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

  // Pointers: the first finger turns the seal; capture keeps a drag on the board
  useEffect(() => {
    const canvas = surfaceRef.current
    if (!canvas) return
    const touching = touchingRef.current
    const pos = (e: PointerEvent): [number, number] => {
      const r = canvas.getBoundingClientRect()
      return [e.clientX - r.left, e.clientY - r.top]
    }
    const report = (was: boolean) => {
      if (was !== touching.size > 0) onTouchingChange?.(touching.size > 0)
    }
    const down = (e: PointerEvent) => {
      const sim = simRef.current
      if (!sim) return
      // A second finger, or a right click, doesn't turn the seal
      if (e.isPrimary === false || (typeof e.button === 'number' && e.button !== 0)) return
      e.preventDefault()
      canvas.setPointerCapture?.(e.pointerId)
      const was = touching.size > 0
      touching.add(e.pointerId)
      engagedRef.current = true
      const [x, y] = pos(e)
      sim.pointer('down', e.pointerId, x, y, e.timeStamp)
      report(was)
      wakeRef.current()
    }
    const move = (e: PointerEvent) => {
      const sim = simRef.current
      if (!sim || !touching.has(e.pointerId)) return
      const [x, y] = pos(e)
      sim.pointer('move', e.pointerId, x, y, e.timeStamp)
    }
    const up = (type: 'up' | 'cancel') => (e: PointerEvent) => {
      const was = touching.size > 0
      touching.delete(e.pointerId)
      report(was)
      const sim = simRef.current
      if (!sim) return
      const [x, y] = pos(e)
      const before = sim.activeIndex()
      sim.pointer(type, e.pointerId, x, y, e.timeStamp)
      if (sim.activeIndex() !== before) setLiveText('')
      wakeRef.current()
    }
    const onUp = up('up')
    const onCancel = up('cancel')
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onCancel)
    canvas.addEventListener('lostpointercapture', onCancel)
    return () => {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onCancel)
      canvas.removeEventListener('lostpointercapture', onCancel)
    }
  }, [width, reduceMotion, onTouchingChange, engagedRef])

  /** Keyboard (a flip) and screen readers (no motion): a step, said aloud. */
  const step = useCallback(
    (direction: 1 | -1, animate: boolean) => {
      engagedRef.current = true
      const sim = simRef.current
      const current = deckRef.current
      if (sim) {
        const moved = direction > 0 ? sim.next(animate) : sim.prev(animate)
        if (!moved) return
        wakeRef.current()
        setLiveText(current[sim.activeIndex()]?.accessibilityLabel ?? '')
        return
      }
      if (current.length <= 1) return
      if (direction > 0) advance()
      else select(wrapIndex(activeRef.current - 1, current.length), true)
      setLiveText(current[wrapIndex(activeRef.current, current.length)]?.accessibilityLabel ?? '')
    },
    [advance, select, activeRef, engagedRef]
  )

  // React Native Web forwards these to the element (RN's own types don't list them)
  const keyboard = {
    onKeyDown: (event: { key: string; repeat?: boolean; preventDefault: () => void }) => {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowRight') {
        event.preventDefault()
        // Holding Enter or Space is one press; holding an arrow keeps stepping
        if (event.repeat && event.key !== 'ArrowRight') return
        step(1, !reduceMotion)
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        step(-1, !reduceMotion)
      }
    },
    // A click with no pointer behind it (detail 0) is a screen reader activating
    // the button; the click after a tap or a drag (detail 1) never steps again
    onClick: (event: { detail?: number }) => {
      if (event.detail === 0) step(1, false)
    },
  }

  return (
    <View style={{ height, width: '100%' }}>
      <View
        {...(keyboard as object)}
        onLayout={onLayout}
        focusable
        accessible
        accessibilityRole="button"
        accessibilityLabel={card?.accessibilityLabel}
        testID={testID}
        style={{ height, width: '100%', backgroundColor: palette.surface, overflow: 'hidden' }}
      >
        {width > 0 ? (
          <>
            <canvas
              ref={surfaceRef}
              aria-hidden
              data-testid={testID ? `${testID}-canvas` : undefined}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width,
                height,
                display: 'block',
                touchAction: 'none',
                cursor: 'grab',
              }}
            />
            <canvas
              ref={faceRef}
              aria-hidden
              data-testid={testID ? `${testID}-face` : undefined}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width,
                height,
                display: 'block',
                pointerEvents: 'none',
              }}
            />
          </>
        ) : null}
      </View>
      <Text
        accessibilityLiveRegion="polite"
        testID={testID ? `${testID}-live` : undefined}
        style={VISUALLY_HIDDEN}
      >
        {liveText}
      </Text>
    </View>
  )
}
