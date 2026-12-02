import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react'
import { Text, View, type LayoutChangeEvent } from 'react-native'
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
  heroFontSize,
  samplePoints,
  type ChalkClap,
  type Grain,
  type Point,
} from '../../lib/chalkClapEngine'
import {
  BODY_FONT_WEB,
  CHALK_CLAP_HEIGHT,
  DISPLAY_FONT_WEB,
  chalkClapPalette,
  deckKey,
  rgba,
  useActiveCard,
  type ChalkClapBoardProps,
  type ChalkClapPalette,
} from './chalkClapShared'

const DPR = () => Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1)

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

function offscreen(W: number, H: number, hi = true): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  const dpr = hi ? DPR() : 1
  c.width = Math.round(W * dpr)
  c.height = Math.round(H * dpr)
  const x = c.getContext('2d') as CanvasRenderingContext2D
  if (hi) x.scale(dpr, dpr)
  return [c, x]
}

function sampleHero(W: number, H: number, text: string, size: number, ink: string): Point[] {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const x = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
  // Only the alpha channel is read, so the ink's own colour doesn't matter
  x.fillStyle = ink
  x.font = `700 ${size}px ${DISPLAY_FONT_WEB}`
  x.textAlign = 'center'
  x.textBaseline = 'alphabetic'
  x.fillText(text, W * 0.5, H * HERO_BASELINE)
  return samplePoints(x.getImageData(0, 0, W, H).data, W, H, 2)
}

/** The Pure Board: clean slate or clean enamel. No court, no route, no copy. */
function makePureBoard(W: number, H: number, T: ChalkClapPalette, R: () => number) {
  const [cv, x] = offscreen(W, H)
  x.fillStyle = T.surface
  x.fillRect(0, 0, W, H)
  if (T.dark) {
    for (let i = 0; i < 9; i++) {
      const gx = R() * W
      const gy = R() * H
      const r = W * (0.25 + R() * 0.4)
      const g = x.createRadialGradient(gx, gy, 0, gx, gy, r)
      g.addColorStop(0, rgba(T.words, 0.04))
      g.addColorStop(1, rgba(T.words, 0))
      x.fillStyle = g
      x.fillRect(0, 0, W, H)
    }
    x.strokeStyle = rgba(T.words, 0.025)
    x.lineCap = 'round'
    x.lineWidth = H * 0.11
    for (let i = 0; i < 3; i++) {
      const y = H * (0.2 + i * 0.3 + (R() - 0.5) * 0.1)
      x.beginPath()
      x.moveTo(-20, y)
      x.bezierCurveTo(W * 0.3, y - 30, W * 0.6, y + 30, W + 20, y + (R() - 0.5) * 40)
      x.stroke()
    }
    x.fillStyle = T.words
    for (let i = 0; i < (W * H) / 55; i++) {
      x.globalAlpha = 0.03 + R() * 0.05
      x.fillRect(R() * W, R() * H, 1, 1)
    }
    x.globalAlpha = 1
  } else {
    const g = x.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, rgba(T.chalk, 0.55))
    g.addColorStop(0.45, rgba(T.chalk, 0))
    g.addColorStop(1, rgba(T.chalk, 0.15))
    x.fillStyle = g
    x.fillRect(0, 0, W, H)
    x.strokeStyle = rgba(T.words, 0.035)
    x.lineWidth = 5
    x.lineCap = 'round'
    for (let i = 0; i < 4; i++) {
      x.beginPath()
      x.moveTo(R() * W, R() * H)
      x.bezierCurveTo(R() * W, R() * H, R() * W, R() * H, R() * W, R() * H)
      x.stroke()
    }
  }
  return cv
}

function drawGrains(c: CanvasRenderingContext2D, P: readonly Grain[], T: ChalkClapPalette) {
  const cols = [T.words, T.marker]
  for (let ci = 0; ci < 2; ci++) {
    c.fillStyle = cols[ci]
    for (let b = 0; b < 4; b++) {
      c.globalAlpha = ALPHA[b]
      for (const p of P) {
        if (p.c !== ci || p.b !== b) continue
        c.fillRect(p.x, p.y, p.s, p.s)
      }
    }
  }
  c.globalAlpha = 1
}

/**
 * The finish strip's Pure Board on the web: an HTML canvas, DPR-aware, with a
 * quarter-resolution haze buffer. Drag to wipe; hold, then let go, to clap to
 * the next card. Nothing on the board says so.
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
  // The device pixel ratio changes when the window moves to another screen
  const [dpr, setDpr] = useState(DPR)
  // What a keyboard or screen-reader advance says (RN Web's announce is a no-op)
  const [liveText, setLiveText] = useState('')
  const wrapRef = useRef<ComponentRef<typeof View>>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const simRef = useRef<ChalkClap | null>(null)
  const wakeRef = useRef<() => void>(() => {})
  // The card the athlete is on and the deck it belongs to, so a board rebuilt
  // for a new size stays on that card
  const activeRef = useRef(0)
  const builtKeyRef = useRef<string | null>(null)
  const touchingRef = useRef(new Set<number>())
  const key = deckKey(deck)
  const palette = chalkClapPalette(sport, scheme)
  const paletteKey = `${palette.surface}|${palette.words}|${palette.marker}|${palette.chalk}`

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
    const canvas = canvasRef.current
    if (!canvas || width <= 0 || reduceMotion === null) return
    const W = width
    const H = height
    const T = palette
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    let cancelled = false
    let loop: ReturnType<typeof createFrameLoop> | null = null
    const [haze, hz] = offscreen(Math.ceil(W / 4), Math.ceil(H / 4), false)
    let board: HTMLCanvasElement | null = null

    const draw = (sim: ChalkClap) => {
      if (!board) return
      ctx.drawImage(board, 0, 0, W, H)
      const now = sim.now()
      const wipes = sim.wipes()
      if (wipes.length) {
        ctx.fillStyle = T.surface
        for (const w of wipes) {
          const k = 1 - (now - w.born) / w.life
          ctx.globalAlpha = (T.dark ? 0.32 : 0.45) * k * k
          ctx.beginPath()
          ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.globalAlpha = 1
      }
      const all = sim.grains()
      const dabs = sim.dabs()
      hz.clearRect(0, 0, haze.width, haze.height)
      hz.fillStyle = T.dark ? T.words : T.marker
      hz.globalAlpha = T.dark ? 0.075 : 0.035
      for (const p of all) hz.fillRect(p.x / 4, p.y / 4, 1, 1)
      for (const d of dabs) hz.fillRect(d.x / 4, d.y / 4, 1, 1)
      ctx.save()
      ctx.imageSmoothingEnabled = true
      ctx.globalAlpha = T.dark ? 0.58 : 0.22
      ctx.drawImage(haze, 0, 0, W, H)
      ctx.restore()
      drawGrains(ctx, all, T)
      if (dabs.length) {
        ctx.fillStyle = T.words
        for (const d of dabs) {
          const k = 1 - (now - d.born) / d.life
          ctx.globalAlpha = d.a * Math.pow(k, 1.4)
          ctx.fillRect(d.x, d.y, d.w, d.h)
        }
        ctx.globalAlpha = 1
      }
      const la = sim.labelAlpha()
      const slide = deck[sim.activeIndex()]
      if (la > 0 && slide) {
        ctx.textAlign = 'center'
        ctx.globalAlpha = la * 0.85
        ctx.fillStyle = T.words
        ctx.font = `700 ${EYEBROW_SIZE}px ${BODY_FONT_WEB}`
        ctx.fillText(slide.eyebrow, W / 2, H * EYEBROW_BASELINE)
        ctx.font = `700 ${UNIT_SIZE}px ${DISPLAY_FONT_WEB}`
        ctx.fillText(slide.unit, W / 2, H * UNIT_BASELINE)
        ctx.globalAlpha = 1
      }
    }

    const start = () => {
      if (cancelled) return
      board = makePureBoard(W, H, T, Math.random)
      const slides = deck.map((slide) =>
        sampleHero(W, H, slide.hero, heroFontSize(slide.kind, W, H), T.words)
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
      })
      simRef.current = sim
      loop = createFrameLoop({ sim, draw: () => draw(sim), scheduler: browserFrames })
      wakeRef.current = loop.wake
      draw(sim)
      if (!reduceMotion && resume === undefined) loop.wake()
    }
    // The dust spells the hero in Barlow Condensed: wait for the face before sampling
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined
    if (fonts?.load) {
      Promise.all([
        fonts.load(`700 40px ${DISPLAY_FONT_WEB}`),
        fonts.load(`700 11px ${BODY_FONT_WEB}`),
      ]).then(start, start)
    } else start()

    return () => {
      cancelled = true
      loop?.stop()
      simRef.current = null
      wakeRef.current = () => {}
    }
    // palette is read through paletteKey; the deck through its key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, dpr, key, paletteKey, reduceMotion])

  // Pointers: each finger is its own hand; capture keeps a drag on the board
  useEffect(() => {
    const canvas = canvasRef.current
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
      e.preventDefault()
      canvas.setPointerCapture?.(e.pointerId)
      const was = touching.size > 0
      touching.add(e.pointerId)
      const [x, y] = pos(e)
      sim.pointer('down', e.pointerId, x, y)
      report(was)
      wakeRef.current()
    }
    const move = (e: PointerEvent) => {
      const sim = simRef.current
      if (!sim) return
      const [x, y] = pos(e)
      sim.pointer('move', e.pointerId, x, y)
    }
    const up = (type: 'up' | 'cancel') => (e: PointerEvent) => {
      const was = touching.size > 0
      touching.delete(e.pointerId)
      report(was)
      const sim = simRef.current
      if (!sim) return
      const [x, y] = pos(e)
      sim.pointer(type, e.pointerId, x, y)
      wakeRef.current()
    }
    const onUp = up('up')
    const onCancel = up('cancel')
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onCancel)
    return () => {
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onCancel)
    }
  }, [width, reduceMotion, onTouchingChange])

  /** Keyboard and screen readers: the next card, with no motion, said aloud. */
  const next = useCallback(() => {
    const sim = simRef.current
    const index = sim
      ? (sim.activeIndex() + 1) % deck.length
      : (activeRef.current + 1) % deck.length
    if (sim) {
      sim.next()
      wakeRef.current()
    } else {
      activeRef.current = index
      advance()
    }
    setLiveText(deck[index]?.accessibilityLabel ?? '')
  }, [advance, deck])

  useEffect(() => {
    const el = wrapRef.current as unknown as HTMLElement | null
    if (!el || typeof el.addEventListener !== 'function') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        next()
      }
    }
    // A click with no pointer behind it (detail 0) is a screen reader activating the button
    const onClick = (e: MouseEvent) => {
      if (e.detail === 0) next()
    }
    el.addEventListener('keydown', onKey)
    el.addEventListener('click', onClick)
    return () => {
      el.removeEventListener('keydown', onKey)
      el.removeEventListener('click', onClick)
    }
  }, [next])

  return (
    <View style={{ height, width: '100%' }}>
      <View
        ref={wrapRef}
        onLayout={onLayout}
        focusable
        accessible
        accessibilityRole="button"
        accessibilityLabel={card?.accessibilityLabel}
        testID={testID}
        style={{ height, width: '100%', backgroundColor: palette.surface }}
      >
        {width > 0 ? (
          <canvas
            ref={canvasRef}
            aria-hidden
            data-testid={testID ? `${testID}-canvas` : undefined}
            style={{ width, height, display: 'block', touchAction: 'none', cursor: 'grab' }}
          />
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
