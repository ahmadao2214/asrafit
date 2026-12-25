import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { root } from './flows.mjs'
import {
  FlowRunner,
  LAUNCH_TIMEOUT_MS,
  SUPPORTED_COMMANDS,
  VIEWPORT,
  chromiumCandidates,
  collectBoxes,
  collectElements,
  commandParts,
  concatScript,
  createScope,
  elementMatches,
  findFfmpeg,
  interpolate,
  launchBrowser,
  launchWithRetry,
  loadFlow,
  maestroRegex,
  normalizeSelector,
  parseFlowText,
  parsePoint,
  pickMatch,
  prepareOutDir,
  redactText,
  redactValue,
  runFlowFile,
  runProcess,
  scriptParts,
  standaloneFlowEnv,
  swipePoints,
} from './pw-runner.mjs'

function el(pathId, { ids = [], texts = [], visible = true, hittable = true, enabled, rect } = {}) {
  return {
    path: pathId,
    ids,
    texts,
    visible,
    hittable,
    ...(enabled === undefined ? {} : { enabled }),
    rect: rect || { x: 0, y: 0, width: 10, height: 10 },
  }
}

describe('flow files', () => {
  it('splits the config from the commands', () => {
    const flow = parseFlowText(
      'url: ${VERIFY_URL}\n---\n- launchApp:\n    clearState: true\n- stopRecording\n'
    )
    expect(flow.config).toEqual({ url: '${VERIFY_URL}' })
    expect(flow.commands).toEqual([{ launchApp: { clearState: true } }, 'stopRecording'])
    expect(commandParts('stopRecording')).toEqual({ name: 'stopRecording', args: null })
    expect(commandParts({ tapOn: 'Go' })).toEqual({ name: 'tapOn', args: 'Go' })
    expect(() => commandParts({ tapOn: 'a', inputText: 'b' })).toThrow(/one key/)
  })

  it('reads a list-only file as commands', () => {
    expect(parseFlowText('- tapOn: "Go"\n').commands).toEqual([{ tapOn: 'Go' }])
  })

  // Every command a web flow can reach must run here: the entries, the
  // journeys they call, the subflows, and the signed-out screen check.
  it('supports every command the web flows use', () => {
    const names = new Set()
    const walk = (commands) => {
      for (const command of commands || []) {
        const { name, args } = commandParts(command)
        names.add(name)
        if ((name === 'runFlow' || name === 'repeat') && args && typeof args === 'object') {
          walk(args.commands)
        }
      }
    }
    const dirs = ['.maestro/web', '.maestro/journeys', '.maestro/subflows']
    const files = dirs.flatMap((dir) =>
      fs
        .readdirSync(path.join(root, dir))
        .filter((name) => name.endsWith('.yaml'))
        .map((name) => path.join(root, dir, name))
    )
    files.push(path.join(root, '.maestro/sign-in-screen.yaml'))
    for (const file of files) walk(loadFlow(file).commands)
    expect([...names].filter((name) => !SUPPORTED_COMMANDS.includes(name))).toEqual([])
    expect(names.size).toBeGreaterThanOrEqual(15)
  })
})

describe('${...} scripts', () => {
  it.each([
    [{}, 'enabled'],
    [{ VERIFY_ASSISTANT_ACCESS: 'closed' }, 'closed'],
    [{ VERIFY_ASSISTANT_ACCESS: 'enabled' }, 'enabled'],
  ])('selects the expected standalone Settings branch for %j', (source, expected) => {
    const scope = createScope(standaloneFlowEnv('http://app/', source))
    const { commands } = loadFlow(path.join(root, '.maestro/journeys/app-settings.yaml'))
    const conditions = commands
      .map((command) => command.runFlow?.when?.true)
      .filter((condition) => condition?.includes('VERIFY_ASSISTANT_ACCESS'))
    const selected = conditions.filter((condition) => interpolate(condition, scope) === 'true')
    expect(selected).toEqual([expect.stringContaining(`'${expected}'`)])
  })

  it('rejects an unknown standalone assistant expectation before launching Chromium', () => {
    expect(() => standaloneFlowEnv('http://app/', { VERIFY_ASSISTANT_ACCESS: 'unknown' })).toThrow(
      /VERIFY_ASSISTANT_ACCESS/
    )
  })

  it('splits scripts with nested braces and quotes', () => {
    expect(scriptParts('a ${x} b')).toEqual([{ literal: 'a ' }, { script: 'x' }, { literal: ' b' }])
    expect(scriptParts("${if (a) { b = '}' }}")).toEqual([{ script: "if (a) { b = '}' }" }])
    expect(scriptParts('plain')).toEqual([{ literal: 'plain' }])
  })

  it('runs evalScript into output, and reads env vars and maestro.copiedText', () => {
    const scope = createScope({ VERIFY_URL: 'http://127.0.0.1:4173/' })
    interpolate(
      "${var base = VERIFY_URL; if (base.endsWith('/')) base = base.slice(0, -1); if (base.endsWith('/sign-in')) base = base.slice(0, -8); output.signOutUrl = base + '/settings#sign-out'}",
      scope
    )
    expect(interpolate('${output.signOutUrl}', scope)).toBe(
      'http://127.0.0.1:4173/settings#sign-out'
    )
    scope.maestro.copiedText = 'Back Squat'
    expect(interpolate({ id: 'execute-title', text: '${maestro.copiedText}' }, scope)).toEqual({
      id: 'execute-title',
      text: 'Back Squat',
    })
    expect(interpolate('no script', scope)).toBe('no script')
  })
})

describe('Maestro matching', () => {
  it('full-matches ids and text, case-insensitively, with alternation', () => {
    expect(maestroRegex('(?i)a|b')).toEqual({ source: '^(?:a|b)$', flags: 'is' })
    const input = el('/0', { ids: ['sign-in-email-input'], texts: ['you@example.com'] })
    expect(elementMatches(input, { id: 'sign-in-email-input|Email address' })).toBe(true)
    expect(elementMatches(input, { id: 'sign-in-email' })).toBe(false)
    const label = el('/1', { ids: ['Email address'] })
    expect(elementMatches(label, { id: 'sign-in-email-input|Email address' })).toBe(true)
    expect(elementMatches(el('/2', { texts: ['Pre-game'] }), { text: '(?i)pre-game' })).toBe(true)
    expect(elementMatches(el('/3', { texts: ['SEND CODE'] }), { text: 'Send code' })).toBe(true)
    expect(elementMatches(el('/4', { texts: ['Send code now'] }), { text: 'Send code' })).toBe(
      false
    )
  })

  it('needs both id and text to match one element', () => {
    const title = el('/0', { ids: ['execute-title'], texts: ['Back Squat'] })
    expect(elementMatches(title, { id: 'execute-title', text: 'Back Squat' })).toBe(true)
    expect(elementMatches(title, { id: 'execute-title', text: 'Bench Press' })).toBe(false)
    expect(elementMatches(title, {})).toBe(false)
  })

  it('honours enabled, so a flow can wait for a control a request disabled', () => {
    const busy = el('/0', { ids: ['workout-equipment-gear'], enabled: false })
    const ready = el('/0', { ids: ['workout-equipment-gear'], enabled: true })
    expect(elementMatches(busy, { id: 'workout-equipment-gear', enabled: true })).toBe(false)
    expect(elementMatches(ready, { id: 'workout-equipment-gear', enabled: true })).toBe(true)
    expect(elementMatches(busy, { id: 'workout-equipment-gear', enabled: false })).toBe(true)
    expect(elementMatches(busy, { id: 'workout-equipment-gear' })).toBe(true)
    // Interpolated selectors can carry the flag as text; no state reads as enabled
    expect(elementMatches(ready, { id: 'workout-equipment-gear', enabled: 'true' })).toBe(true)
    expect(elementMatches(el('/1', { ids: ['x'] }), { id: 'x', enabled: true })).toBe(true)
    expect(normalizeSelector({ id: 'x', enabled: true })).toEqual({ id: 'x', enabled: true })
  })

  it('matches text with regex characters literally when it is not a valid regex', () => {
    expect(elementMatches(el('/0', { texts: ['Week 3 (Build'] }), { text: 'Week 3 (Build' })).toBe(
      true
    )
    expect(
      elementMatches(el('/1', { texts: ['3 of 5 exercises done'] }), {
        text: '\\d+ of \\d+ exercises? done',
      })
    ).toBe(true)
  })

  it('picks the deepest visible match, ordered top to bottom then left to right', () => {
    const elements = [
      el('/0', { texts: ['Done'], rect: { x: 0, y: 300, width: 50, height: 20 } }),
      el('/0/1', { texts: ['Done'], rect: { x: 0, y: 310, width: 10, height: 10 } }),
      el('/1', { texts: ['Done'], rect: { x: 20, y: 100, width: 50, height: 20 } }),
      el('/2', { texts: ['Done'], visible: false, rect: { x: 0, y: 0, width: 50, height: 20 } }),
    ]
    expect(pickMatch(elements, { text: 'Done' })).toMatchObject({ count: 2, match: { path: '/1' } })
    expect(pickMatch(elements, { text: 'Done', index: 1 }).match.path).toBe('/0/1')
    expect(pickMatch(elements, { text: 'Done', index: 2 }).match).toBeNull()
  })

  it('reads a bare string as text and keeps id, text, index and point', () => {
    expect(normalizeSelector('Sign out')).toEqual({ text: 'Sign out' })
    expect(
      normalizeSelector({ id: 'a', index: 1, optional: true, retryTapIfNoChange: false })
    ).toEqual({ id: 'a', index: 1, optional: true })
    expect(normalizeSelector({ point: '68%,19%' })).toEqual({ point: '68%,19%' })
  })
})

describe('points and swipes', () => {
  it('reads percentages and pixels in the Maestro web viewport', () => {
    expect(VIEWPORT).toEqual({ width: 1024, height: 625 })
    expect(parsePoint('50%, 80%')).toEqual({ x: 512, y: 500 })
    expect(parsePoint('68%,19%')).toEqual({ x: 1024 * 0.68, y: 625 * 0.19 })
    expect(parsePoint('10, 20')).toEqual({ x: 10, y: 20 })
    expect(() => parsePoint('50%')).toThrow(/Not a point/)
  })

  it('takes start and end, or a direction', () => {
    expect(swipePoints({ start: '50%, 85%', end: '50%, 45%', duration: 400 })).toEqual({
      start: { x: 512, y: 531.25 },
      end: { x: 512, y: 281.25 },
    })
    expect(swipePoints({ direction: 'UP' }).start.y).toBeGreaterThan(swipePoints('UP').end.y)
    expect(() => swipePoints({ direction: 'SIDEWAYS' })).toThrow(/Unsupported swipe/)
  })
})

describe('browser and recording', () => {
  it('looks for VERIFY_CHROMIUM first, then Playwright, then an installed Chrome', () => {
    const list = chromiumCandidates({
      env: { VERIFY_CHROMIUM: '/opt/chrome' },
      platform: 'linux',
      managed: '/cache/ms-playwright/chrome',
    })
    expect(list.slice(0, 3)).toEqual([
      '/opt/chrome',
      '/cache/ms-playwright/chrome',
      '/usr/bin/google-chrome',
    ])
    expect(chromiumCandidates({ env: {}, platform: 'darwin' })[0]).toMatch(/Google Chrome\.app/)
  })

  it('holds each frame until the next one in the ffconcat script', () => {
    const script = concatScript(
      [
        { file: '/f/000000.jpg', timestamp: 1000 },
        { file: '/f/000001.jpg', timestamp: 1500 },
      ],
      2250
    )
    expect(script).toBe(
      "ffconcat version 1.0\nfile '/f/000000.jpg'\nduration 0.500\nfile '/f/000001.jpg'\nduration 0.750\nfile '/f/000001.jpg'\n"
    )
  })

  it('retries browser launch once on timeout and passes bounded launch options', async () => {
    const calls = []
    const browser = { version: () => '1.0' }
    const result = await launchWithRetry(async (opts) => {
      calls.push(opts)
      if (calls.length === 1) throw new Error('browserType.launch: Timeout 30000ms exceeded.')
      return browser
    })
    expect(result).toBe(browser)
    expect(calls).toEqual([
      { headless: true, timeout: LAUNCH_TIMEOUT_MS },
      { headless: true, timeout: LAUNCH_TIMEOUT_MS },
    ])
  })

  it('does not retry non-timeout launch errors', async () => {
    let attempts = 0
    await expect(
      launchWithRetry(async () => {
        attempts += 1
        throw new Error("Executable doesn't exist at /missing")
      })
    ).rejects.toThrow("Executable doesn't exist")
    expect(attempts).toBe(1)
  })

  it('propagates timeout error after exhausting retries', async () => {
    let attempts = 0
    await expect(
      launchWithRetry(
        async () => {
          attempts += 1
          throw new Error('browserType.launch: Timeout 30000ms exceeded.')
        },
        { executablePath: '/usr/bin/google-chrome' }
      )
    ).rejects.toThrow('Timeout 30000ms exceeded.')
    expect(attempts).toBe(2)
  })
})

// A page stand-in: `screen` is what collectElements would report, and taps
// and typing are recorded. Enough to check the command semantics without a
// browser; the live check is the sign-in-screen smoke run.
function fakePage(screens) {
  let screen = screens.initial
  const events = []
  const page = {
    events,
    show: (name) => {
      screen = screens[name]
    },
    evaluate: async (fn) => (fn === collectElements ? screen.elements : 'settled'),
    goto: async (url) => {
      events.push(`goto ${url}`)
      screen = screens.initial
    },
    url: () => 'about:blank',
    viewportSize: () => VIEWPORT,
    mouse: {
      click: async (x, y) => {
        events.push(`click ${Math.round(x)},${Math.round(y)}`)
        screen.onClick?.(page, x, y)
      },
    },
    keyboard: {
      type: async (text) => events.push(`type ${text}`),
      press: async (key) => events.push(`press ${key}`),
    },
    screenshot: async ({ path: file }) => {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, 'png')
    },
  }
  return page
}

describe('FlowRunner commands', () => {
  let dir
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-runner-'))
  })
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  function runner(page) {
    const instance = new FlowRunner({
      page,
      context: { clearCookies: async () => {} },
      outDir: path.join(dir, 'out'),
      env: {
        VERIFY_URL: 'http://app/',
        PERSONA_EMAIL: 'e2e.1+clerk_test@example.com',
        PERSONA_PASSWORD: 'secret-pw',
      },
    })
    // Conditions and lookups give up at once in these tests.
    instance.adjusted = () => 0
    return instance
  }

  function flowFile(text) {
    const file = path.join(dir, 'flow.yaml')
    fs.writeFileSync(file, `url: \${VERIFY_URL}\n---\n${text}`)
    return file
  }

  it('taps the matched element, types into it, and skips a when whose element is absent', async () => {
    const page = fakePage({
      initial: {
        elements: [
          el('/0', {
            ids: ['sign-in-email-input'],
            rect: { x: 100, y: 200, width: 200, height: 40 },
          }),
        ],
      },
    })
    const flow = runner(page)
    await flow.runFile(
      flowFile(`- launchApp:
    clearState: true
- tapOn:
    id: "sign-in-email-input|Email address"
- inputText: \${PERSONA_EMAIL}
- runFlow:
    when:
      visible: "Warm-up"
    commands:
      - tapOn: "Warm-up"
- takeScreenshot: 01-filled
`)
    )
    expect(page.events).toEqual([
      'goto http://app/',
      'click 200,220',
      'type e2e.1+clerk_test@example.com',
    ])
    expect(fs.existsSync(path.join(dir, 'out/takeScreenshot/01-filled.png'))).toBe(true)
    expect(
      flow.records.map((record) => [commandParts(record.command).name, record.status])
    ).toEqual([
      ['launchApp', 'passed'],
      ['tapOn', 'passed'],
      ['inputText', 'passed'],
      ['runFlow', 'passed'],
      ['takeScreenshot', 'passed'],
    ])
  })

  it('presses a key on the focused control, and refuses one Maestro cannot press on web', async () => {
    const page = fakePage({ initial: { elements: [] } })
    const flow = runner(page)
    await flow.runFile(flowFile('- pressKey: Enter\n- pressKey:\n    key: backspace\n'))
    expect(page.events).toEqual(['press Enter', 'press Backspace'])
    for (const key of ['Space', 'Tab']) {
      await expect(flow.runFile(flowFile(`- pressKey: ${key}\n`))).rejects.toThrow(
        `Unsupported key "${key}" for pressKey`
      )
    }
  })

  it('never records the evaluated password, only the template', async () => {
    const page = fakePage({ initial: { elements: [] } })
    const flow = runner(page)
    await flow.runFile(flowFile('- inputText: ${PERSONA_PASSWORD}\n'))
    expect(page.events).toEqual(['type secret-pw'])
    expect(JSON.stringify(flow.records)).not.toContain('secret-pw')
  })

  it('repeats while the target is not visible, up to times', async () => {
    let swipes = 0
    const page = fakePage({ initial: { elements: [] } })
    const submit = el('/0', { ids: ['rating-submit-button'] })
    // The submit button scrolls into view after the second swipe.
    page.evaluate = async (fn) =>
      fn === collectElements ? (swipes >= 2 ? [submit] : []) : 'settled'
    const flow = runner(page)
    flow.swipe = async () => {
      swipes++
    }
    await flow.runFile(
      flowFile(`- repeat:
    while:
      notVisible:
        id: 'rating-submit-button|Send rating'
    times: 4
    commands:
      - swipe:
          start: "50%, 85%"
          end: "50%, 45%"
          duration: 400
`)
    )
    expect(swipes).toBe(2)
  })

  // These loops really wait, up to 1.5 s in place of 7. `visibleOn` lists the looks at
  // the page, counted from 1, that find the target before the first command.
  async function timedLoop(command, visibleOn) {
    const page = fakePage({ initial: { elements: [] } })
    const target = el('/0', { ids: ['target'] })
    let looks = 0
    let commands = 0
    page.evaluate = async (fn) => {
      if (fn !== collectElements) return 'settled'
      looks++
      return commands > 0 || (await visibleOn(looks)) ? [target] : []
    }
    const flow = runner(page)
    delete flow.adjusted
    flow.optionalLookupTimeoutMs = 1_500
    flow.lastInteraction = Date.now()
    flow.swipe = async () => {
      commands++
    }
    page.mouse.click = async () => {
      commands++
    }
    const started = Date.now()
    await flow.runFile(
      flowFile(`- repeat:
    while:
      notVisible:
        id: target
    times: 4
    commands:
      - ${command}
`)
    )
    return { commands, ms: Date.now() - started }
  }
  const swipeUp = 'swipe: { start: "50%, 85%", end: "50%, 45%", duration: 400 }'
  const tap = 'tapOn: { point: "50%, 50%" }'

  it('ends a swipe loop once its target is found, without waiting for it to go', async () => {
    const { commands, ms } = await timedLoop(swipeUp, () => true)
    expect(commands).toBe(0)
    expect(ms).toBeLessThan(1_000)
  })

  it('swipes on when the target flashes and goes, however slow the look', async () => {
    const { commands } = await timedLoop(swipeUp, async (look) => {
      await new Promise((resolve) => setTimeout(resolve, 250))
      return look === 1
    })
    expect(commands).toBe(1)
  })

  it('taps on when the target of a tap loop takes a moment to go', async () => {
    // It goes after three looks: a swipe loop would have stopped at the second.
    expect((await timedLoop(tap, (look) => look <= 3)).commands).toBe(1)
  })

  it('gives the target of a tap loop the full wait to go away', async () => {
    const { commands, ms } = await timedLoop(tap, () => true)
    expect(commands).toBe(0)
    expect(ms).toBeGreaterThanOrEqual(1_400)
  })

  it('copies text and matches it later, and continues past an optional miss', async () => {
    const page = fakePage({
      initial: { elements: [el('/0', { ids: ['execute-title'], texts: ['Back Squat'] })] },
    })
    const flow = runner(page)
    await flow.runFile(
      flowFile(`- extendedWaitUntil:
    visible:
      id: "warmup-skip|Skip warm-up"
    timeout: 1
    optional: true
- copyTextFrom:
    id: execute-title
- assertVisible:
    id: execute-title
    text: \${maestro.copiedText}
`)
    )
    expect(flow.scope.maestro.copiedText).toBe('Back Squat')
    expect(flow.records.map((record) => record.status)).toEqual(['skipped', 'passed', 'passed'])
  })

  it('fails with the command and selector when an assertion is false', async () => {
    const page = fakePage({ initial: { elements: [el('/0', { texts: ['Skip'] })] } })
    const flow = runner(page)
    await expect(flow.runFile(flowFile('- assertNotVisible: "Skip"\n'))).rejects.toThrow(
      'assertNotVisible: Assertion is false: text "Skip" is not visible'
    )
  })

  it('uses browser history for Maestro back and settles before assertions', async () => {
    const calls = []
    const page = fakePage({ initial: { elements: [] } })
    page.goBack = async () => calls.push('back')
    const flow = runner(page)
    flow.settle = async () => calls.push('settled')
    await flow.runFile(flowFile('- back\n'))
    expect(calls).toEqual(['back', 'settled'])
  })

  it('waits until nothing moves before it goes on, and no longer than it was told', async () => {
    let looks = 0
    let stillAfter = 4
    const page = fakePage({ initial: { elements: [] } })
    page.evaluate = async (fn) =>
      fn === collectBoxes ? `box at ${Math.min(++looks, stillAfter)}` : 'settled'
    await runner(page).runFile(flowFile('- waitForAnimationToEnd\n'))
    expect(looks).toBe(5)
    stillAfter = Infinity
    looks = 0
    await runner(page).runFile(flowFile('- waitForAnimationToEnd:\n    timeout: 300\n'))
    expect(looks).toBeGreaterThan(1)
    expect(looks).toBeLessThan(5)
  })

  it('rejects a command it does not support', async () => {
    const page = fakePage({ initial: { elements: [] } })
    await expect(runner(page).runFile(flowFile('- hideKeyboard\n'))).rejects.toThrow(
      /Unsupported command "hideKeyboard"/
    )
  })

  it('redacts persona passwords from failed selector/command errors and logs', async () => {
    const logged = []
    const page = fakePage({ initial: { elements: [] } })
    const flow = new FlowRunner({
      page,
      context: { clearCookies: async () => {} },
      outDir: path.join(dir, 'out'),
      env: { VERIFY_URL: 'http://app/', PERSONA_PASSWORD: 'secret-pw' },
      log: (line) => logged.push(line),
    })
    flow.adjusted = () => 0

    let thrown = null
    try {
      await flow.runFile(flowFile('- assertVisible: ${PERSONA_PASSWORD}\n'))
    } catch (error) {
      thrown = error
    }
    expect(thrown?.message).toBe('assertVisible: Assertion is false: text "[redacted]" is visible')
    expect(JSON.stringify(flow.records)).not.toContain('secret-pw')
    expect(logged.join('\n')).not.toContain('secret-pw')
    expect(redactText('bad secret-pw here', ['secret-pw'])).toBe('bad [redacted] here')
    expect(redactValue({ assertVisible: 'literal secret-pw' }, ['secret-pw'])).toEqual({
      assertVisible: 'literal [redacted]',
    })

    // Literal password inside YAML command itself is redacted from records and errors too.
    await expect(flow.runFile(flowFile('- assertVisible: "secret-pw"\n'))).rejects.toThrow(
      /\[redacted\]/
    )
    expect(JSON.stringify(flow.records)).not.toContain('secret-pw')

    // Password containing double quotes must not leak through JSON-escaped log lines or errors.
    const quotedLogged = []
    const quotedFlow = new FlowRunner({
      page: fakePage({ initial: { elements: [] } }),
      outDir: path.join(dir, 'out-quoted'),
      env: { VERIFY_URL: 'http://app/', PERSONA_PASSWORD: 'pw"with"quotes' },
      log: (line) => quotedLogged.push(line),
    })
    quotedFlow.adjusted = () => 0
    await expect(
      quotedFlow.runFile(flowFile('- assertVisible: \'pw"with"quotes\'\n'))
    ).rejects.toThrow(/\[redacted\]/)
    expect(JSON.stringify(quotedFlow.records)).not.toContain('pw"with"quotes')
    const quotedLogText = quotedLogged.join('\n')
    expect(quotedLogText).not.toContain('pw"with"quotes')
    expect(quotedLogText).not.toContain('pw\\"with\\"quotes')
    const loggedArgJson = quotedLogged[0].slice(quotedLogged[0].indexOf('assertVisible ') + 14)
    expect(JSON.parse(loggedArgJson)).toBe('[redacted]')
  })

  it('scrubs YAML-literal passwords out of runner.records and commands', async () => {
    const page = fakePage({ initial: { elements: [] } })
    const flow = runner(page)
    await flow.runFile(flowFile('- inputText: "secret-pw"\n'))
    expect(JSON.stringify(flow.records)).not.toContain('secret-pw')
  })

  it('ignores non-hittable elements only when tapOn requires pointer hit-testing', () => {
    const covered = el('/0', { texts: ['Save'], hittable: false })
    expect(pickMatch([covered], { text: 'Save' }).match).not.toBeNull()
    expect(pickMatch([covered], { text: 'Save' }, { requireHittable: true }).match).toBeNull()
  })

  it('refuses to wipe an --out directory containing unrecognized files, missing ownership markers, or unexpected logs/', () => {
    const foreign = path.join(dir, 'foreign')
    fs.mkdirSync(foreign, { recursive: true })
    fs.writeFileSync(path.join(foreign, 'keep.txt'), 'do not delete')
    expect(() => prepareOutDir(foreign)).toThrow(/Refusing to clean unrecognized/)
    expect(fs.readFileSync(path.join(foreign, 'keep.txt'), 'utf8')).toBe('do not delete')

    const logsNoMarker = path.join(dir, 'logs-no-marker')
    fs.mkdirSync(path.join(logsNoMarker, 'logs'), { recursive: true })
    fs.writeFileSync(path.join(logsNoMarker, 'logs/keep.txt'), 'keep me')
    expect(() => prepareOutDir(logsNoMarker)).toThrow(/missing runner ownership marker/)
    expect(fs.readFileSync(path.join(logsNoMarker, 'logs/keep.txt'), 'utf8')).toBe('keep me')

    const logsForeignWithMarker = path.join(dir, 'logs-foreign-with-marker')
    fs.mkdirSync(path.join(logsForeignWithMarker, 'logs'), { recursive: true })
    fs.writeFileSync(path.join(logsForeignWithMarker, '.pw-runner'), '')
    fs.writeFileSync(path.join(logsForeignWithMarker, 'logs/keep.txt'), 'keep me too')
    expect(() => prepareOutDir(logsForeignWithMarker)).toThrow(/unexpected in logs\//)
    expect(fs.readFileSync(path.join(logsForeignWithMarker, 'logs/keep.txt'), 'utf8')).toBe(
      'keep me too'
    )

    const dirMarker = path.join(dir, 'dir-marker')
    fs.mkdirSync(path.join(dirMarker, 'result.json'), { recursive: true })
    fs.mkdirSync(path.join(dirMarker, 'screenshots'), { recursive: true })
    fs.writeFileSync(path.join(dirMarker, 'screenshots/notes.txt'), 'keep notes')
    expect(() => prepareOutDir(dirMarker)).toThrow(/is not a file|Refusing to clean unrecognized/)
    expect(fs.readFileSync(path.join(dirMarker, 'screenshots/notes.txt'), 'utf8')).toBe(
      'keep notes'
    )

    const nestedNotes = path.join(dir, 'nested-notes')
    fs.mkdirSync(path.join(nestedNotes, 'screenshots'), { recursive: true })
    fs.writeFileSync(path.join(nestedNotes, 'result.json'), '{}')
    fs.writeFileSync(path.join(nestedNotes, 'screenshots/notes.txt'), 'keep notes too')
    expect(() => prepareOutDir(nestedNotes)).toThrow(/unexpected in screenshots\//)
    expect(fs.readFileSync(path.join(nestedNotes, 'screenshots/notes.txt'), 'utf8')).toBe(
      'keep notes too'
    )

    const owned = path.join(dir, 'owned')
    fs.mkdirSync(path.join(owned, 'logs'), { recursive: true })
    fs.mkdirSync(path.join(owned, 'attempt-1'), { recursive: true })
    fs.mkdirSync(path.join(owned, 'takeScreenshot'), { recursive: true })
    fs.mkdirSync(path.join(owned, 'startRecording'), { recursive: true })
    fs.writeFileSync(path.join(owned, 'commands.json'), '[]')
    fs.writeFileSync(path.join(owned, 'logs/runner.log'), 'ok\n')
    fs.writeFileSync(path.join(owned, 'takeScreenshot/01.png'), 'png')
    fs.writeFileSync(path.join(owned, 'startRecording/recording.mp4'), 'mp4')
    prepareOutDir(owned)
    expect(fs.existsSync(path.join(owned, 'commands.json'))).toBe(false)
    expect(fs.existsSync(path.join(owned, '.pw-runner'))).toBe(true)
    expect(fs.existsSync(path.join(owned, 'logs'))).toBe(true)
  })

  it('bounds findFfmpeg() probe timeout when ffmpeg hangs or ignores SIGTERM', () => {
    const hangScript = path.join(dir, 'hang-ffmpeg.sh')
    fs.writeFileSync(hangScript, '#!/bin/sh\nsleep 10\n')
    fs.chmodSync(hangScript, 0o755)
    const started = Date.now()
    expect(findFfmpeg({ timeoutMs: 150, candidates: [hangScript] })).toBe('')
    expect(Date.now() - started).toBeLessThan(2000)

    const trapTermScript = path.join(dir, 'trap-ffmpeg.sh')
    fs.writeFileSync(
      trapTermScript,
      `#!/bin/sh\nexec "${process.execPath}" -e "process.on('SIGTERM', () => {}); setTimeout(() => {}, 10000)"\n`
    )
    fs.chmodSync(trapTermScript, 0o755)
    const trapStarted = Date.now()
    expect(findFfmpeg({ timeoutMs: 200, candidates: [trapTermScript] })).toBe('')
    expect(Date.now() - trapStarted).toBeLessThan(1000)
  })

  it('terminates hung subprocesses within timeoutMs and does not exit(1) inside try', async () => {
    const started = Date.now()
    const res = await runProcess(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], {
      timeoutMs: 150,
      killGraceMs: 100,
    })
    expect(res.timedOut).toBe(true)
    expect(res.status).toBe(124)
    expect(Date.now() - started).toBeLessThan(3000)

    const src = fs.readFileSync(path.join(root, 'scripts/verify/pw-runner.mjs'), 'utf8')
    expect(src).toContain('process.exitCode = exitCode')
  })
})

describe('Chromium layout clipping and redaction', () => {
  it('excludes scroll-clipped elements from visibility, allows swiping them into view, blocks occluded taps, and scrubs failed runFlowFile output', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-chrome-'))
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end(`<!doctype html>
        <html>
          <body style="margin:0">
            <div id="status" style="height:24px">Idle</div>
            <div id="scroll" style="height:180px;width:400px;overflow-y:auto;position:relative">
              <div style="height:360px">Spacer</div>
              <button data-testid="clipped-btn" onclick="document.getElementById('status').textContent='Clicked'">Save</button>
            </div>
            <div style="position:relative;width:200px;height:60px">
              <button data-testid="covered-btn" style="width:160px;height:40px">Blocked</button>
              <div style="position:fixed;left:0;top:210px;width:300px;height:80px;z-index:20">Overlay</div>
            </div>
            <div>
              <button data-testid="disabled-pe-btn" style="pointer-events:none;width:160px;height:40px" onclick="document.getElementById('status').textContent='BadClick'">DisabledPE</button>
            </div>
            <div role="button" data-testid="role-wrap" style="width:160px;height:40px" onclick="document.getElementById('status').textContent='RoleClicked'">
              <span style="pointer-events:none">InnerLabel</span>
            </div>
            <main tabindex="-1" onclick="document.getElementById('status').textContent='MainClicked'">
              <button data-testid="disabled-wrap-btn" style="pointer-events:none;width:160px;height:40px">
                <span>NoSpanTap</span>
              </button>
            </main>
            <div role="radio" tabindex="-1" data-testid="season-choice-none" style="width:160px;height:40px" onclick="document.getElementById('status').textContent='RadioClicked'">
              <span style="pointer-events:none">No set season</span>
            </div>
            <button data-testid="load" onclick="setTimeout(() => document.getElementById('gear').setAttribute('aria-disabled', 'false'), 400)">Load</button>
            <div id="gear" role="button" tabindex="0" aria-disabled="true" data-testid="gear" style="width:160px;height:40px"
              onclick="if (this.getAttribute('aria-disabled') !== 'true') document.getElementById('status').textContent = 'Folded'">Home gear</div>
            <button aria-label="Start Workout" style="position:fixed;left:10px;top:520px;width:160px;height:40px;z-index:1" onclick="document.getElementById('status').textContent='BgStart'">Start Workout</button>
            <button data-testid="workout-detail-primary" aria-label="Start Workout" style="position:fixed;left:10px;top:520px;width:160px;height:40px;z-index:2" onclick="document.getElementById('status').textContent='FgStart'">Start Workout</button>
          </body>
        </html>`)
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${server.address().port}/`
    let browser = null
    try {
      browser = await launchBrowser()
      const flowPass = path.join(dir, 'clip-scroll.yaml')
      fs.writeFileSync(
        flowPass,
        `url: ${url}
---
- launchApp
- assertNotVisible:
    id: clipped-btn
- repeat:
    while:
      notVisible:
        id: clipped-btn
    times: 4
    commands:
      - swipe:
          start: "20%, 25%"
          end: "20%, 5%"
          duration: 150
- assertVisible:
    id: clipped-btn
- tapOn:
    id: clipped-btn
- assertVisible: "Clicked"
- tapOn: "InnerLabel"
- assertVisible: "RoleClicked"
- tapOn: "No set season"
- assertVisible: "RadioClicked"
- tapOn:
    id: "workout-detail-primary|Start Workout"
- assertVisible: "FgStart"
`
      )
      const resPass = await runFlowFile({
        browser,
        file: flowPass,
        outDir: path.join(dir, 'out-pass'),
        env: { VERIFY_URL: url, PERSONA_PASSWORD: 'ultra-secret-pw' },
        echo: () => {},
        timeouts: { lookup: 300, optionalLookup: 150 },
      })
      expect(resPass.status).toBe('passed')

      const flowDisabledPe = path.join(dir, 'disabled-pe.yaml')
      fs.writeFileSync(
        flowDisabledPe,
        `url: ${url}
---
- launchApp
- assertVisible:
    id: disabled-pe-btn
- tapOn:
    id: disabled-pe-btn
`
      )
      const resPeFail = await runFlowFile({
        browser,
        file: flowDisabledPe,
        outDir: path.join(dir, 'out-pe-fail'),
        env: { VERIFY_URL: url },
        echo: () => {},
        timeouts: { lookup: 250, optionalLookup: 150 },
      })
      expect(resPeFail.status).toBe('failed')

      const flowNoSpanTap = path.join(dir, 'no-span-tap.yaml')
      fs.writeFileSync(
        flowNoSpanTap,
        `url: ${url}
---
- launchApp
- assertVisible: "NoSpanTap"
- tapOn: "NoSpanTap"
`
      )
      const resNoSpanTap = await runFlowFile({
        browser,
        file: flowNoSpanTap,
        outDir: path.join(dir, 'out-no-span-tap'),
        env: { VERIFY_URL: url },
        echo: () => {},
        timeouts: { lookup: 250, optionalLookup: 150 },
      })
      expect(resNoSpanTap.status).toBe('failed')

      const flowOptionalNoSpanTap = path.join(dir, 'opt-no-span-tap.yaml')
      fs.writeFileSync(
        flowOptionalNoSpanTap,
        `url: ${url}
---
- launchApp
- tapOn:
    text: "NoSpanTap"
    optional: true
- assertNotVisible: "MainClicked"
`
      )
      const resOptionalNoSpanTap = await runFlowFile({
        browser,
        file: flowOptionalNoSpanTap,
        outDir: path.join(dir, 'out-opt-no-span-tap'),
        env: { VERIFY_URL: url },
        echo: () => {},
        timeouts: { lookup: 250, optionalLookup: 150 },
      })
      expect(resOptionalNoSpanTap.status).toBe('passed')
      const optCommands = JSON.parse(
        fs.readFileSync(path.join(dir, 'out-opt-no-span-tap/commands.json'), 'utf8')
      )
      expect(optCommands.find((entry) => entry.command?.tapOn)?.status).toBe('skipped')

      // A control disabled while a request runs (a Pressable writes
      // aria-disabled): the flow waits for it to be enabled before tapping
      const flowEnabled = path.join(dir, 'enabled.yaml')
      fs.writeFileSync(
        flowEnabled,
        `url: ${url}
---
- launchApp
- assertVisible:
    id: gear
    enabled: false
- assertNotVisible:
    id: gear
    enabled: true
- tapOn: "Load"
- extendedWaitUntil:
    visible:
      id: gear
      enabled: true
    timeout: 5000
- tapOn:
    id: gear
- assertVisible: "Folded"
`
      )
      const resEnabled = await runFlowFile({
        browser,
        file: flowEnabled,
        outDir: path.join(dir, 'out-enabled'),
        env: { VERIFY_URL: url },
        echo: () => {},
        timeouts: { lookup: 250, optionalLookup: 150 },
      })
      expect(resEnabled.status).toBe('passed')

      const flowBlocked = path.join(dir, 'blocked-secret.yaml')
      fs.writeFileSync(
        flowBlocked,
        `url: ${url}
---
- launchApp
- assertVisible:
    id: covered-btn
- tapOn:
    id: "covered-btn|ultra-secret-pw|\${PERSONA_PASSWORD}"
`
      )
      const resFail = await runFlowFile({
        browser,
        file: flowBlocked,
        outDir: path.join(dir, 'out-fail'),
        env: { VERIFY_URL: url, PERSONA_PASSWORD: 'ultra-secret-pw' },
        echo: () => {},
        timeouts: { lookup: 250, optionalLookup: 150 },
      })
      expect(resFail.status).toBe('failed')
      expect(resFail.error).not.toContain('ultra-secret-pw')
      expect(fs.readFileSync(path.join(dir, 'out-fail/logs/runner.log'), 'utf8')).not.toContain(
        'ultra-secret-pw'
      )
      expect(fs.readFileSync(path.join(dir, 'out-fail/commands.json'), 'utf8')).not.toContain(
        'ultra-secret-pw'
      )
    } finally {
      await browser?.close()
      server.close()
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }, 30_000)
})
