/**
 * Draws the equipment step's stills with the figure's own renderer, on this machine's GPU:
 * headless Chrome, no simulator. Each piece once for each board: the cards' at 3.5 pixels to a point
 * on a 412 pt phone, the tiles' at three.
 *
 *   bun scripts/equipment-art/build.ts                 # all of them
 *   bun scripts/equipment-art/build.ts band box        # some
 *   bun scripts/equipment-art/build.ts weights         # the rack's dumbbells and kettlebells
 *
 * The pieces are in models.ts. Sizes here match components/screens/onboarding/EquipmentArt.tsx.
 * The rack's are in weightModels.ts: every weight of a kind on one sheet, with weights.json to say
 * where each one is (components/equipment/WeightArt.tsx).
 * Run it by hand after changing a piece or the figure's shading, and look at the app before you
 * commit: another GPU can move a pixel. Set CHROME_PATH to use another browser.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Scheme } from '../../lib/sportTokens'
import { bundle, openRunner } from '../exercise-figure/glow/browser'
import { MODELS, type Still } from './models'
import type { Sheet, SheetJob, StillApi, StillJob } from './page'
import type { WeightSheet } from './weightModels'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '../../assets/images/equipment')

type Shot = Omit<StillJob, 'still' | 'scheme'>
/** The gear tiles share one camera, one floor line and one still size. */
const tile = (width: number, height = width): Shot => ({
  width: 288,
  height: 174,
  yaw: 28,
  pitch: 16,
  fit: [width, height],
  floor: 24,
  line: 120,
})
const SHOTS: Record<Still, Shot> = {
  kit: { width: 540, height: 302, yaw: 0, pitch: 10, fit: [473, 290], back: 0.62, line: 227 },
  rack: { width: 540, height: 453, yaw: 28, pitch: 11, fit: [529, 436], line: 194 },
  dumbbell: tile(224),
  band: tile(210, 140),
  bench: tile(250, 140),
  kettlebell: tile(210, 146),
  pull_up_bar: tile(250, 154),
  box: tile(210, 130),
  medicine_ball: tile(140),
  suspension_trainer: tile(210, 132),
}

/** The rack's weights at three pixels to a point, the adjustable dumbbell at two: it is drawn larger. */
const SHEETS: Record<WeightSheet, Omit<SheetJob, 'sheet' | 'scheme'>> = {
  dumbbell: {
    // Seen from the end, the way they lie on a rack.
    yaw: 89.5,
    pitch: 1,
    scale: 765,
    width: 1200,
    weights: [
      2.5, 5, 7.5, 10, 12.5, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100,
    ],
  },
  kettlebell: {
    yaw: 0,
    pitch: 10,
    scale: 660,
    width: 1200,
    weights: [5, 9, 13, 18, 26, 35, 44, 53, 62, 70, 80, 88, 106],
  },
  // By how many plates hang on it.
  adjustable: {
    yaw: 48,
    pitch: 14,
    scale: 1100,
    width: 1500,
    weights: [2, 4, 6, 8, 10],
  },
}
const WEIGHTS = 'weights'

const names = process.argv.slice(2)
const unknown = names.filter((name) => name !== WEIGHTS && !(name in MODELS))
if (unknown.length) throw new Error(`No such still: ${unknown.join(', ')}`)

const code = await bundle(resolve(HERE, 'page.ts'), {
  name: 'one-piece',
  setup(build) {
    // The renderer draws the piece it is given in place of an athlete.
    build.onResolve({ filter: /^\.\/meshes$/ }, () => ({ path: resolve(HERE, 'mesh.ts') }))
  },
})
const chrome = await openRunner<StillApi>(code)
const BOARDS = [
  ['whiteboard', 'light'],
  ['chalkboard', 'dark'],
] satisfies [Scheme, string][]
let total = 0
function save(name: string, file: string) {
  const bytes = Buffer.from(file, 'base64')
  writeFileSync(resolve(OUT, name), bytes)
  total += bytes.length
  console.log(`${name}: ${bytes.length} bytes`)
}
const every = [...Object.keys(MODELS), WEIGHTS]
const wanted = names.length ? names : every
try {
  mkdirSync(OUT, { recursive: true })
  for (const still of wanted.filter((name) => name !== WEIGHTS) as Still[])
    for (const [scheme, board] of BOARDS)
      save(
        `${still.replaceAll('_', '-')}-${board}.webp`,
        await chrome.run('still', { ...SHOTS[still], still, scheme })
      )
  if (wanted.includes(WEIGHTS)) {
    const map: Partial<Record<WeightSheet, Omit<Sheet, 'file'>>> = {}
    for (const sheet of Object.keys(SHEETS) as WeightSheet[])
      for (const [scheme, board] of BOARDS) {
        const { file, ...rest } = await chrome.run('sheet', { ...SHEETS[sheet], sheet, scheme })
        save(`weights-${sheet}-${board}.webp`, file)
        // The same on both boards.
        map[sheet] = rest
      }
    writeFileSync(resolve(OUT, 'weights.json'), `${JSON.stringify(map)}\n`)
  }
} finally {
  await chrome.close()
}
console.log(`${total} bytes in all`)
