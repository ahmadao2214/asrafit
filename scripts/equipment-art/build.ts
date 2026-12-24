/**
 * Draws the equipment step's stills with the figure's own renderer, on this machine's GPU:
 * headless Chrome, no simulator. Each piece once for each board, at three pixels to a point.
 *
 *   bun scripts/equipment-art/build.ts                 # all of them
 *   bun scripts/equipment-art/build.ts band box        # some
 *
 * The pieces are in models.ts. Sizes here match components/screens/onboarding/EquipmentArt.tsx.
 * Run it by hand after changing a piece or the figure's shading, and look at the app before you
 * commit: another GPU can move a pixel. Set CHROME_PATH to use another browser.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Scheme } from '../../lib/sportTokens'
import { bundle, openPage } from '../exercise-figure/glow/browser'
import { MODELS, type Still } from './models'
import type { StillApi, StillJob } from './page'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = process.env.OUT ?? resolve(HERE, '../../assets/images/equipment')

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
  kit: { width: 429, height: 240, yaw: 0, pitch: 10, fit: [376, 230], back: 0.62, line: 180 },
  rack: { width: 429, height: 360, yaw: 28, pitch: 11, fit: [420, 346], line: 154 },
  dumbbell: tile(224),
  band: tile(210, 140),
  bench: tile(250, 140),
  kettlebell: tile(210, 146),
  pull_up_bar: tile(250, 146),
  box: tile(210, 130),
  medicine_ball: tile(140),
  suspension_trainer: tile(210, 132),
}

const names = process.argv.slice(2)
const unknown = names.filter((name) => !(name in MODELS))
if (unknown.length) throw new Error(`No such still: ${unknown.join(', ')}`)

const code = await bundle(resolve(HERE, 'page.ts'), {
  name: 'one-piece',
  setup(build) {
    // The renderer draws the piece it is given in place of an athlete.
    build.onResolve({ filter: /^\.\/meshes$/ }, () => ({ path: resolve(HERE, 'mesh.ts') }))
  },
})
const { browser, page } = await openPage(code)
let total = 0
try {
  mkdirSync(OUT, { recursive: true })
  for (const still of (names.length ? names : Object.keys(MODELS)) as Still[])
    for (const [scheme, board] of [
      ['whiteboard', 'light'],
      ['chalkboard', 'dark'],
    ] satisfies [Scheme, string][]) {
      const file = await page.evaluate(
        (job) => (globalThis as unknown as { figure: StillApi }).figure.still(job),
        { ...SHOTS[still], still, scheme }
      )
      const bytes = Buffer.from(file, 'base64')
      const name = `${still.replaceAll('_', '-')}-${board}.webp`
      writeFileSync(resolve(OUT, name), bytes)
      total += bytes.length
      console.log(`${name}: ${bytes.length} bytes`)
    }
} finally {
  await browser.close()
}
console.log(`${total} bytes in all`)
