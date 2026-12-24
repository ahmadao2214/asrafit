/**
 * Muscle glow gate: draws the real figure on this machine's GPU (headless Chrome, no simulator)
 * and checks how the glow fades. See docs/muscle-glow/SPEC.md.
 *
 *   bun scripts/exercise-figure/glow-check.ts --clips lunge,jog
 *   bun scripts/exercise-figure/glow-check.ts --clips lunge --same-as /path/to/another/checkout
 *   bun scripts/exercise-figure/glow-check.ts --shard 1/20     # a part, or --all for everything
 *
 * - snaps (the default): with the pose held, each 0.02 step of glow from 0.998 to 0 moves no
 *   pixel by more than 24 of 255. An outline that switches instead of fading fails it. Both sides
 *   together, then each side alone, on every clip that lights a muscle, for both athletes. The
 *   pose is the clip's key phase and two more points of the loop, so limbs cross on screen. The
 *   last is seen from another side, because athletes can turn the figure.
 * - start: the one step from a still, lit in full, to moving glow (0.998) changes under 0.1% of
 *   the pixels by more than that: stray dots, never an outline.
 * - sides: in a few symmetrical poses, one side alone looks like both together on its own half of
 *   the body, and like no effort on the other. The core and lower back stay lit on both.
 * - `--same-as`: every clip and all of Step 6 draw exactly what the other checkout draws.
 *   Its node_modules can be a link to this one's.
 *
 * Run it by hand on the exercises you changed. It is not part of CI (Azhar, 2026-12-23): the full
 * set passed once, for #506. A full run draws about 150,000 frames, and a laptop has restarted in
 * the middle of one.
 *
 * Set CHROME_PATH to use a browser other than the installed Chrome.
 */
import { MUSCLE_PROFILES, MUSCLE_PROFILE_BY_SLUG } from '../../lib/exerciseFigure/chalk/muscles'
import { payoffChainFor } from '../../lib/exerciseFigure/chalk/payoffSequence'
import {
  FIGURE_CLIP_BY_SLUG,
  FIGURE_KEY_PHASE,
  teachingClipForSlug,
} from '../../lib/exerciseFigure/clips'
import { ALL_SPORTS } from '../../lib/sportTokens'
import { openFigure, type Figure } from './glow/browser'
import type { DemoJob, Frame, Jump, PayoffJob } from './glow/page'

/** Poses with the left and right of the body apart: legs, chest, back, arms. */
const SYMMETRICAL = ['back_squat', 'bench_press', 'pull_up', 'overhead_press']
/** Lights the core and lower back alone, which work on both sides at once. */
const MIDDLE = 'pallof_press'
/** Pixels, of front and back view together, that a resting side changes at least. The four poses
 * above change 1,100 to 4,100. */
const RESTING = 500

const STEP = 0.02
const TOP = 0.998
const LIMIT = 24
const START_SHARE = 0.001
const WIDTH = 420
const ATHLETES = ['standard', 'female'] as const
const SIDES = { both: [1, 1], left: [1, 0], right: [0, 1] } as const

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const only = argument('--clips')?.split(',')
const [shard, shards] = (argument('--shard') ?? '1/1').split('/').map(Number)
if (!only && !argument('--shard') && !process.argv.includes('--all'))
  throw new Error('Name the exercises with --clips. --shard 1/20 draws a part, --all everything.')
const mine = <T>(jobs: readonly T[]) => jobs.filter((_, i) => i % shards === shard - 1)

/** Each clip the app shows, with one exercise that uses it. */
const slugs = new Map<string, string>()
for (const slug of Object.keys(FIGURE_CLIP_BY_SLUG)) {
  const clip = teachingClipForSlug(slug)
  if (clip && !slugs.has(clip)) slugs.set(clip, slug)
}
const unknown = only?.filter((clip) => !slugs.has(clip)) ?? []
if (unknown.length) throw new Error(`Not shown in the app: ${unknown.join(', ')}`)
const gone = [...SYMMETRICAL, MIDDLE].filter((clip) => !slugs.has(clip))
if (gone.length) throw new Error(`The sides check needs other clips for: ${gone.join(', ')}`)
const demos = [...slugs]
  .filter(([clip]) => !only || only.includes(clip))
  .flatMap(([clip, slug]) => ATHLETES.map((athlete) => ({ clip, slug, athlete })))
const poses = (clip: string) => {
  const key = FIGURE_KEY_PHASE[clip] ?? 0
  return [key, (key + 1 / 3) % 1, (key + 2 / 3) % 1]
}
/** One sport and category for each of Step 6's chains. No sport ('') plays the category's own. */
const chains = new Map<string, { sport: string; categoryId: number }>()
for (const sport of [...ALL_SPORTS, ''])
  for (const categoryId of [1, 2, 3, 4]) {
    const chain = payoffChainFor(sport, categoryId)
    if (!chains.has(chain)) chains.set(chain, { sport, categoryId })
  }

/** Says how far a long run is, so a stuck one shows. */
function progress(total: number) {
  const began = Date.now()
  let done = 0
  return (what: string) => {
    if (++done % 10 === 0 || done === total)
      console.log(`${done}/${total}, ${Math.round((Date.now() - began) / 1000)} s: ${what}`)
  }
}

async function sameAs(root: string): Promise<string[]> {
  const loops: [string, DemoJob][] = demos.map((demo) => {
    const [key, ...rest] = poses(demo.clip)
    const frames: Frame[] = [
      { phase: key, still: true },
      ...rest.map((phase) => ({ phase })),
      { phase: key, azimuth: 140 },
    ]
    return [`${demo.clip} (${demo.athlete})`, { ...demo, width: WIDTH, frames }]
  })
  const size = { width: 400, height: 480, fps: 30 }
  // Seven seconds each, one at a time: software Chrome tends to hang on a long unbroken run.
  const payoffs = [...chains].flatMap(([chain, sport]) =>
    ATHLETES.map((athlete): [string, PayoffJob[]] => [
      `Step 6 ${chain} (${athlete})`,
      Array.from({ length: 7 }, (_, s) => ({
        ...sport,
        athlete,
        ...size,
        from: s * size.fps,
        to: (s + 1) * size.fps,
      })),
    ])
  )
  const draw = async (figure: Figure) => {
    const seen = new Map<string, string[]>()
    const steps = only ? [] : mine(payoffs)
    const tell = progress(mine(loops).length + steps.length)
    for (const [name, job] of mine(loops)) {
      seen.set(name, await figure.run('hashes', job))
      tell(name)
    }
    for (const [name, seconds] of steps) {
      const frames: string[] = []
      for (const second of seconds) frames.push(...(await figure.run('payoffHashes', second)))
      const [first, second] = [0, 1].map((s) => frames.slice(s * size.fps, (s + 1) * size.fps))
      if (first.join() === second.join()) throw new Error(`${name} did not move on after a second`)
      seen.set(name, frames)
      tell(name)
    }
    await figure.close()
    return seen
  }
  const here = await draw(await openFigure())
  const there = await draw(await openFigure(root))
  const wrong: string[] = []
  let frames = 0
  for (const [name, a] of here) {
    const b = there.get(name) ?? []
    frames += a.length
    const bad = a.filter((hash, i) => hash !== b[i]).length
    if (bad || a.length !== b.length) wrong.push(`${name}: ${bad} of ${a.length} frames differ`)
  }
  console.log(`${here.size} motions, ${frames} frames compared`)
  return wrong
}

async function snaps(): Promise<string[]> {
  const glows = [1]
  for (let glow = TOP; glow > 0; glow -= STEP) glows.push(glow)
  glows.push(0)
  const lit = demos.filter(({ slug }) => {
    const { primary, supporting } = MUSCLE_PROFILES[MUSCLE_PROFILE_BY_SLUG[slug]]
    return primary.length + supporting.length > 0
  })
  const figure = await openFigure()
  const wrong: string[] = []
  let fades = 0
  let most = 0
  let leaving = 0
  const tell = progress(mine(lit).length)
  for (const demo of mine(lit)) {
    for (const [side, [left, right]] of Object.entries(SIDES))
      for (const phase of poses(demo.clip)) {
        const azimuth = phase === poses(demo.clip)[2] ? 140 : 0
        const frames = glows.map((g): Frame => ({ phase, azimuth, glow: [left * g, right * g] }))
        const [start, ...fade] = await figure.run('jumps', { ...demo, width: WIDTH, frames })
        const worst = fade.reduce((a: Jump, b: Jump) => (b.change > a.change ? b : a))
        fades++
        most = Math.max(most, worst.change)
        leaving = Math.max(leaving, start.share)
        const where = `${demo.clip} (${demo.athlete}, ${side}, phase ${phase.toFixed(2)})`
        if (start.share > START_SHARE)
          wrong.push(`${where}: ${(start.share * 100).toFixed(2)}% of pixels jump leaving a still`)
        if (worst.change > LIMIT)
          wrong.push(
            `${where}: ${worst.change} ` +
              `at glow ${glows[fade.indexOf(worst) + 1].toFixed(3)}, pixel ${worst.x},${worst.y}`
          )
      }
    tell(`${demo.clip} (${demo.athlete})`)
  }
  const symmetrical = demos.filter(({ clip }) => clip === MIDDLE || SYMMETRICAL.includes(clip))
  for (const demo of mine(symmetrical)) {
    const { left, right } = await figure.run('sides', {
      ...demo,
      width: WIDTH,
      phase: FIGURE_KEY_PHASE[demo.clip] ?? 0,
    })
    const [own, other] = [left.left + right.right, Math.min(left.right, right.left)]
    const name = `${demo.clip} (${demo.athlete})`
    console.log(`${name}: one side alone changes ${own} pixels on its half, ${other} on the other`)
    if (own) wrong.push(`${name}: ${own} pixels of the working side went out`)
    if (demo.clip === MIDDLE ? left.right + right.left : other < RESTING)
      wrong.push(`${name}: the resting side changed ${left.right} and ${right.left} pixels`)
  }
  await figure.close()
  console.log(`${fades} fades, biggest step ${most} of 255 (limit ${LIMIT})`)
  console.log(`Leaving a still: at most ${(leaving * 100).toFixed(3)}% of pixels jump`)
  return wrong
}

const root = argument('--same-as')
const wrong = root ? await sameAs(root) : await snaps()
for (const line of wrong) console.error(line)
console.log(wrong.length ? `FAILED: ${wrong.length}` : 'Passed')
process.exit(wrong.length ? 1 : 0)
