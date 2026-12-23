/** Chalk and marker for native, in Skia. The browser's are in webInk.ts. */
import {
  BlendMode,
  FilterMode,
  MipmapMode,
  Skia,
  TileMode,
  type SkCanvas,
  type SkRect,
  type SkShader,
} from '@shopify/react-native-skia'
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
  nibStrokes,
  type ChalkGrain,
} from '../../lib/boardInk'

/** The slate's tooth: three sizes of noise that repeat at the tile's edges. */
const GRAIN_SKSL = `
uniform float3 cells;
uniform float3 shares;
uniform float seed;
uniform float threshold;
uniform float softness;

float hash(float2 p) {
  float3 q = fract(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(float2 at, float count, float layer) {
  float2 cell = floor(at);
  float2 next = mod(cell + 1.0, count);
  float2 k = fract(at);
  k = k * k * (3.0 - 2.0 * k);
  float2 shift = float2(layer);
  float top = mix(hash(cell + shift), hash(float2(next.x, cell.y) + shift), k.x);
  float bottom = mix(hash(float2(cell.x, next.y) + shift), hash(next + shift), k.x);
  return mix(top, bottom, k.y);
}

half4 main(float2 xy) {
  float2 uv = xy / ${GRAIN_TILE}.0;
  float v = noise(uv * cells.x, cells.x, seed) * shares.x
    + noise(uv * cells.y, cells.y, seed + 211.0) * shares.y
    + noise(uv * cells.z, cells.z, seed + 431.0) * shares.z;
  float a = clamp((v - threshold) / softness + 0.5, 0.0, 1.0);
  return half4(half(a * a * (3.0 - 2.0 * a)));
}`

/** The tooth for each pass over the chalk, or null where Skia can't make it: then the chalk is plain. */
export type ChalkTooth = Readonly<Record<ChalkGrain, SkShader>> | null

const teeth = new Map<number, ChalkTooth>()

/** Made once per `detail` (1 for a full-screen drawing, smaller for a small one). */
export function chalkTooth(detail: number): ChalkTooth {
  let tooth = teeth.get(detail)
  if (tooth === undefined) {
    const body = grainShader('body', detail)
    const edge = grainShader('edge', detail)
    tooth = body && edge ? { body, edge } : null
    teeth.set(detail, tooth)
  }
  return tooth
}

function grainShader(grain: ChalkGrain, detail: number): SkShader | null {
  const effect = Skia.RuntimeEffect.Make(GRAIN_SKSL)
  const surface = Skia.Surface.Make(GRAIN_TILE, GRAIN_TILE)
  if (!effect || !surface) return null
  const { seed, threshold, softness } = GRAINS[grain]
  const paint = Skia.Paint()
  paint.setShader(
    effect.makeShader([
      ...GRAIN_LAYERS.map((layer) => layer.cells),
      ...GRAIN_LAYERS.map((layer) => layer.share),
      seed,
      threshold,
      softness,
    ])
  )
  surface.getCanvas().drawPaint(paint)
  surface.flush()
  const scale = (GRAIN_TILE_POINTS / GRAIN_TILE) * grainSize(detail)
  return surface
    .makeImageSnapshot()
    .makeShaderOptions(
      TileMode.Repeat,
      TileMode.Repeat,
      FilterMode.Linear,
      MipmapMode.None,
      Skia.Matrix().scale(scale, scale)
    )
}

/**
 * Chalk: `paint` runs once for its body and once for the grains along its
 * edges, and the slate's tooth bites into each. `extra` is how much wider that
 * pass draws. Runs on either thread.
 */
export function inkInChalk(
  canvas: SkCanvas,
  region: SkRect,
  tooth: ChalkTooth,
  detail: number,
  paint: (canvas: SkCanvas, extra: number) => void
): void {
  'worklet'
  for (const { grain, extra, alpha } of CHALK_PASSES) {
    const sheet = Skia.Paint()
    sheet.setAlphaf(alpha)
    canvas.saveLayer(sheet, region)
    paint(canvas, extra * detail)
    if (tooth) {
      const bite = Skia.Paint()
      bite.setShader(tooth[grain])
      bite.setBlendMode(BlendMode.DstIn)
      canvas.drawRect(region, bite)
    }
    canvas.restore()
  }
}

/**
 * One stroke of the chisel tip: `stroke` draws the line again across the tip.
 * `points` is the line's width on screen, `scale` how much the drawing is
 * enlarged and `turn` how far it is rotated, in radians, so the tip keeps its
 * angle to the board. `stroke` gets each pass's width in the drawing's units.
 */
export function strokeWithNib(
  canvas: SkCanvas,
  points: number,
  scale: number,
  turn: number,
  detail: number,
  stroke: (width: number) => void
): void {
  'worklet'
  const { count, spread } = nibStrokes(points)
  const width = (points * NIB_STROKE_SHARE + NIB_STROKE_EXTRA * detail) / scale
  const dx = Math.cos(NIB_ANGLE - turn) / scale
  const dy = Math.sin(NIB_ANGLE - turn) / scale
  for (let i = 0; i < count; i++) {
    const across = (i / (count - 1) - 0.5) * spread
    canvas.save()
    canvas.translate(dx * across, dy * across)
    stroke(width)
    canvas.restore()
  }
}
