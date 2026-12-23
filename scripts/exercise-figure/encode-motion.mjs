#!/usr/bin/env node
// Encode one recorded clip into the exercise-figure motion format.
//
//   node scripts/exercise-figure/encode-motion.mjs <data dir>/<clip> <out dir> [--tol-mm 0.4]
//
// Reads <clip>/clip.json and <clip>/inputs.json (written by the Python
// scripts in this folder, such as extract-fbx.py) and writes <out dir>/<clip>.wfm plus <out dir>/<clip>.wfm.ts,
// a module exporting the same bytes as base64 so the app imports it without a
// Metro asset rule.
// Format: docs/exercise-figure/motion-format.md.

import fs from 'node:fs'
import path from 'node:path'
import {
  base64Module,
  defaultPlan,
  encodeMotion,
  fingerJoints,
  loadClip,
  MODE,
} from './motion-codec.mjs'
import { measure } from './motion-metrics.mjs'

/** Per-joint error budget the curves are fitted to. Measured max error: ~0.5 mm. */
export const SHIPPED_TOL_MM = 0.4

function splitHandPlan(clip) {
  const plan = defaultPlan(clip)
  if (plan.groups[0]?.members.includes('hand_r')) {
    plan.groups = ['l', 'r'].map((s) => ({ anchor: `hand_${s}`, members: fingerJoints(s) }))
    plan.modes.hand_r = { mode: MODE.DIR }
    plan.groups.forEach(({ members }, group) => {
      for (const j of members) plan.modes[j] = { mode: MODE.RIGID, group }
    })
    if (clip.consts.prop) plan.prop = { mode: 'own' }
  }
  return plan
}

function main(argv) {
  const args = argv.slice(2)
  let tolMm = SHIPPED_TOL_MM
  let splitHands = false
  const i = args.indexOf('--tol-mm')
  if (i >= 0) {
    tolMm = Number(args[i + 1])
    args.splice(i, 2)
  }
  const si = args.indexOf('--split-hands')
  if (si >= 0) {
    splitHands = true
    args.splice(si, 1)
  }
  if (args.length !== 2 || !(tolMm > 0)) {
    console.error(
      'usage: node scripts/exercise-figure/encode-motion.mjs <data dir>/<clip> <out dir> [--tol-mm 0.4] [--split-hands]'
    )
    process.exit(2)
  }
  const [clipDir, outDir] = args
  const clip = loadClip(clipDir)
  // Med-ball throws swing both hands rapidly overhead; keep hand_r as a DIR track so forearm
  // length stays exact between frames rather than chord-shortening across a shared rigid group.
  const useSplit = splitHands || clip.consts.prop === 'medball'
  const opts = useSplit ? { tol: tolMm / 1000, plan: splitHandPlan(clip) } : { tol: tolMm / 1000 }
  const { bytes, recon } = encodeMotion(clip, opts)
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
