/**
 * The exercise figure's colours: Chalk-Rub Pastel, derived from the athlete's sport and scheme
 * (docs/exercise-figure/README.md, "Colour"). Pure: no React, no GPU.
 *
 * The renderer takes these as a uniform (`FigureRenderer.setPalette`), so a sport, scheme or
 * earned-kit change never recompiles a shader.
 */
import {
  HUE,
  maxChroma,
  resolveSportSlug,
  sportTheme,
  type Scheme,
  type Sport,
} from '../sportTokens'
import { oklchToHex } from '../oklch'

export interface FigurePalette {
  /** True on the Whiteboard (dry-erase wash, dark ink lines); false on the Chalkboard. */
  lightBg: boolean
  /** The board behind the figure. The host surface uses the same colour. */
  bg: string
  /** The outer rim round the silhouette. */
  line: string
  /** The inner contour lines. */
  inner: string
  /** The floor line. */
  ground: string
  skin: string
  top: string
  shorts: string
  shoe: string
  sole: string
  sock: string
  /** The loaded part of a prop (kettlebell bell, barbell plates). */
  load: string
  /** A prop's handle or bar. */
  handle: string
}

/** Earned-kit colours. They replace the sport's after derivation. */
export type FigureKitOverrides = Partial<
  Pick<FigurePalette, 'top' | 'shorts' | 'shoe' | 'sole' | 'sock'>
>

/** The eight fill slots, in the shader's Palette order after bg, line, inner, ground. */
export const FILL_SLOTS = [
  'skin',
  'top',
  'shorts',
  'shoe',
  'sole',
  'sock',
  'load',
  'handle',
] as const

/** Floats in the packed Palette uniform: 12 vec4f (192 bytes). */
export const PALETTE_FLOATS = 48

/** Below this composited OKLab distance from the skin, a jersey is boosted to its sport's hue. */
export const JERSEY_MIN_DELTA_E = 0.105

/** Above this sRGB luma, a fill's seams are charcoal on the Chalkboard (white shoes, socks). */
export const DARK_SEAM_LUMA = 0.85

/** Chalk-rub coverage the jersey/skin separation is judged at (dark, light). */
export const JUDGED_COVERAGE = { dark: 0.77, light: 0.8 } as const

function rgb255(hex: string): [number, number, number] {
  const m = hex.trim().match(/^#([0-9a-f]{6})$/i)
  if (!m) throw new Error(`Unsupported color: ${hex}`)
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as [number, number, number]
}

/** sRGB 0..1 channels of a #rrggbb colour (no linearisation: the swapchain is not sRGB). */
export function hexRgb(hex: string): [number, number, number] {
  return rgb255(hex).map((v) => v / 255) as [number, number, number]
}

/**
 * Linear interpolation of two #rrggbb colours per 0–255 sRGB channel: t = 0 gives `a`, t = 1
 * gives `b`. (Not `sportTokens.blendHex`, whose arguments run the other way.)
 */
export function lerpHex(a: string, b: string, t: number): string {
  const x = rgb255(a)
  const y = rgb255(b)
  return (
    '#' +
    x
      .map((v, i) => Math.round(v + (y[i] - v) * t))
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  )
}

function oklab(hex: string): [number, number, number] {
  const lin = hexRgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const [r, g, b] = lin
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/** Euclidean distance between two #rrggbb colours in OKLab. */
export function oklabDeltaE(a: string, b: string): number {
  const p = oklab(a)
  const q = oklab(b)
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
}

/** Relative luma of the sRGB-encoded channels, 0..1. */
export function slotLuma(hex: string): number {
  const [r, g, b] = hexRgb(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** How far a jersey reads from the skin once both are rubbed into the board. */
export function jerseySkinDeltaE(
  p: Pick<FigurePalette, 'bg' | 'top' | 'skin' | 'lightBg'>
): number {
  const cov = p.lightBg ? JUDGED_COVERAGE.light : JUDGED_COVERAGE.dark
  return oklabDeltaE(lerpHex(p.bg, p.top, cov), lerpHex(p.bg, p.skin, cov))
}

/**
 * The figure's colours for a sport (slug, display name or legacy alias) on a scheme. A jersey
 * too close to the skin (the warm and tan sports on the Chalkboard) is lifted to its sport's own
 * hue at full lightness, with slate shorts; `overrides` (earned kit) apply last.
 */
export function deriveFigurePalette(
  sport: Sport | string,
  scheme: Scheme,
  overrides?: FigureKitOverrides
): FigurePalette {
  const slug = resolveSportSlug(sport)
  const theme = sportTheme(slug, scheme)
  const dark = scheme === 'chalkboard'
  const bg = theme.instrumentBackground.hex
  const marker = theme.marker.hex
  const skin = dark ? '#eab992' : '#dfaa82'

  const rawTop = lerpHex(marker, '#ffffff', dark ? 0.14 : 0.08)
  const needsBoost =
    jerseySkinDeltaE({ bg, top: rawTop, skin, lightBg: !dark }) < JERSEY_MIN_DELTA_E
  let top: string
  let shorts: string
  let sole: string
  if (!needsBoost) {
    top = rawTop
    shorts = lerpHex(marker, dark ? '#110c08' : '#1a1613', dark ? 0.48 : 0.34)
    sole = marker
  } else {
    const h = HUE[slug]
    top = oklchToHex(0.68, 0.96 * maxChroma(0.68, h), h)
    shorts = dark ? '#303642' : '#282d38'
    sole = top
  }

  return {
    lightBg: !dark,
    bg,
    line: dark ? theme.chalk.hex : '#ffffff',
    inner: dark ? theme.chalk.hex : theme.ink.hex,
    ground: dark ? '#3a332b' : '#b8afa4',
    skin,
    top: overrides?.top ?? top,
    shorts: overrides?.shorts ?? shorts,
    shoe: overrides?.shoe ?? '#ffffff',
    sole: overrides?.sole ?? sole,
    sock: overrides?.sock ?? '#f8f4ee',
    load: dark ? '#9a9186' : '#58524b',
    handle: dark ? '#c4bcb0' : '#7a746c',
  }
}

/**
 * The Palette uniform: 12 vec4f of sRGB 0..1. bg.w = 1 on the Whiteboard; a fill slot's w = 1
 * when its seams are charcoal (pale material on the Chalkboard). Writes into `out` when given.
 */
export function packPalette(
  p: FigurePalette,
  out = new Float32Array(PALETTE_FLOATS)
): Float32Array {
  const put = (slot: number, hex: string, w: number) => {
    const [r, g, b] = hexRgb(hex)
    out[slot * 4] = r
    out[slot * 4 + 1] = g
    out[slot * 4 + 2] = b
    out[slot * 4 + 3] = w
  }
  put(0, p.bg, p.lightBg ? 1 : 0)
  put(1, p.line, 0)
  put(2, p.inner, 0)
  put(3, p.ground, 0)
  FILL_SLOTS.forEach((key, i) => {
    const hex = p[key]
    put(4 + i, hex, !p.lightBg && slotLuma(hex) > DARK_SEAM_LUMA ? 1 : 0)
  })
  return out
}
