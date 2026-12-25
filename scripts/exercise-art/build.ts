/**
 * Draws the still beside each exercise in a workout, with the figure's own renderer and motions, on
 * this machine's GPU: headless Chrome, no simulator. Each exercise once for each athlete, in
 * layers (page.ts): the skin, and the rest for each board.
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
import type { Athlete } from '../../lib/exerciseFigure/athlete'
import { DEFAULT_SKIN_TONE, SKIN_TONES, skinToneHexes } from '../../lib/exerciseFigure/skinTone'
import { bundle, openRunner, type Runner } from '../exercise-figure/glow/browser'
import type { StillApi } from './page'
import { POSES } from './poses'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../assets/images/exercises')
const LIST = resolve(HERE, '../../lib/exercisePictures.ts')
/** Over three pixels to a point on a row, at 46 points. */
const SIZE = 144

const ATHLETES: readonly Athlete[] = ['standard', 'female']
const LAYERS = { skin: 'skin', whiteboard: 'light', chalkboard: 'dark' } as const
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

const fileName = (slug: string, athlete: Athlete, layer: string) =>
  `${slug.replaceAll('_', '-')}-${athlete}-${layer}.webp`

/** A page of every still at 54 points: both athletes on both boards, each in another skin tone. */
async function sheet(chrome: Runner<StillApi>, phases: boolean) {
  const cells: string[] = []
  for (const slug of slugs) {
    const pose = POSES[slug]
    const jobs = phases
      ? Array.from({ length: 10 }, (_, i) => ({
          athlete: ATHLETES[0],
          pose: { ...pose, phase: i / 10 },
        }))
      : ATHLETES.map((athlete) => ({ athlete, pose }))
    const images: string[] = []
    for (const job of jobs) {
      const still = await chrome.run('still', { ...job, slug, size: SIZE })
      for (const [scheme, ground] of phases ? GROUNDS.slice(0, 1) : GROUNDS) {
        const tone = phases ? DEFAULT_SKIN_TONE : SKIN_TONES[images.length + 1]
        const src = (layer: string) => `data:image/webp;base64,${layer}`
        images.push(
          `<b style="background:${ground}"><i style="background:${skinToneHexes(tone)[1]};mask:url(${src(still.skin)}) 0/100%"></i><img src="${src(still[scheme])}"></b>`
        )
      }
    }
    cells.push(`<div><p>${slug}</p>${images.join('')}</div>`)
  }
  const [width, column] = phases ? [110, 1160] : [54, 230]
  return `<style>body{margin:8px;font:12px sans-serif;display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(${column}px,1fr))}p{margin:2px 0}b{display:inline-block;position:relative;width:${width}px;height:${width}px;border-radius:8px;margin-right:3px;overflow:hidden}i,img{position:absolute;inset:0;width:100%;height:100%}</style>${cells.join('')}`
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
    for (const slug of slugs)
      for (const athlete of ATHLETES) {
        const still = await chrome.run('still', { slug, athlete, pose: POSES[slug], size: SIZE })
        for (const layer of Object.keys(LAYERS) as (keyof typeof LAYERS)[]) {
          const bytes = Buffer.from(still[layer], 'base64')
          writeFileSync(resolve(OUT, fileName(slug, athlete, LAYERS[layer])), bytes)
          total += bytes.length
        }
      }
    console.log(`${slugs.length} exercises, ${Math.round(total / 1024)} KB`)
  }
} finally {
  await chrome.close()
}

if (!values.sheet) {
  const all = Object.keys(POSES).sort()
  const layers = Object.entries(LAYERS)
  const kept = new Set(
    all.flatMap((slug) =>
      ATHLETES.flatMap((athlete) => layers.map(([, layer]) => fileName(slug, athlete, layer)))
    )
  )
  for (const file of readdirSync(OUT)) if (!kept.has(file)) rmSync(resolve(OUT, file))
  const files = (slug: string, athlete: Athlete) =>
    layers.map(
      ([layer, name]) =>
        `      ${layer}: require('../assets/images/exercises/${fileName(slug, athlete, name)}'),`
    )
  const entry = (slug: string) => [
    `  ${/^[a-z]/.test(slug) ? slug : `'${slug}'`}: {`,
    ...ATHLETES.flatMap((athlete) => [`    ${athlete}: {`, ...files(slug, athlete), '    },']),
    '  },',
  ]
  writeFileSync(
    LIST,
    `// Written by scripts/exercise-art/build.ts. Don't edit it: change poses.ts and run the script.
import type { ImageSourcePropType } from 'react-native'
import type { Athlete } from './exerciseFigure/athlete'
import type { Scheme } from './sportTokens'

/** The bare skin, to be tinted, and what goes over it on each board. */
export type ExercisePictureLayers = Readonly<Record<Scheme | 'skin', ImageSourcePropType>>

/** The still of each exercise that can be on a workout's rows, by its slug. */
export const EXERCISE_PICTURES: Readonly<
  Record<string, Readonly<Record<Athlete, ExercisePictureLayers>>>
> = {
${all.flatMap(entry).join('\n')}
}
`
  )
}
