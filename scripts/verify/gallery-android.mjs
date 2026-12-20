// The gallery's Android evidence (#177). The Android nightly uploads every
// flow in one e2e-android artifact, so the gallery takes it from one run: the
// most recent finished scheduled run on main.
//
// The gallery is public and the artifact holds device logs, so:
//   - The run must have passed the scrub gate. Its upload step runs only when
//     e2e-artifacts/android/.scrubbed exists. upload-artifact leaves hidden
//     files out, so the marker is never in the download. Instead this reads
//     the workflow at the run's own commit and checks the gate is there: with
//     it, the artifact existing proves the marker did.
//   - The artifact is unpacked in a temp folder. Only step screenshots and the
//     recording of known flows are copied out of it, never a log.
//   - results.json is reduced to flow, status, seconds and a fixed error text.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ANDROID_FLOWS, evidenceScrubbed } from './android.mjs'

export const androidWorkflow = '.github/workflows/android-e2e.yml'
export const androidArtifact = 'e2e-android'
export const androidFlows = Object.keys(ANDROID_FLOWS)

const finished = ['success', 'failure', 'timed_out']

// Finished scheduled runs of the Android workflow on main, newest first. A
// cancelled run never finished, so it counts for nothing.
export function finishedAndroidRuns(runs) {
  return (runs || [])
    .filter(
      (run) =>
        run.path === androidWorkflow &&
        run.event === 'schedule' &&
        run.head_branch === 'main' &&
        run.status === 'completed' &&
        finished.includes(run.conclusion) &&
        run.repository?.id !== undefined &&
        run.head_repository?.id === run.repository.id
    )
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
}

// Pin the reviewed Android workflow from bd15837d. Before updating this value,
// check every upload of e2e-android requires the successful scrub marker.
// Unknown revisions fail closed, even if a comment quotes the condition.
const reviewedWorkflow = 'e6d1288d867d3c53505a859bddaa5a5b9491956991a692e7e8b4380a6bea53dc'

export function uploadNeedsScrubMarker(workflowText) {
  return (
    createHash('sha256')
      .update(workflowText ?? '')
      .digest('hex') === reviewedWorkflow
  )
}

// Runner errors can quote command output. Only Maestro's exit code is shown.
export function publicError(result) {
  if (result.status === 'passed') return ''
  const exit = String(result.error || '').match(/^Maestro exited \d{1,3}(?=$|;)/)
  return exit ? exit[0] : 'The flow failed outside Maestro. The run has the details.'
}

// A cut-off file would show as a broken image or a dead player.
function isWholePng(file) {
  const bytes = fs.readFileSync(file)
  return (
    bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) &&
    bytes.subarray(-8, -4).toString('latin1') === 'IEND'
  )
}

function mp4Boxes(bytes, allowEndOfFile = false) {
  const boxes = []
  for (let offset = 0; offset < bytes.length;) {
    const remaining = bytes.length - offset
    if (remaining < 8) return null
    const type = bytes.toString('latin1', offset + 4, offset + 8)
    let size = bytes.readUInt32BE(offset)
    let header = 8
    if (size === 1) {
      header = 16
      if (remaining < header) return null
      size = Number(bytes.readBigUInt64BE(offset + 8))
    } else if (size === 0 && allowEndOfFile) {
      size = remaining
    }
    if (type === 'uuid') header += 16
    if (size < header || size > remaining) return null
    boxes.push({ type, payload: bytes.subarray(offset + header, offset + size) })
    offset += size
  }
  return boxes
}

function hasMp4Box(boxes, type, minimumPayload) {
  return boxes?.some((box) => box.type === type && box.payload.length >= minimumPayload)
}

function isPlayableMp4(file) {
  const boxes = mp4Boxes(fs.readFileSync(file), true)
  const format = boxes?.[0]
  if (format?.type !== 'ftyp' || format.payload.length < 8 || format.payload.length % 4 !== 0)
    return false
  if (!hasMp4Box(boxes, 'mdat', 1)) return false

  // Require a movie header and track metadata in bounded boxes.
  const movieBox = boxes.find((box) => box.type === 'moov')
  if (!movieBox) return false
  const movie = mp4Boxes(movieBox.payload)
  if (!hasMp4Box(movie, 'mvhd', 100)) return false
  return movie.some(({ type, payload }) => {
    if (type !== 'trak') return false
    const track = mp4Boxes(payload)
    if (!hasMp4Box(track, 'tkhd', 84)) return false
    const mediaBox = track.find((box) => box.type === 'mdia')
    if (!mediaBox) return false
    const media = mp4Boxes(mediaBox.payload)
    return hasMp4Box(media, 'mdhd', 24) && hasMp4Box(media, 'hdlr', 24)
  })
}

// The allowlist: <flow>/debug/<flow>/takeScreenshot/<name>.png and
// <flow>/debug/<flow>/startRecording/recording.mp4. Links are never followed.
export function publicFiles(artifactDir, flow) {
  const list = (folder, name, whole) => {
    const parts = [flow, 'debug', flow, folder]
    let dir = artifactDir
    for (const part of parts) {
      dir = path.join(dir, part)
      if (!fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return []
    }
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && name.test(entry.name))
      .filter((entry) => whole(path.join(dir, entry.name)))
      .map((entry) => ({ from: path.join(dir, entry.name), to: `${folder}/${entry.name}` }))
  }
  return [
    ...list('takeScreenshot', /^[a-z0-9][\w-]*\.png$/i, isWholePng),
    ...list('startRecording', /^recording\.mp4$/, isPlayableMp4),
  ]
}

// Copies one unpacked artifact into <evidence>/android/<flow>/<runId>/.
// Returns the flows it copied, or null when the artifact can't be trusted.
export function importAndroidArtifact(artifactDir, evidenceDir, meta) {
  let results
  try {
    results = JSON.parse(fs.readFileSync(path.join(artifactDir, 'results.json'), 'utf8'))
  } catch {
    return null
  }
  if (!Array.isArray(results) || !results.every(Boolean) || !evidenceScrubbed(results)) return null
  const known = results.filter((result) => androidFlows.includes(result.flow))
  if (!known.length) return null
  for (const result of known) {
    const dir = path.join(evidenceDir, 'android', result.flow, String(meta.runId))
    fs.mkdirSync(dir, { recursive: true })
    for (const { from, to } of publicFiles(artifactDir, result.flow)) {
      fs.mkdirSync(path.dirname(path.join(dir, to)), { recursive: true })
      fs.copyFileSync(from, path.join(dir, to))
    }
    const status = result.status === 'passed' ? 'passed' : 'failed'
    const outcome = {
      flow: result.flow,
      status,
      seconds: Number.isFinite(result.seconds) ? result.seconds : undefined,
      error: publicError({ status, error: result.error }),
    }
    fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(outcome, null, 2))
    fs.writeFileSync(
      path.join(dir, 'meta.json'),
      JSON.stringify({ ...meta, flow: result.flow, platform: 'android', scrubbed: true }, null, 2)
    )
  }
  return known.map((result) => result.flow)
}

function collectRuns({ evidenceDir, repo, server, gh }) {
  const json = (url) => JSON.parse(gh(['api', url]))
  const runUrl = (run) => `${server}/${repo}/actions/runs/${run.id}`
  const workflow = path.posix.basename(androidWorkflow)
  const runs = finishedAndroidRuns(
    json(
      `repos/${repo}/actions/workflows/${workflow}/runs?event=schedule&branch=main&status=completed&per_page=20`
    ).workflow_runs
  )
  const state = {
    latest: runs[0] ? { runId: runs[0].id, runUrl: runUrl(runs[0]) } : null,
    shownRunId: null,
  }
  for (const run of runs) {
    const artifact = json(
      `repos/${repo}/actions/runs/${run.id}/artifacts?name=${androidArtifact}&per_page=100`
    ).artifacts.find((item) => item.name === androidArtifact && !item.expired)
    if (!artifact) {
      console.log(`${androidArtifact}: run ${run.id} uploaded none`)
      continue
    }
    const source = gh([
      'api',
      '-H',
      'Accept: application/vnd.github.raw+json',
      `repos/${repo}/contents/${androidWorkflow}?ref=${run.head_sha}`,
    ])
    if (!uploadNeedsScrubMarker(source)) {
      console.log(`${androidArtifact}: run ${run.id} refused, its upload workflow is not approved`)
      continue
    }
    const download = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-android-'))
    try {
      const from = ['--repo', repo, '--name', androidArtifact]
      gh(['run', 'download', String(run.id), ...from, '--dir', download])
      const flows = importAndroidArtifact(download, evidenceDir, {
        artifact: androidArtifact,
        runId: run.id,
        runUrl: runUrl(run),
        sha: run.head_sha,
        createdAt: artifact.created_at,
      })
      if (flows) {
        console.log(`${androidArtifact}: run ${run.id} (${flows.join(', ')})`)
        return { ...state, shownRunId: run.id }
      }
      console.log(`${androidArtifact}: run ${run.id} refused, no scrubbed results`)
    } finally {
      fs.rmSync(download, { recursive: true, force: true })
    }
  }
  return state
}

// Writes the evidence and <evidence>/android.json, which says which run is
// the latest and which one is shown. A GitHub error costs the Android column
// only: the web evidence still goes out, and the page says Android is missing.
export function collectAndroid(options) {
  const androidDir = path.join(options.evidenceDir, 'android')
  fs.rmSync(androidDir, { recursive: true, force: true })
  let state
  try {
    state = collectRuns(options)
  } catch (error) {
    fs.rmSync(androidDir, { recursive: true, force: true })
    console.log(`::warning::Android evidence could not be read: ${error.message.split('\n')[0]}`)
    state = { latest: null, shownRunId: null, unreadable: true }
  }
  fs.mkdirSync(options.evidenceDir, { recursive: true })
  fs.writeFileSync(path.join(options.evidenceDir, 'android.json'), JSON.stringify(state, null, 2))
  return state
}
