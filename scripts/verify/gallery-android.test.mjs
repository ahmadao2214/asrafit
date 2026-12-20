import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  androidWorkflow,
  collectAndroid,
  finishedAndroidRuns,
  importAndroidArtifact,
  publicError,
  publicFiles,
  uploadNeedsScrubMarker,
} from './gallery-android.mjs'
import { build } from './gallery.mjs'
import { root } from './flows.mjs'

const workflowText = fs.readFileSync(path.join(root, androidWorkflow), 'utf8')
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC',
  'base64'
)

function mp4Box(type, ...contents) {
  const header = Buffer.alloc(8)
  header.writeUInt32BE(header.length + contents.reduce((size, part) => size + part.length, 0))
  header.write(type, 4)
  return Buffer.concat([header, ...contents])
}

// Two black 16×16 H.264 frames with different sample sizes, generated with FFmpeg.
const mp4 = Buffer.from(
  `AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAAIZnJlZQAAACFtZGF0AAAAC2WIhAU8mKAAP7+AAAAABkGaOAl6
gAAAAyptb292AAAAbG12aGQAAAAAAAAAAAAAAAAAAAPoAAAD6AABAAABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEA
AAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAACVXRyYWsAAABcdGtoZAAAAAMAAAAAAAAA
AAAAAAEAAAAAAAAD6AAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAEAAAABAA
AAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAAA+gAAAAAAAEAAAAAAc1tZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAAEAAAABA
AFXEAAAAAAAtaGRscgAAAAAAAAAAdmlkZQAAAAAAAAAAAAAAAFZpZGVvSGFuZGxlcgAAAAF4bWluZgAAABR2bWhkAAAAAQAA
AAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAABOHN0YmwAAAC4c3RzZAAAAAAAAAABAAAAqGF2
YzEAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAEAAQAEgAAABIAAAAAAAAAAEVTGF2YzYyLjExLjEwMCBsaWJ4MjY0AAAAAAAA
AAAAAAAY//8AAAAuYXZjQwFCwAr/4QAWZ0LACtkewEQAAAMABAAAAwAQPEiZIAEABWjLg8sgAAAAEHBhc3AAAAABAAAAAQAA
ABRidHJ0AAAAAAAAAMgAAAAAAAAAGHN0dHMAAAAAAAAAAQAAAAIAACAAAAAAFHN0c3MAAAAAAAAAAQAAAAEAAAAcc3RzYwAA
AAAAAAABAAAAAQAAAAIAAAABAAAAHHN0c3oAAAAAAAAAAAAAAAIAAAAPAAAACgAAABRzdGNvAAAAAAAAAAEAAAAwAAAAYXVk
dGEAAABZbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAsaWxzdAAAACSpdG9vAAAAHGRhdGEA
AAABAAAAAExhdmY2Mi4zLjEwMA==`,
  'base64'
)

// Top-level boxes in the fixture, with an eight-byte free box before mdat.
const format = mp4.subarray(0, 32)
const mediaStart = 40
const movieStart = 73
const media = mp4.subarray(mediaStart, movieStart)
const movie = mp4.subarray(movieStart)

function withMp4Field(bytes, type, offset, value) {
  const copy = Buffer.from(bytes)
  copy.writeUInt32BE(value, copy.indexOf(type) + 4 + offset)
  return copy
}

const extendedMovieHeader = Buffer.alloc(16)
extendedMovieHeader.writeUInt32BE(1)
extendedMovieHeader.write('moov', 4)
extendedMovieHeader.writeBigUInt64BE(BigInt(movie.length + 8), 8)
const relocatedMovie = withMp4Field(
  movie.subarray(8),
  'stco',
  8,
  format.length + extendedMovieHeader.length + movie.length
)
const mediaToEnd = Buffer.from(media)
mediaToEnd.writeUInt32BE(0)

function run(id, overrides = {}) {
  return {
    id,
    path: androidWorkflow,
    event: 'schedule',
    head_branch: 'main',
    head_sha: `sha${id}`,
    status: 'completed',
    conclusion: 'success',
    created_at: `2026-12-${id}T07:49:40Z`,
    repository: { id: 7 },
    head_repository: { id: 7 },
    ...overrides,
  }
}

let dir
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-android-test-'))
})
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

function put(base, file, content) {
  const full = path.join(base, file)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, content)
}

const passed = (flow) => ({
  flow,
  status: 'passed',
  artifact: 'e2e-android',
  seconds: 54,
  platform: 'android',
})

// The layout of a real e2e-android download (run 50598402200): no .scrubbed,
// because upload-artifact leaves hidden files out, and logs beside the media.
function writeArtifact(base, results = [passed('native-launch'), passed('sign-in')]) {
  put(base, 'results.json', JSON.stringify(results))
  for (const { flow } of results) {
    const debug = `${flow}/debug/${flow}`
    put(base, `${flow}/junit.xml`, 'RAW-LOG')
    put(base, `${flow}/debug/maestro.log`, 'RAW-LOG')
    put(base, `${debug}/commands.json`, 'RAW-LOG')
    put(base, `${debug}/manifest.json`, 'RAW-LOG')
    put(base, `${debug}/logs/device-logcat.txt`, 'RAW-LOG')
    put(base, `${debug}/takeScreenshot/01-open.png`, png)
    if (flow === 'sign-in') put(base, `${debug}/startRecording/recording.mp4`, mp4)
  }
}

function listFiles(base) {
  return fs
    .readdirSync(base, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory())
    .map((entry) => path.relative(base, path.join(entry.parentPath, entry.name)))
    .sort()
}

const meta = { runId: 20, runUrl: 'https://github.com/o/r/actions/runs/20', sha: 'sha20' }

describe('MP4 recording structure', () => {
  const recording = 'sign-in/debug/sign-in/startRecording/recording.mp4'

  it.each([
    ['a cut-off moov payload', mp4.subarray(0, movieStart + 8)],
    ['a moov box inside media data', Buffer.concat([format, mp4Box('mdat', movie)])],
    ['missing media data', Buffer.concat([format, movie])],
    ['an empty mdat box', Buffer.concat([format, mp4Box('mdat'), movie])],
    [
      'a movie missing its track',
      Buffer.concat([format, media, mp4Box('moov', mp4Box('mvhd', Buffer.alloc(100)))]),
    ],
    [
      'a cut-off movie child',
      Buffer.concat([format, media, mp4Box('moov', movie.subarray(8, -1))]),
    ],
    ['a cut-off final box header', Buffer.concat([mp4, Buffer.alloc(4)])],
    ['an offset into the mdat header', withMp4Field(mp4, 'stco', 8, mediaStart + 7)],
    ['a sample spilling past mdat into moov', withMp4Field(mp4, 'stsz', 16, 11)],
    ['a sample omitted from the chunk mapping', withMp4Field(mp4, 'stsc', 12, 1)],
    [
      'media moved without updating the chunk offset',
      Buffer.concat([format, extendedMovieHeader, movie.subarray(8), mediaToEnd]),
    ],
    [
      'a cut-off mdat extending to EOF',
      Buffer.concat([format, extendedMovieHeader, relocatedMovie, mediaToEnd.subarray(0, 9)]),
    ],
  ])('leaves out recordings with %s', (_case, bytes) => {
    put(dir, recording, bytes)
    expect(publicFiles(dir, 'sign-in')).toEqual([])
  })

  it('accepts an extended box size and media data that extends to the end of the file', () => {
    put(dir, recording, Buffer.concat([format, extendedMovieHeader, relocatedMovie, mediaToEnd]))
    expect(publicFiles(dir, 'sign-in')).toEqual([
      { from: path.join(dir, recording), to: 'startRecording/recording.mp4' },
    ])
  })
})

describe('PNG screenshot structure', () => {
  it.each([
    ['a signature and incomplete IEND', Buffer.concat([png.subarray(0, 8), png.subarray(-8)])],
    ['missing image data', Buffer.concat([png.subarray(0, 33), png.subarray(-12)])],
    ['a cut-off IDAT chunk', Buffer.concat([png.subarray(0, 45), png.subarray(-12)])],
    ['a bad IEND checksum', Buffer.concat([png.subarray(0, -1), Buffer.from([0])])],
  ])('leaves out screenshots with %s', (_case, bytes) => {
    put(dir, 'sign-in/debug/sign-in/takeScreenshot/01-open.png', bytes)
    expect(publicFiles(dir, 'sign-in')).toEqual([])
  })
})

describe('which Android run the gallery shows', () => {
  it('takes finished scheduled runs on main, newest first', () => {
    const runs = [
      run(10),
      run(12, { conclusion: 'failure' }),
      run(11),
      run(13, { status: 'in_progress', conclusion: null }),
      run(14, { conclusion: 'cancelled' }),
      run(15, { event: 'workflow_dispatch' }),
      run(16, { event: 'pull_request', head_branch: 't3/x' }),
      run(17, { head_repository: { id: 9 } }),
      run(18, { path: '.github/workflows/other.yml' }),
    ]
    expect(finishedAndroidRuns(runs).map(({ id }) => id)).toEqual([12, 11, 10])
    expect(finishedAndroidRuns(undefined)).toEqual([])
  })
})

describe('the scrub gate', () => {
  it("accepts the repo's Android workflow", () => {
    expect(uploadNeedsScrubMarker(workflowText)).toBe(true)
  })

  it('refuses a workflow whose upload does not need the marker', () => {
    const gate = "if: always() && hashFiles('e2e-artifacts/android/.scrubbed') != ''"
    const change = (to) => workflowText.replace(gate, () => to)
    expect(change('if: always()')).not.toBe(workflowText)
    expect(
      [
        change('if: always()'),
        change(`# ${gate}`),
        change(`if: always() # ${gate}`),
        change(`${gate} || failure()`),
        workflowText.replaceAll('name: e2e-android', 'name: other'),
        // A second, ungated upload of the same artifact
        `${workflowText}\n      - uses: actions/upload-artifact@v7\n        with:\n          name: e2e-android\n`,
        '',
        undefined,
      ].map(uploadNeedsScrubMarker)
    ).toEqual([false, false, false, false, false, false, false, false])
  })
})

describe('copying an artifact', () => {
  it('copies screenshots and recordings only, never a log', () => {
    const artifact = path.join(dir, 'artifact')
    writeArtifact(artifact)
    expect(importAndroidArtifact(artifact, path.join(dir, 'evidence'), meta)).toEqual([
      'native-launch',
      'sign-in',
    ])
    expect(listFiles(path.join(dir, 'evidence/android'))).toEqual([
      'native-launch/20/meta.json',
      'native-launch/20/result.json',
      'native-launch/20/takeScreenshot/01-open.png',
      'sign-in/20/meta.json',
      'sign-in/20/result.json',
      'sign-in/20/startRecording/recording.mp4',
      'sign-in/20/takeScreenshot/01-open.png',
    ])
  })

  it('leaves out links, odd names, cut-off media and flows it does not know', () => {
    const artifact = path.join(dir, 'artifact')
    writeArtifact(artifact, [passed('sign-in'), passed('../../escape')])
    const shots = path.join(artifact, 'sign-in/debug/sign-in/takeScreenshot')
    put(dir, 'secret.png', png)
    fs.symlinkSync(path.join(dir, 'secret.png'), path.join(shots, 'link.png'))
    put(shots, '"><i>.png', png)
    put(shots, '.hidden.png', png)
    put(shots, 'notes.txt', 'RAW-LOG')
    put(shots, 'log-in-disguise.png', 'RAW-LOG')
    put(shots, 'cut-off.png', png.subarray(0, 8))
    put(artifact, 'sign-in/debug/sign-in/startRecording/recording.mp4', mp4.subarray(0, 12))
    expect(importAndroidArtifact(artifact, path.join(dir, 'evidence'), meta)).toEqual(['sign-in'])
    expect(listFiles(path.join(dir, 'evidence'))).toEqual([
      'android/sign-in/20/meta.json',
      'android/sign-in/20/result.json',
      'android/sign-in/20/takeScreenshot/01-open.png',
    ])
  })

  it('refuses an artifact with a failed scrub or no readable results', () => {
    const bad = [
      [passed('native-launch'), { flow: 'sign-in', status: 'failed', error: 'redact failed: x' }],
      [null],
      {},
      [],
    ]
    for (const results of bad) {
      const artifact = path.join(dir, 'artifact')
      writeArtifact(artifact)
      put(artifact, 'results.json', JSON.stringify(results))
      expect(importAndroidArtifact(artifact, path.join(dir, 'evidence'), meta)).toBeNull()
    }
    expect(importAndroidArtifact(path.join(dir, 'none'), path.join(dir, 'evidence'), meta)).toBe(
      null
    )
    expect(fs.existsSync(path.join(dir, 'evidence'))).toBe(false)
  })

  it('shows only the Maestro exit code from an error', () => {
    const error = (text) => publicError({ status: 'failed', error: text })
    expect(error('Maestro exited 1')).toBe('Maestro exited 1')
    expect(error('Maestro exited 1; persona delete failed: token abc')).toBe('Maestro exited 1')
    expect(error('convex said: token abc')).not.toContain('abc')
    expect(publicError({ status: 'passed' })).toBe('')
  })
})

// Answers the gh calls collect makes, for runs listed newest first.
function fakeGh(runs, { artifacts, workflow = () => workflowText }) {
  const calls = []
  const gh = (args) => {
    calls.push(args)
    const url = args.at(-1)
    if (url.includes('/workflows/android-e2e.yml/runs?'))
      return JSON.stringify({ workflow_runs: runs })
    const listed = url.match(/\/actions\/runs\/(\d+)\/artifacts\?name=e2e-android&/)
    if (listed) return JSON.stringify({ artifacts: artifacts[listed[1]] || [] })
    const source = url.match(/\/contents\/\.github\/workflows\/android-e2e\.yml\?ref=sha(\d+)$/)
    if (source) return workflow(source[1])
    if (args[0] === 'run' && args[1] === 'download') {
      expect(args.slice(3, 7)).toEqual(['--repo', 'o/r', '--name', 'e2e-android'])
      writeArtifact(url)
      return ''
    }
    throw new Error(`unexpected gh ${args.join(' ')}`)
  }
  return { gh, calls }
}

describe('collectAndroid', () => {
  const upload = { name: 'e2e-android', expired: false, created_at: '2026-12-20T08:14:29Z' }
  let log
  beforeEach(() => {
    log = console.log
    console.log = () => {}
  })
  afterEach(() => {
    console.log = log
  })
  const collect = (gh) =>
    collectAndroid({
      evidenceDir: path.join(dir, 'evidence'),
      repo: 'o/r',
      server: 'https://github.com',
      gh,
    })
  const page = () => {
    const site = path.join(dir, 'site')
    build(path.join(dir, 'evidence'), site, ['sign-in', 'history'])
    return { site, html: fs.readFileSync(path.join(site, 'index.html'), 'utf8') }
  }

  it('puts the latest nightly beside the web evidence, with no log on the site', () => {
    const { gh } = fakeGh([run(20)], { artifacts: { 20: [upload] } })
    expect(collect(gh)).toEqual({
      latest: { runId: 20, runUrl: 'https://github.com/o/r/actions/runs/20' },
      shownRunId: 20,
    })
    const { site, html } = page()
    expect(listFiles(site)).toEqual([
      'index.html',
      'media/android/native-launch/takeScreenshot/01-open.png',
      'media/android/sign-in/startRecording/recording.mp4',
      'media/android/sign-in/takeScreenshot/01-open.png',
    ])
    expect(html).toContain('src="media/android/sign-in/startRecording/recording.mp4"')
    expect(html).toContain('aria-label="Android: passed"')
    // workout-equipment is an Android flow this run has nothing for
    expect(html).toContain('No evidence from the latest Android nightly run')
    expect(html).not.toContain('RAW-LOG')
    expect(html).not.toContain('earlier one')
    const links = [...html.matchAll(/(?:src|poster)="([^"]+)"/g)].map(([, url]) => url)
    expect(links.filter((url) => !fs.existsSync(path.join(site, url)))).toEqual([])
  })

  it('falls back to an earlier scrubbed run and says so', () => {
    const { gh, calls } = fakeGh([run(20, { conclusion: 'failure' }), run(19), run(18)], {
      artifacts: { 19: [{ ...upload, expired: true }], 18: [upload] },
    })
    expect(collect(gh)).toMatchObject({ latest: { runId: 20 }, shownRunId: 18 })
    expect(calls.filter(([command]) => command === 'run').map((args) => args[2])).toEqual(['18'])
    expect(page().html).toContain('This evidence is from an earlier one')
  })

  it('never downloads from a run whose upload did not need the marker', () => {
    const { gh, calls } = fakeGh([run(20)], {
      artifacts: { 20: [upload] },
      workflow: () => workflowText.replaceAll('.scrubbed', '.other'),
    })
    expect(collect(gh).shownRunId).toBeNull()
    expect(calls.some(([command]) => command === 'run')).toBe(false)
    const { site, html } = page()
    expect(listFiles(site)).toEqual(['index.html'])
    expect(html).toContain('No evidence from the latest Android nightly run')
    expect(html).not.toContain('<img')
  })

  it('still builds the page when GitHub fails, and drops what was collected before', () => {
    put(dir, 'evidence/android/sign-in/1/takeScreenshot/old.png', png)
    const state = collect(() => {
      throw new Error('HTTP 502')
    })
    expect(state).toEqual({ latest: null, shownRunId: null, unreadable: true })
    const { site, html } = page()
    expect(listFiles(site)).toEqual(['index.html'])
    expect(html).toContain('Android evidence could not be read for this build')
  })

  it('does not publish an Android folder the scrub check never vouched for', () => {
    const evidence = path.join(dir, 'evidence/android/sign-in/1')
    put(evidence, 'takeScreenshot/01.png', png)
    put(evidence, 'result.json', JSON.stringify(passed('sign-in')))
    put(evidence, 'meta.json', JSON.stringify({ flow: 'sign-in', platform: 'android' }))
    expect(listFiles(page().site)).toEqual(['index.html'])
  })
})
