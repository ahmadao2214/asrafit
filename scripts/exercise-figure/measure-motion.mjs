// Experiment table for docs/exercise-figure/motion-format.md.
//
//   bun scripts/exercise-figure/measure-motion.mjs <data dir>
//
// Runs with bun because the shipped format is measured through the app's TypeScript
// decoder (lib/exerciseFigure/motion), not the encoder's own reconstruction.
// For every encoding and clip it sweeps the error budget and reports the smallest file
// whose max joint error stays under 1 mm, then the shipped setting, then the most
// accurate shipped-format file that still fits in 3 KB.

import fs from 'node:fs'
import path from 'node:path'
import { encodeMotion, loadClip, loopLength } from './motion-codec.mjs'
import {
  encodeEveryFrame,
  encodeLocalRotations,
  encodePositionKeys,
} from './motion-experiments.mjs'
import { measure } from './motion-metrics.mjs'
import {
  createFrameInputs,
  decodeMotion,
  sampleMotion,
} from '../../lib/exerciseFigure/motion/index.ts'

const SHIPPED_TOL_MM = 0.4
const LIMIT_MM = 1
const BUDGET = 3072

/** Shipped format, decoded by the app's decoder and sampled at each frame time. */
function encodeShipped(clip, tol) {
  const { bytes } = encodeMotion(clip, { tol })
  const motion = decodeMotion(bytes)
  const out = createFrameInputs(motion)
  const recon = clip.frames.map((_, n) =>
    structuredClone(sampleMotion(motion, n / motion.consts.fps, out))
  )
  return { bytes: bytes.length, recon }
}

const ENCODINGS = [
  ['a', 'positions, every frame, fixed width', (c, t) => encodeEveryFrame(c, t), [1.15, 1.1, 1.0]],
  [
    'a2',
    'positions, every frame, delta + Rice',
    (c, t) => encodeEveryFrame(c, t, { rice: true }),
    [1.15, 1.1, 1.0],
  ],
  ['b', 'positions, B-spline keys', encodePositionKeys, [1.3, 1.2, 1.1, 1.0, 0.9]],
  ['c', 'root + local rotations, B-spline keys', encodeLocalRotations, [1.6, 1.4, 1.2, 1.0, 0.8]],
  [
    'd',
    'world bone directions (closed loop) + rigid grip, B-spline keys',
    encodeShipped,
    [1.0, 0.9, 0.8, 0.7, 0.6],
  ],
]

const cols = [
  'bytes',
  'maxMm',
  'rmsMm',
  'feetMm',
  'handsMm',
  'footUpDeg',
  'headDeg',
  'propMm',
  'gripMm',
]
const fmt = (row) =>
  `| ${row.enc} | ${row.clip} | ${row.tolMm} | ${cols.map((k) => (k === 'bytes' ? row.bytes : row[k].toFixed(3))).join(' | ')} |`

/** The rejected encodings get the same loop treatment as the shipped one. */
const looped = (fn) => (clip, tol) => {
  const L = loopLength(clip.frames)
  const r = fn({ ...clip, frames: clip.frames.slice(0, L) }, tol)
  return { bytes: r.bytes, recon: clip.frames.map((_, n) => r.recon[n % L]) }
}

function run(enc, fn, clip, tolMm) {
  const r = (fn === encodeShipped ? fn : looped(fn))(clip, tolMm / 1000)
  return { enc, clip: clip.name, tolMm, bytes: r.bytes, ...measure(clip.frames, r.recon) }
}

const dataDir = process.argv[2]
if (!dataDir) {
  console.error('usage: bun scripts/exercise-figure/measure-motion.mjs <data dir>')
  process.exit(2)
}
const clips = fs
  .readdirSync(dataDir)
  .filter((d) => fs.existsSync(path.join(dataDir, d, 'inputs.json')))
  .sort()
  .map((d) => loadClip(path.join(dataDir, d)))

console.log(`| enc | clip | budget mm | ${cols.join(' | ')} |`)
console.log(`|${'---|'.repeat(cols.length + 3)}`)
for (const [enc, , fn, tols] of ENCODINGS) {
  for (const clip of clips) {
    const rows = tols.map((t) => run(enc, fn, clip, t))
    const ok = rows.filter((r) => r.maxMm < LIMIT_MM).sort((x, y) => x.bytes - y.bytes)
    console.log(fmt(ok[0] ?? { ...rows.at(-1), enc: `${enc} (none < 1 mm)` }))
  }
}
for (const clip of clips)
  console.log(fmt({ ...run('d', encodeShipped, clip, SHIPPED_TOL_MM), enc: 'd shipped' }))
for (const clip of clips) {
  const rows = [0.1, 0.05, 0.03, 0.02, 0.015, 0.01].map((t) => run('d', encodeShipped, clip, t))
  const fit = rows.filter((r) => r.bytes <= BUDGET).sort((x, y) => y.bytes - x.bytes)[0]
  console.log(fmt({ ...fit, enc: 'd at 3 KB' }))
}
console.log('\nencodings:')
for (const [enc, label] of ENCODINGS) console.log(`  ${enc}: ${label}`)
