/** Chalk and marker for the browser's canvas. Native's are in skiaInk.ts. */
import {
  CHALK_PASSES,
  GRAIN_LAYERS,
  GRAIN_TILE,
  GRAIN_TILE_POINTS,
  GRAINS,
  NIB_ANGLE,
  NIB_STROKE_EXTRA,
  NIB_STROKE_SHARE,
  grainSize,
  lerp,
  nibStrokes,
  smooth,
  type ChalkGrain,
} from '../../lib/boardInk'
import type { Scheme } from '../../lib/sportTokens'

type Context = CanvasRenderingContext2D

/** The part of the board a drawing covers, in points. */
export interface InkRegion {
  x: number
  y: number
  width: number
  height: number
}

/** Sharper than this costs a phone more than the eye gets back from chalk. */
const MAX_DENSITY = 2

export function canvasDensity(): number {
  return Math.min(MAX_DENSITY, window.devicePixelRatio || 1)
}

/** Sizes a canvas for the screen and returns its context, one unit to the point. */
export function sizeCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  density = canvasDensity()
): Context | null {
  const context = canvas.getContext('2d')
  if (!context) return null
  const w = Math.ceil(width * density)
  const h = Math.ceil(height * density)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  context.setTransform(density, 0, 0, density, 0, 0)
  context.lineCap = 'round'
  context.lineJoin = 'round'
  return context
}

/**
 * Paints with the board's own tool. On the chalkboard `paint` runs once for the
 * chalk's body and once for the grains along its edges, each on its own sheet
 * that the slate's tooth then bites into; `extra` is how much wider that pass
 * draws. On the whiteboard it runs once, straight onto the board.
 */
export function createInk(scheme: Scheme) {
  const sheets = new Map<ChalkGrain, HTMLCanvasElement>()
  const patterns = new Map<ChalkGrain, CanvasPattern | null>()

  return function ink(
    board: Context,
    region: InkRegion,
    /** 1 for a full-screen drawing; smaller for a small one. */
    detail: number,
    paint: (context: Context, extra: number) => void
  ): void {
    if (region.width <= 0 || region.height <= 0) return
    if (scheme === 'whiteboard') {
      board.save()
      paint(board, 0)
      board.restore()
      return
    }
    const density = canvasDensity()
    for (const { grain, extra, alpha } of CHALK_PASSES) {
      let sheet = sheets.get(grain)
      if (!sheet) sheets.set(grain, (sheet = document.createElement('canvas')))
      const context = sizeCanvas(sheet, region.width, region.height, density)
      if (!context) return
      context.clearRect(0, 0, region.width, region.height)
      context.save()
      context.translate(-region.x, -region.y)
      paint(context, extra * detail)
      context.restore()

      if (!patterns.has(grain))
        patterns.set(grain, context.createPattern(grainTile(grain), 'repeat'))
      const pattern = patterns.get(grain)
      if (pattern) {
        const scale = (GRAIN_TILE_POINTS / GRAIN_TILE) * grainSize(detail)
        pattern.setTransform(new DOMMatrix([scale, 0, 0, scale, 0, 0]))
        context.save()
        context.globalCompositeOperation = 'destination-in'
        context.fillStyle = pattern
        context.fillRect(0, 0, region.width, region.height)
        context.restore()
      }
      board.save()
      board.globalAlpha = alpha
      board.drawImage(sheet, region.x, region.y, sheet.width / density, sheet.height / density)
      board.restore()
    }
  }
}

/**
 * One stroke of the chisel tip. `stroke` draws the current path; this repeats
 * it across the tip, which keeps its angle to the board however the drawing is
 * turned. `width` is in the drawing's own units.
 */
export function strokeWithNib(
  context: Context,
  width: number,
  detail: number,
  stroke: () => void
): void {
  const m = context.getTransform()
  const density = canvasDensity()
  const scale = Math.hypot(m.a, m.b) / density || 1
  const points = width * scale
  const { count, spread } = nibStrokes(points)
  context.lineWidth = width * NIB_STROKE_SHARE + (NIB_STROKE_EXTRA * detail) / scale
  for (let i = 0; i < count; i++) {
    const across = (i / (count - 1) - 0.5) * spread * density
    context.setTransform(
      m.a,
      m.b,
      m.c,
      m.d,
      m.e + Math.cos(NIB_ANGLE) * across,
      m.f + Math.sin(NIB_ANGLE) * across
    )
    stroke()
  }
  context.setTransform(m)
}

const tiles = new Map<ChalkGrain, HTMLCanvasElement>()

/** The slate's tooth as a see-through tile: solid where the chalk catches. */
function grainTile(grain: ChalkGrain): HTMLCanvasElement {
  const made = tiles.get(grain)
  if (made) return made
  const tile = document.createElement('canvas')
  tile.width = tile.height = GRAIN_TILE
  const context = tile.getContext('2d')
  if (context) {
    const image = context.createImageData(GRAIN_TILE, GRAIN_TILE)
    const { seed, threshold, softness } = GRAINS[grain]
    const total = new Float32Array(GRAIN_TILE * GRAIN_TILE)
    GRAIN_LAYERS.forEach(({ cells, share }, layer) => addNoise(total, cells, share, seed + layer))
    total.forEach((value, i) => {
      image.data[i * 4 + 3] = 255 * smooth((value - threshold) / softness + 0.5)
    })
    context.putImageData(image, 0, 0)
  }
  tiles.set(grain, tile)
  return tile
}

/** Adds smooth noise that repeats at the tile's edges. */
function addNoise(total: Float32Array, cells: number, share: number, seed: number): void {
  let state = seed * 7919 + 1
  const lattice = Float32Array.from({ length: cells * cells }, () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  })
  const columns = Array.from({ length: GRAIN_TILE }, (_, x) => {
    const at = (x / GRAIN_TILE) * cells
    const cell = Math.floor(at)
    return { cell, next: (cell + 1) % cells, blend: smooth(at - cell) }
  })
  for (let y = 0; y < GRAIN_TILE; y++) {
    const row = columns[y].cell * cells
    const below = columns[y].next * cells
    const down = columns[y].blend
    for (let x = 0; x < GRAIN_TILE; x++) {
      const { cell, next, blend } = columns[x]
      const top = lerp(lattice[row + cell], lattice[row + next], blend)
      const bottom = lerp(lattice[below + cell], lattice[below + next], blend)
      total[y * GRAIN_TILE + x] += lerp(top, bottom, down) * share
    }
  }
}
