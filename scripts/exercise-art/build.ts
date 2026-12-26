/**
 * Draws the still beside each exercise in a workout, with the figure's own renderer and motions, on
 * this machine's GPU: headless Chrome, no simulator. One file for each exercise, with both athletes
 * in layers (page.ts): the skin, and the rest for each board.
 *
 *   bun scripts/exercise-art/build.ts                    # all of them, and the list the app reads
 *   bun scripts/exercise-art/build.ts plank back_squat   # some
 *   bun scripts/exercise-art/build.ts --sheet out.html   # one page to look at, writes no stills
 *   bun scripts/exercise-art/build.ts --sheet out.html --phases plank   # ten moments of each
 *
 * The poses are in poses.ts. Run it by hand after adding an exercise or changing a pose, a motion
 * or the figure's shading, and look at the sheet before you commit: another GPU can move a pixel.
 * Set CHROME_PATH to use another browser.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { DEFAULT_SKIN_TONE, SKIN_TONES, skinToneHexes } from '../../lib/exerciseFigure/skinTone'
import {
  STRIP_ATHLETES,
  stripCell,
  stripSize,
  type StripLayer,
} from '../../lib/exercisePictureStrip'
import { bundle, openRunner, type Runner } from '../exercise-figure/glow/browser'
import type { StillApi } from './page'
import { POSES } from './poses'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../assets/images/exercises')
const LIST = resolve(HERE, '../../lib/exercisePictures.ts')
/** Over three pixels to a point on a row, at 46 points. */
const SIZE = 144

const GROUNDS = [
  ['whiteboard', '#f4f1ee'],
  ['chalkboard', '#181512'],
] as const

const { values, positionals } = parseArgs({
  options: { sheet: { type: 'string' }, phases: { type: 'boolean' } },
  allowPositionals: true,
})
const unknown = positionals.filter((slug) => !(slug in POSES))
if (unknown.length) throw new Error(`No pose in poses.ts: ${unknown.join(', ')}`)
const slugs = positionals.length ? positionals : Object.keys(POSES)

const fileName = (slug: string) => `${slug.replaceAll('_', '-')}.webp`

/** A page of every still at 54 points: both athletes on both boards, each in another skin tone. */
async function sheet(chrome: Runner<StillApi>, phases: boolean) {
  const [width, column] = phases ? [110, 1160] : [54, 230]
  const strip = stripSize(width)
  const cells: string[] = []
  for (const slug of slugs) {
    const pose = POSES[slug]
    const moments = phases
      ? Array.from({ length: 10 }, (_, i) => ({ ...pose, phase: i / 10 }))
      : [pose]
    const images: string[] = []
    for (const moment of moments) {
      const file = await chrome.run('strip', { slug, pose: moment, size: SIZE })
      const src = `data:image/webp;base64,${file}`
      for (const athlete of phases ? STRIP_ATHLETES.slice(0, 1) : STRIP_ATHLETES)
        for (const [scheme, ground] of phases ? GROUNDS.slice(0, 1) : GROUNDS) {
          const tone = phases ? DEFAULT_SKIN_TONE : SKIN_TONES[images.length + 1]
          const at = (layer: StripLayer) => {
            const { left, top } = stripCell(athlete, layer, width)
            return `${-left}px ${-top}px/${strip.width}px ${strip.height}px`
          }
          images.push(
            `<b style="background:${ground}"><i style="background:${skinToneHexes(tone)[1]};mask:url(${src}) ${at('skin')}"></i><i style="background:url(${src}) ${at(scheme)}"></i></b>`
          )
        }
    }
    cells.push(`<div><p>${slug}</p>${images.join('')}</div>`)
  }
  return `<style>body{margin:8px;font:12px sans-serif;display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(${column}px,1fr))}p{margin:2px 0}b{display:inline-block;position:relative;width:${width}px;height:${width}px;border-radius:8px;margin-right:3px;overflow:hidden}i{position:absolute;inset:0;width:100%;height:100%}</style>${cells.join('')}`
}

const chrome = await openRunner<StillApi>(
  await bundle(resolve(HERE, 'page.ts'), { name: 'none', setup() {} })
)
try {
  if (values.sheet) {
    writeFileSync(values.sheet, await sheet(chrome, !!values.phases))
  } else {
    mkdirSync(OUT, { recursive: true })
    let total = 0
    for (const slug of slugs) {
      const strip = await chrome.run('strip', { slug, pose: POSES[slug], size: SIZE })
      const bytes = Buffer.from(strip, 'base64')
      writeFileSync(resolve(OUT, fileName(slug)), bytes)
      total += bytes.length
    }
    console.log(`${slugs.length} exercises, ${Math.round(total / 1024)} KB`)
  }
} finally {
  await chrome.close()
}

if (!values.sheet) {
  const all = Object.keys(POSES).sort()
  const kept = new Set(all.map(fileName))
  for (const file of readdirSync(OUT)) if (!kept.has(file)) rmSync(resolve(OUT, file))
  const drawn = new Set(readdirSync(OUT))
  const missing = all.filter((slug) => !drawn.has(fileName(slug)))
  if (missing.length) throw new Error(`Draw these too: ${missing.join(' ')}`)
  const entry = (slug: string) =>
    `  ${/^[a-z]/.test(slug) ? slug : `'${slug}'`}: require('../assets/images/exercises/${fileName(slug)}'),`
  writeFileSync(
    LIST,
    `// Written by scripts/exercise-art/build.ts. Don't edit it: change poses.ts and run the script.
import type { ImageSourcePropType } from 'react-native'

/** Each exercise's stills by its slug, all in one file: exercisePictureStrip.ts says where. */
export const EXERCISE_PICTURES: Readonly<Record<string, ImageSourcePropType>> = {
${all.map(entry).join('\n')}
}
`
  )
}
