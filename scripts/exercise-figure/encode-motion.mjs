#!/usr/bin/env node
// Encode one recorded clip into the exercise-figure motion format.
//
//   node scripts/exercise-figure/encode-motion.mjs <data dir>/<clip> <out dir> [--tol-mm 0.4]
//
// Reads <clip>/clip.json and <clip>/inputs.json (written by the figure's dump_inputs.py)
// and writes <out dir>/<clip>.wfm plus <out dir>/<clip>.wfm.ts, a module exporting the
// same bytes as base64 so the app imports it without a Metro asset rule.
// Format: docs/exercise-figure/motion-format.md.

import fs from 'node:fs'
import path from 'node:path'
import { base64Module, encodeMotion, loadClip } from './motion-codec.mjs'
import { measure } from './motion-metrics.mjs'

/** Per-joint error budget the curves are fitted to. Measured max error: ~0.5 mm. */
export const SHIPPED_TOL_MM = 0.4

function main(argv) {
  const args = argv.slice(2)
  let tolMm = SHIPPED_TOL_MM
  const i = args.indexOf('--tol-mm')
  if (i >= 0) {
    tolMm = Number(args[i + 1])
    args.splice(i, 2)
  }
  if (args.length !== 2 || !(tolMm > 0)) {
    console.error(
      'usage: node scripts/exercise-figure/encode-motion.mjs <data dir>/<clip> <out dir> [--tol-mm 0.4]'
    )
    process.exit(2)
  }
  const [clipDir, outDir] = args
  const clip = loadClip(clipDir)
  const { bytes, recon } = encodeMotion(clip, { tol: tolMm / 1000 })
  const m = measure(clip.frames, recon)
  fs.mkdirSync(outDir, { recursive: true })
  const out = path.join(outDir, `${clip.name}.wfm`)
  fs.writeFileSync(out, bytes)
  fs.writeFileSync(`${out}.ts`, base64Module(clip.name, bytes))
  console.log(
    `${out}: ${bytes.length} bytes, ${clip.frames.length} frames; ` +
      `max joint error ${m.maxMm.toFixed(3)} mm (rms ${m.rmsMm.toFixed(3)}), ` +
      `hands ${m.handsMm.toFixed(3)} mm, planted feet ${m.feetMm.toFixed(3)} mm, prop ${m.propMm.toFixed(3)} mm`
  )
}

main(process.argv)
