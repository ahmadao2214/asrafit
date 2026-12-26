import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isGeneratedEmail } from './persona.mjs'
import { expectedAssistantAccess } from './flows.mjs'
import {
  archiveAttemptEvidence,
  assertFirstRun,
  assertReassessment,
  assertRepeatedWeek,
  assertWorkoutLoop,
  cleanupPending,
  createSignupPersona,
  finishPersonaCreate,
  hasCdpTransportCrash,
  isCdpTransportCrash,
  ownServerReady,
  playwrightIo,
  readPending,
  redactEvidence,
  restoreFiles,
  retryReason,
  serialQueue,
  runSuite,
  runSuiteAsync,
  runWithColdStartRetry,
  verifyConcurrency,
  verifyEngine,
  backendFingerprintPaths,
  DIRTY_TREE,
  fingerprintFromLsTree,
  settlePersona,
  sharedBackendAction,
  snapshotFiles,
  needsInspect,
  webSuiteSteps,
  writePending,
} from './run.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const runScript = path.join(root, 'scripts/verify/run.mjs')

it('selects the expected assistant deployment independently of what the page renders', () => {
  expect(expectedAssistantAccess('closed')).toBe('closed')
  expect(expectedAssistantAccess('enabled')).toBe('enabled')
  expect(() => expectedAssistantAccess('unknown')).toThrow(/VERIFY_ASSISTANT_ACCESS/)
})

function runCli(args, env) {
  return spawnSync(process.execPath, [runScript, ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 8000,
    env: { ...process.env, EXPO_PUBLIC_CONVEX_URL_E2E: '', ...env },
  })
}

describe('verify run', () => {
  it('rejects all when the e2e URL is missing', () => {
    const result = runCli(['all'])
    const output = `${result.stdout || ''}\n${result.stderr || ''}`
    expect(result.status).toBe(1)
    expect(output).toContain('EXPO_PUBLIC_CONVEX_URL_E2E')
    expect(output).not.toContain('driving signed-out screen')
    expect(output).not.toContain('exporting web')
  })

  it('stops the server after Maestro fails (VERIFY_ENGINE=maestro)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-run-'))
    const stub = path.join(dir, 'maestro-stub.mjs')
    const stateFile = path.join(dir, 'server.json')
    const probe = path.join(dir, 'probe.mjs')
    fs.writeFileSync(stub, '#!/bin/sh\nexit 2\n')
    fs.chmodSync(stub, 0o755)
    fs.writeFileSync(
      probe,
      `import { runDrive } from ${JSON.stringify(runScript)}\ntry {\n  await runDrive("http://127.0.0.1:1", false)\n} catch (error) {\n  process.exit(error.exitStatus ?? 1)\n}\n`
    )
    const sleeper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      detached: true,
      stdio: 'ignore',
    })
    sleeper.unref()
    fs.writeFileSync(stateFile, JSON.stringify({ pid: sleeper.pid, port: 1 }))

    try {
      const cli = runCli(['drive', 'http://127.0.0.1:1'], {
        MAESTRO_BIN: stub,
        VERIFY_ENGINE: 'maestro',
      })
      expect(cli.status).toBe(2)

      const cleaned = spawnSync(process.execPath, [probe], {
        cwd: root,
        encoding: 'utf8',
        timeout: 8000,
        env: {
          ...process.env,
          EXPO_PUBLIC_CONVEX_URL_E2E: '',
          MAESTRO_BIN: stub,
          VERIFY_ENGINE: 'maestro',
          VERIFY_STATE_FILE: stateFile,
        },
      })
      expect(cleaned.status).toBe(2)
      expect(fs.existsSync(stateFile)).toBe(false)
      // A reaped process is gone. An unreaped one is a zombie, which still
      // means cleanup's signal landed. A live server stays in S or R.
      let stat = ''
      const deadline = Date.now() + 1000
      while (Date.now() < deadline) {
        stat = spawnSync('ps', ['-p', String(sleeper.pid), '-o', 'stat='], {
          encoding: 'utf8',
        }).stdout.trim()
        if (stat === '' || stat.startsWith('Z')) break
        spawnSync('sleep', ['0.05'])
      }
      expect(stat === '' || stat.startsWith('Z')).toBe(true)
    } finally {
      try {
        process.kill(sleeper.pid)
      } catch {
        // already stopped
      }
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  // What the e2e-plan CI job has: these files and no node_modules
  function writePlanFiles(dir) {
    const write = (file, text) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
      fs.writeFileSync(path.join(dir, file), text)
    }
    for (const name of [
      ...['run.mjs', 'flows.mjs', 'targets.mjs', 'persona.mjs'].map((file) => `verify/${file}`),
      'ci/main-repeat.mjs',
    ]) {
      write(`scripts/${name}`, fs.readFileSync(path.join(root, 'scripts', name)))
    }
    write('.maestro/web/sign-in.yaml', 'url: ${VERIFY_URL}\n---\n- launchApp\n')
  }

  function plan(dir, env) {
    const output = path.join(dir, 'gh-output')
    fs.writeFileSync(output, '')
    const planned = spawnSync(process.execPath, ['scripts/verify/run.mjs', 'plan'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 8000,
      env: { ...process.env, GITHUB_OUTPUT: output, ...env },
    })
    expect(planned.status).toBe(0)
    return fs.readFileSync(output, 'utf8')
  }

  it('gives a stacked PR its own backend when the branch under it changed convex/', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-plan-stacked-'))
    const origin = path.join(dir, 'origin')
    const git = (...args) => {
      const user = ['-c', 'user.name=t', '-c', 'user.email=t@example.com']
      const { status, stderr } = spawnSync('git', ['-C', origin, ...user, ...args], {
        encoding: 'utf8',
      })
      if (status !== 0) throw new Error(stderr)
    }
    const commit = (file) => {
      fs.mkdirSync(path.dirname(path.join(origin, file)), { recursive: true })
      fs.writeFileSync(path.join(origin, file), '')
      git('add', '.')
      git('commit', '-qm', file)
    }
    // The two-commit checkout CI has. In a stack GitHub merges each pull request, from the lowest
    // up, onto main, and calls main the base of them all.
    const checkout = (...stack) => {
      git('checkout', '-q', '--detach', 'main')
      for (const head of stack) git('merge', '-q', '--no-ff', '-m', 'merge', head)
      const name = `${stack.join('-on-')}-merge`
      git('branch', name)
      const to = path.join(dir, name)
      const args = ['clone', '-q', '--depth=2', '-b', name, `file://${origin}`, to]
      expect(spawnSync('git', args).status).toBe(0)
      return to
    }
    try {
      fs.mkdirSync(origin)
      git('init', '-qb', 'main')
      writePlanFiles(origin)
      commit('README.md')
      git('checkout', '-qb', 'ui')
      commit('app/(auth)/sign-in.tsx')
      git('checkout', '-qb', 'backend', 'main')
      commit('convex/drafts.ts')
      commit('docs/drafts.md')
      git('checkout', '-qb', 'stacked')
      commit('app/(auth)/sign-in.tsx')
      git('checkout', '-qb', 'stacked-ui', 'ui')
      commit('docs/sign-in.md')
      commit('app/(auth)/sign-in.web.tsx')
      // Main moves on after the branches left it. That is not theirs.
      git('checkout', '-q', 'main')
      commit('convex/later.ts')

      const mode = (...stack) =>
        plan(checkout(...stack), {
          GITHUB_EVENT_NAME: 'pull_request',
          GITHUB_BASE_REF: 'main',
        }).match(/^mode=(.*)$/m)[1]
      expect(mode('backend', 'stacked')).toBe('preview')
      expect(mode('ui', 'stacked-ui')).toBe('shared')
      expect(mode('ui')).toBe('shared')
      expect(mode('backend')).toBe('preview')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }, 20_000)

  it('runs `run.mjs plan` with no node_modules installed (e2e-plan CI job)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-plan-no-deps-'))
    try {
      writePlanFiles(dir)
      const gh = plan(dir, { GITHUB_EVENT_NAME: 'push' })
      expect(gh).toContain('run_e2e=true')
      expect(gh).toContain('shards=')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('accepts only the child that bound the port', () => {
    expect(ownServerReady('42', 42)).toBe(true)
    expect(ownServerReady('99', 42)).toBe(false)
    expect(ownServerReady('', 42)).toBe(false)
  })

  it('does not mark a foreign server as ready', async () => {
    const port = await listenPort()
    const readyFile = path.join(os.tmpdir(), `verify-ready-${process.pid}-${port}`)
    const blocker = net.createServer((request, response) => {
      response.writeHead(200)
      response.end('other')
    })
    await new Promise((resolve) => blocker.listen(port, '127.0.0.1', resolve))
    const child = spawn(process.execPath, [runScript, 'serve'], {
      cwd: root,
      stdio: 'ignore',
      env: {
        ...process.env,
        EXPO_PUBLIC_CONVEX_URL_E2E: '',
        VERIFY_PORT: String(port),
        VERIFY_READY_FILE: readyFile,
      },
    })
    try {
      const code = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve('timeout'), 3000)
        child.once('exit', (status) => {
          clearTimeout(timer)
          resolve(status)
        })
      })
      expect(code).not.toBe('timeout')
      expect(fs.existsSync(readyFile)).toBe(false)
    } finally {
      child.kill()
      blocker.close()
      fs.rmSync(readyFile, { force: true })
    }
  })
})

describe('web suite', () => {
  function recorder({
    failDrive = [],
    failCreate = [],
    failAfterClerk = [],
    failDelete = [],
    failRedact = [],
  } = {}) {
    const calls = []
    let pending = []
    return {
      calls,
      pending: () => pending,
      steps: {
        createPersona: (flow) => {
          calls.push(`create ${flow}`)
          if (failCreate.includes(flow)) throw new Error('clerk down')
          const persona = { email: `e2e.${flow}+clerk_test@example.com`, password: `pw-${flow}` }
          if (failAfterClerk.includes(flow)) {
            const error = new Error('convex down')
            error.persona = persona
            throw error
          }
          return persona
        },
        drive: (flow) => {
          calls.push(`drive ${flow}`)
          if (failDrive.includes(flow)) throw new Error('Maestro exited 1')
        },
        redact: (flow) => {
          calls.push(`redact ${flow}`)
          if (failRedact.includes(flow)) throw new Error('log busy')
        },
        deletePersona: (persona) => {
          calls.push(`delete ${persona.email}`)
          if (failDelete.some((flow) => persona.email.startsWith(`e2e.${flow}+`))) {
            throw new Error('clerk 500')
          }
        },
        readPending: () => pending,
        writePending: (records) => {
          pending = records
        },
      },
    }
  }

  it('gives each flow its own persona and deletes it', () => {
    const { calls, steps } = recorder()
    const results = runSuite(['a', 'b'], steps, () => 0)
    expect(calls).toEqual([
      'create a',
      'drive a',
      'redact a',
      'delete e2e.a+clerk_test@example.com',
      'create b',
      'drive b',
      'redact b',
      'delete e2e.b+clerk_test@example.com',
    ])
    expect(results.map((result) => [result.flow, result.status, result.artifact])).toEqual([
      ['a', 'passed', 'e2e-web-a'],
      ['b', 'passed', 'e2e-web-b'],
    ])
  })

  it('deletes the persona and keeps going after a flow fails', () => {
    const { calls, steps } = recorder({ failDrive: ['a'] })
    const results = runSuite(['a', 'b'], steps, () => 0)
    expect(calls).toContain('delete e2e.a+clerk_test@example.com')
    expect(calls).toContain('drive b')
    expect(results[0]).toMatchObject({ status: 'failed', error: 'Maestro exited 1' })
    expect(results[1].status).toBe('passed')
  })

  it('fails a flow whose persona could not be deleted', () => {
    const { steps } = recorder({ failDelete: ['a'] })
    const [result] = runSuite(['a'], steps, () => 0)
    expect(result.status).toBe('failed')
    expect(result.error).toContain('persona delete failed')
  })

  it('deletes the Clerk user when create fails after the account exists', () => {
    const { calls, pending, steps } = recorder({ failAfterClerk: ['a'] })
    const [result] = runSuite(['a'], steps, () => 0)
    expect(calls).toEqual(['create a', 'redact a', 'delete e2e.a+clerk_test@example.com'])
    expect(result).toMatchObject({ status: 'failed', error: 'convex down' })
    expect(pending()).toEqual([])
  })

  it('does not drive or delete when persona create fails', () => {
    const { calls, steps } = recorder({ failCreate: ['a'] })
    const [result] = runSuite(['a'], steps, () => 0)
    expect(calls).toEqual(['create a'])
    expect(result).toMatchObject({ status: 'failed', error: 'clerk down' })
  })

  it('keeps a persona whose delete failed after the next flow finishes', () => {
    const { pending, steps } = recorder({ failDelete: ['a'] })
    runSuite(['a', 'b'], steps, () => 0)
    expect(pending()).toEqual([
      {
        email: 'e2e.a+clerk_test@example.com',
        flows: ['a'],
        scrubbed: true,
        deleted: false,
      },
    ])
  })

  it('keeps the password when the scrub fails and the account delete succeeds', () => {
    const { pending, steps } = recorder({ failRedact: ['a'] })
    const [result] = runSuite(['a'], steps, () => 0)
    expect(result.status).toBe('failed')
    expect(pending()).toEqual([
      {
        email: 'e2e.a+clerk_test@example.com',
        password: 'pw-a',
        flows: ['a'],
        scrubbed: false,
        deleted: true,
      },
    ])
  })
})

describe('concurrent web suite (Playwright)', () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

  function asyncRecorder({ failDrive = [], failDelete = [], failRedact = [] } = {}) {
    const calls = []
    const writes = []
    let pending = []
    let running = 0
    let maxRunning = 0
    return {
      calls,
      writes,
      maxRunning: () => maxRunning,
      pending: () => pending,
      steps: {
        createPersona: async (flow) => {
          calls.push(`create ${flow}`)
          await tick()
          return { email: `e2e.${flow}+clerk_test@example.com`, password: `pw-${flow}` }
        },
        drive: async (flow) => {
          running++
          maxRunning = Math.max(maxRunning, running)
          calls.push(`drive ${flow}`)
          await tick()
          await tick()
          running--
          if (failDrive.includes(flow)) throw new Error('Playwright flow failed: boom')
        },
        redact: (flow) => {
          calls.push(`redact ${flow}`)
          if (failRedact.includes(flow)) throw new Error('log busy')
        },
        deletePersona: async (persona) => {
          calls.push(`delete ${persona.email}`)
          await tick()
          if (failDelete.some((flow) => persona.email.startsWith(`e2e.${flow}+`))) {
            throw new Error('clerk 500')
          }
        },
        readPending: () => pending,
        writePending: (records) => {
          pending = records
          writes.push(records.map((record) => record.email))
        },
      },
    }
  }

  it('runs up to `concurrency` flows at once and keeps results in flow order', async () => {
    const { steps, maxRunning } = asyncRecorder()
    const results = await runSuiteAsync(['a', 'b', 'c', 'd'], steps, {
      concurrency: 2,
      now: () => 0,
    })
    expect(maxRunning()).toBe(2)
    expect(results.map((result) => [result.flow, result.status])).toEqual([
      ['a', 'passed'],
      ['b', 'passed'],
      ['c', 'passed'],
      ['d', 'passed'],
    ])
  })

  it('records every live persona as pending, and drops each once deleted', async () => {
    const { steps, writes, pending } = asyncRecorder()
    await runSuiteAsync(['a', 'b'], steps, { concurrency: 2, now: () => 0 })
    // Both personas are on record together while their flows run.
    expect(writes).toContainEqual(['e2e.a+clerk_test@example.com', 'e2e.b+clerk_test@example.com'])
    expect(pending()).toEqual([])
  })

  it('fails one flow, still cleans it up, and keeps a persona whose delete failed', async () => {
    const { steps, calls, pending } = asyncRecorder({ failDrive: ['a'], failDelete: ['b'] })
    const results = await runSuiteAsync(['a', 'b', 'c'], steps, { concurrency: 3, now: () => 0 })
    expect(results[0]).toMatchObject({ status: 'failed', error: 'Playwright flow failed: boom' })
    expect(results[1].status).toBe('failed')
    expect(results[1].error).toContain('persona delete failed')
    expect(results[2].status).toBe('passed')
    expect(calls).toContain('delete e2e.a+clerk_test@example.com')
    expect(pending()).toEqual([
      { email: 'e2e.b+clerk_test@example.com', flows: ['b'], scrubbed: true, deleted: false },
    ])
  })

  it('keeps the password while a scrub is open', async () => {
    const { steps, pending } = asyncRecorder({ failRedact: ['a'] })
    const [result] = await runSuiteAsync(['a'], steps, { now: () => 0 })
    expect(result.status).toBe('failed')
    expect(pending()).toEqual([
      {
        email: 'e2e.a+clerk_test@example.com',
        password: 'pw-a',
        flows: ['a'],
        scrubbed: false,
        deleted: true,
      },
    ])
  })

  it('inspects through async io before cleanup', async () => {
    const calls = []
    const io = {
      createSeededPersona: async (state) => {
        calls.push(`create ${state}`)
        return { email: 'e2e.1+clerk_test@example.com', password: 'pw' }
      },
      createSignupPersona: async () => ({
        email: 'e2e-2-signup+clerk_test@example.com',
        password: 'pw',
      }),
      inspectPersona: async (persona, flow) => {
        await tick()
        calls.push(`inspect ${flow}`)
        throw new Error('inspect failed')
      },
      runFlow: async (flow) => calls.push(`flow ${flow}`),
      redact: (flow) => calls.push(`redact ${flow}`),
      deletePersona: async (persona) => calls.push(`delete ${persona.email}`),
      readPending: () => [],
      writePending: () => {},
      releasePersona: () => {},
    }
    const [result] = await runSuiteAsync(
      ['workout-loop'],
      webSuiteSteps('http://127.0.0.1:1', io),
      { now: () => 0 }
    )
    expect(result).toMatchObject({ status: 'failed', error: 'inspect failed' })
    expect(calls).toEqual([
      'create onboarded',
      'flow workout-loop',
      'inspect workout-loop',
      'redact workout-loop',
      'delete e2e.1+clerk_test@example.com',
    ])
  })

  it('reads the engine and concurrency from the environment, and rejects bad values', () => {
    expect(verifyEngine(undefined)).toBe('playwright')
    expect(verifyEngine('Maestro')).toBe('maestro')
    expect(() => verifyEngine('cypress')).toThrow(/playwright or maestro/)
    expect(verifyConcurrency(undefined)).toBe(3)
    expect(verifyConcurrency('')).toBe(3)
    expect(verifyConcurrency('4')).toBe(4)
    expect(() => verifyConcurrency('0')).toThrow(/at least 1/)
    expect(() => verifyConcurrency('two')).toThrow(/at least 1/)
  })

  it('creates personas one at a time, because each create writes persona-latest.json', async () => {
    const serialize = serialQueue()
    const events = []
    const task =
      (name, fail = false) =>
      async () => {
        events.push(`start ${name}`)
        await tick()
        events.push(`end ${name}`)
        if (fail) throw new Error(`${name} failed`)
        return name
      }
    const results = await Promise.allSettled([
      serialize(task('a', true)),
      serialize(task('b')),
      serialize(task('c')),
    ])
    expect(events).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c'])
    expect(results.map((result) => result.status)).toEqual(['rejected', 'fulfilled', 'fulfilled'])
  })

  it('serializes releasePersona behind createSignupPersona in playwrightIo', async () => {
    const events = []
    let running = 0
    let maxRunning = 0
    const step = (label) => async () => {
      running++
      maxRunning = Math.max(maxRunning, running)
      events.push(`start:${label}`)
      await tick()
      events.push(`end:${label}`)
      running--
      return { email: `${label}@example.com`, password: 'pw' }
    }
    const io = playwrightIo(
      {},
      {
        createSignupPersona: step('create'),
        releasePersona: (persona) => step(`release:${persona.email}`)(),
      }
    )
    await Promise.all([io.createSignupPersona(), io.releasePersona({ email: 'a' })])
    expect(maxRunning).toBe(1)
    expect(events).toEqual(['start:create', 'end:create', 'start:release:a', 'end:release:a'])
  })
})

describe('persona modes', () => {
  function webIo({ failMaestro = [], inspectFound = true } = {}) {
    const calls = []
    let pending = []
    const io = {
      createSeededPersona: (state) => {
        calls.push(`create ${state}`)
        return {
          email: `e2e.${state === 'onboarded' ? 1 : 3}+clerk_test@example.com`,
          password: 'pw-in',
        }
      },
      createSignupPersona: () => {
        calls.push('create signup')
        return { email: 'e2e-2-signup+clerk_test@example.com', password: 'pw-up' }
      },
      inspectPersona: (persona, mode) => {
        calls.push(`inspect ${mode} ${persona.email}`)
        if (!inspectFound) throw new Error(`inspect failed for ${persona.email}`)
        return { found: true }
      },
      runFlow: (flow) => {
        calls.push(`maestro ${flow}`)
        if (failMaestro.includes(flow)) throw new Error('Maestro exited 1')
      },
      redact: (flow) => calls.push(`redact ${flow}`),
      deletePersona: (persona) => calls.push(`delete ${persona.email}`),
      readPending: () => pending,
      writePending: (records) => {
        pending = records
      },
      releasePersona: () => {},
    }
    return { calls, io, pending: () => pending }
  }

  it('signs in as an onboarded persona and runs the First Run without provisioning one', () => {
    const { calls, io } = webIo()
    const results = runSuite(
      ['sign-in', 'first-run'],
      webSuiteSteps('http://127.0.0.1:1', io),
      () => 0
    )
    expect(calls).toEqual([
      'create onboarded',
      'maestro sign-in',
      'redact sign-in',
      'delete e2e.1+clerk_test@example.com',
      'create signup',
      'maestro first-run',
      'inspect first-run e2e-2-signup+clerk_test@example.com',
      'redact first-run',
      'delete e2e-2-signup+clerk_test@example.com',
    ])
    expect(results.map((result) => result.status)).toEqual(['passed', 'passed'])
  })

  it('fails the First Run and still deletes when inspect does not match', () => {
    const { calls, io, pending } = webIo({ inspectFound: false })
    const [result] = runSuite(['first-run'], webSuiteSteps('http://127.0.0.1:1', io), () => 0)
    expect(result.status).toBe('failed')
    expect(result.error).toContain('inspect failed')
    expect(calls.slice(-2)).toEqual([
      'redact first-run',
      'delete e2e-2-signup+clerk_test@example.com',
    ])
    expect(pending()).toEqual([])
  })

  it('deletes the First Run address when Maestro fails, without inspecting', () => {
    const { calls, io } = webIo({ failMaestro: ['first-run'] })
    const [result] = runSuite(['first-run'], webSuiteSteps('http://127.0.0.1:1', io), () => 0)
    expect(result).toMatchObject({ status: 'failed', error: 'Maestro exited 1' })
    expect(calls).toEqual([
      'create signup',
      'maestro first-run',
      'redact first-run',
      'delete e2e-2-signup+clerk_test@example.com',
    ])
  })

  it('writes the signup record before Maestro with no Clerk or Convex call', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-signup-'))
    const file = path.join(dir, 'persona-latest.json')
    const masked = []
    try {
      const persona = createSignupPersona({
        file,
        now: () => 1731400000000,
        mask: (pw) => masked.push(pw),
      })
      expect(persona.email).toBe('e2e-1731400000000-signup+clerk_test@example.com')
      expect(isGeneratedEmail(persona.email)).toBe(true)
      expect(persona.password.length).toBeGreaterThanOrEqual(16)
      expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(persona)
      expect(fs.statSync(file).mode & 0o777).toBe(0o600)
      expect(masked).toEqual([persona.password])
      expect(persona).not.toHaveProperty('clerkId')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('inspects the flows that change the account, by flow rather than persona mode', () => {
    expect(needsInspect('sign-in')).toBe(false)
    expect(needsInspect('history')).toBe(false)
    expect(needsInspect('workout-exit-resume')).toBe(false)
    expect(needsInspect('first-run')).toBe(true)
    expect(needsInspect('workout-loop')).toBe(true)
    expect(needsInspect('repeated-week')).toBe(true)
    expect(needsInspect('reassessment')).toBe(true)
  })

  it("inspects the reassessment flow's phase-end persona after Maestro passes", () => {
    const { calls, io } = webIo()
    runSuite(['reassessment'], webSuiteSteps('http://127.0.0.1:1', io), () => 0)
    expect(calls.filter((call) => call.startsWith('create') || call.startsWith('inspect'))).toEqual(
      ['create phase-end', 'inspect reassessment e2e.3+clerk_test@example.com']
    )
  })

  it('requires the pending check-in cleared, one GPP check-in saved as move_on, SPP unlocked, and SPP week 1 day 1', () => {
    const email = 'e2e.3+clerk_test@example.com'
    const checkIn = {
      completedPhase: 'GPP',
      decision: 'move_on',
      phaseDifficulty: 'just_right',
      maxesUpdated: false,
    }
    const done = {
      found: true,
      email,
      hasProgram: true,
      phase: 'SPP',
      week: 1,
      day: 1,
      reassessmentPendingForPhase: null,
      sppUnlocked: true,
      reassessments: [checkIn],
      sessions: [],
    }
    expect(assertReassessment(`noise\n${JSON.stringify(done, null, 2)}\n`, email)).toMatchObject({
      phase: 'SPP',
      week: 1,
      day: 1,
      reassessmentPendingForPhase: null,
      sppUnlocked: true,
    })
    // The check-in never saved: still pending at the end of the block
    const pending = {
      ...done,
      phase: 'GPP',
      week: 4,
      day: 7,
      reassessmentPendingForPhase: 'GPP',
      sppUnlocked: false,
      reassessments: [],
    }
    expect(() => assertReassessment(JSON.stringify(pending), email)).toThrow(
      /\(phase, week, day, reassessmentPendingForPhase, sppUnlocked, reassessmentCount, completedPhase, decision, phaseDifficulty, maxesUpdated\)/
    )
    // Repeated Build instead of moving on (the old check-in's choice)
    expect(() =>
      assertReassessment(
        JSON.stringify({
          ...done,
          phase: 'GPP',
          sppUnlocked: false,
          reassessments: [{ ...checkIn, decision: 'repeat' }],
        }),
        email
      )
    ).toThrow(/\(phase, sppUnlocked, decision\)/)
    // Moved on, but the plan week carried over instead of starting SPP at its own week 1 day 1
    expect(() => assertReassessment(JSON.stringify({ ...done, week: 5, day: 7 }), email)).toThrow(
      /\(week, day\)/
    )
    expect(() =>
      assertReassessment(
        JSON.stringify({ ...done, reassessments: [{ ...checkIn, maxesUpdated: true }] }),
        email
      )
    ).toThrow(/\(maxesUpdated\)/)
    expect(() =>
      assertReassessment(JSON.stringify({ ...done, reassessments: [checkIn, checkIn] }), email)
    ).toThrow(/reassessmentCount/)
    // An inspect without the reassessment fields, as before this check existed
    const { reassessmentPendingForPhase, sppUnlocked, reassessments, ...older } = done
    expect(() => assertReassessment(JSON.stringify(older), email)).toThrow(
      /sppUnlocked, reassessmentCount/
    )
    expect(() => assertReassessment(JSON.stringify({ found: false, email }), email)).toThrow(
      /found/
    )
    expect(() => assertReassessment('', email)).toThrow(/no inspect output/)
  })

  it("inspects the workout loop's onboarded persona, and not the sign-in one", () => {
    const { calls, io } = webIo()
    runSuite(['sign-in', 'workout-loop'], webSuiteSteps('http://127.0.0.1:1', io), () => 0)
    expect(calls.filter((call) => call.startsWith('inspect'))).toEqual([
      'inspect workout-loop e2e.1+clerk_test@example.com',
    ])
  })

  it('requires one completed session with every exercise done and the program on day 2', () => {
    const email = 'e2e.1+clerk_test@example.com'
    const finished = {
      status: 'completed',
      exerciseIds: ['w', 'a', 'b'],
      mainExercises: 2,
      mainExercisesNotLogged: 0,
    }
    const done = {
      found: true,
      email,
      hasProgram: true,
      phase: 'GPP',
      week: 1,
      day: 2,
      sessions: [finished],
    }
    expect(assertWorkoutLoop(`noise\n${JSON.stringify(done, null, 2)}\n`, email)).toMatchObject({
      day: 2,
    })
    expect(() => assertWorkoutLoop(JSON.stringify({ ...done, day: 1 }), email)).toThrow(/\(day\)/)
    expect(() =>
      assertWorkoutLoop(
        JSON.stringify({ ...done, sessions: [{ ...finished, status: 'in_progress' }] }),
        email
      )
    ).toThrow(/sessionStatus/)
    // A main exercise missing, skipped, or short of its sets
    expect(() =>
      assertWorkoutLoop(
        JSON.stringify({ ...done, sessions: [{ ...finished, mainExercisesNotLogged: 1 }] }),
        email
      )
    ).toThrow(/allMainExercisesLogged/)
    // No template to compare with
    expect(() =>
      assertWorkoutLoop(
        JSON.stringify({
          ...done,
          sessions: [{ ...finished, mainExercises: null, mainExercisesNotLogged: null }],
        }),
        email
      )
    ).toThrow(/allMainExercisesLogged/)
    expect(() =>
      assertWorkoutLoop(JSON.stringify({ ...done, sessions: [finished, finished] }), email)
    ).toThrow(/sessionCount/)
    expect(() => assertWorkoutLoop(JSON.stringify({ ...done, sessions: [] }), email)).toThrow(
      /sessionCount, sessionStatus, allMainExercisesLogged/
    )
    expect(() => assertWorkoutLoop('', email)).toThrow(/no inspect output/)
  })

  it("requires week 3's own copy finished, then week 2's, and neither a redo", () => {
    const email = 'e2e.1+clerk_test@example.com'
    const [week3, week2] = ['GPP-3-1', 'GPP-2-2'].map((slotKey) => ({
      status: 'completed',
      slotKey,
      redo: false,
    }))
    const check = (...last) =>
      assertRepeatedWeek(
        JSON.stringify({ found: true, sessions: [{ status: 'completed' }, ...last] }),
        email
      )
    expect(check(week3, week2)).toEqual({
      statuses: 'completed, completed',
      weeks: 'GPP-3, GPP-2',
      redo: false,
    })
    expect(() => check(week2, week3)).toThrow(/\(weeks\)/)
    expect(() => check(week3)).toThrow(/weeks/)
    expect(() => check(week3, { ...week2, redo: true })).toThrow(/\(redo\)/)
    expect(() => check(week3, { ...week2, status: 'in_progress' })).toThrow(/\(statuses\)/)
    expect(() => assertRepeatedWeek('', email)).toThrow(/no inspect output/)
  })

  it('requires a saved GPP week 1 day 1 program and the first launch after the First Run', () => {
    const email = 'e2e-2-signup+clerk_test@example.com'
    const done = {
      found: true,
      email,
      intakeCompleted: true,
      onboardingCompleted: false,
      hasProgram: true,
      phase: 'GPP',
      week: 1,
      day: 1,
      firstLaunchRecorded: true,
      equipmentSetup: { mode: 'home', gear: [] },
    }
    const pretty = JSON.stringify(done, null, 2)
    expect(assertFirstRun(`noise\n${pretty}\n`, email)).toMatchObject({
      phase: 'GPP',
      week: 1,
      day: 1,
    })
    expect(() => assertFirstRun(JSON.stringify({ ...done, equipmentSetup: null }), email)).toThrow(
      /Home/
    )
    expect(() => assertFirstRun(JSON.stringify({ ...done, week: 2 }), email)).toThrow(/\(week\)/)
    expect(() =>
      assertFirstRun(JSON.stringify({ ...done, firstLaunchRecorded: false }), email)
    ).toThrow(/firstLaunchRecorded/)
    expect(() =>
      assertFirstRun(
        JSON.stringify({ ...done, hasProgram: false, phase: null, week: null, day: null }),
        email
      )
    ).toThrow(/hasProgram, phase, week, day/)
    expect(() => assertFirstRun(JSON.stringify({ found: false, email }), email)).toThrow(/found/)
    expect(() => assertFirstRun('', email)).toThrow(/no inspect output/)
  })
})

describe('pending personas', () => {
  it('drops a finished persona and keeps the password only while the scrub is open', () => {
    const persona = { email: 'e2e.1+clerk_test@example.com', password: 'pw' }
    const scrubbed = settlePersona([], persona, { flow: 'sign-in', scrubbed: true, deleted: false })
    expect(scrubbed).toEqual([
      { email: persona.email, flows: ['sign-in'], scrubbed: true, deleted: false },
    ])
    expect(
      settlePersona(scrubbed, persona, { flow: 'sign-in', scrubbed: true, deleted: true })
    ).toEqual([])
    const leaked = settlePersona([], persona, { flow: 'sign-in', scrubbed: false, deleted: true })
    expect(leaked[0].password).toBe('pw')
  })

  it('deletes later personas when an earlier delete fails', () => {
    const records = [
      { email: 'e2e.1+clerk_test@example.com', flows: ['sign-in'], scrubbed: true, deleted: false },
      { email: 'e2e.2+clerk_test@example.com', flows: ['sign-in'], scrubbed: true, deleted: false },
    ]
    const deleted = []
    let marked = 0
    let cleared = 0
    const hooks = {
      clearMarkers() {
        cleared += 1
      },
      markScrubbed() {
        marked += 1
      },
      redact() {},
      deleteAccount(record) {
        if (record.email.startsWith('e2e.1+')) throw new Error('clerk 500')
        deleted.push(record.email)
      },
      persist() {},
      release() {},
    }
    expect(() => cleanupPending(records, hooks)).toThrow(/teardown left 1 persona: e2e\.1\+/)
    expect(deleted).toEqual(['e2e.2+clerk_test@example.com'])
    expect(records.map((record) => record.deleted)).toEqual([false, true])
    expect(marked).toBe(1)
    expect(cleared).toBe(0)
  })

  it('withholds every upload marker when an earlier password scrub fails', () => {
    const records = [
      {
        email: 'e2e.1+clerk_test@example.com',
        password: 'pw-1',
        flows: ['sign-in'],
        scrubbed: false,
        deleted: true,
      },
      {
        email: 'e2e.2+clerk_test@example.com',
        password: 'pw-2',
        flows: ['first-run'],
        scrubbed: false,
        deleted: true,
      },
    ]
    let marked = 0
    let cleared = 0
    const redacted = []
    expect(() =>
      cleanupPending(records, {
        clearMarkers() {
          cleared += 1
        },
        markScrubbed() {
          marked += 1
        },
        redact(record) {
          redacted.push(record.email)
          if (record.email.startsWith('e2e.1+')) throw new Error('log busy')
        },
        deleteAccount() {},
        persist() {},
        release() {},
      })
    ).toThrow(/e2e\.1\+clerk_test@example.com/)
    expect(redacted).toEqual(['e2e.1+clerk_test@example.com', 'e2e.2+clerk_test@example.com'])
    expect(records.map((record) => record.scrubbed)).toEqual([false, true])
    expect(marked).toBe(0)
    expect(cleared).toBe(1)
  })

  it('round-trips the pending file and removes it when nothing is left', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-pending-'))
    const file = path.join(dir, 'persona-pending.json')
    try {
      const open = [
        {
          email: 'e2e.1+clerk_test@example.com',
          flows: ['sign-in'],
          scrubbed: false,
          deleted: false,
          password: 'pw',
        },
      ]
      writePending(open, file)
      expect(fs.statSync(file).mode & 0o777).toBe(0o600)
      expect(readPending(file)).toEqual(open)
      writePending([], file)
      expect(fs.existsSync(file)).toBe(false)
      expect(fs.readdirSync(dir).filter((name) => name.includes('.tmp.'))).toEqual([])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('does not attach another flow’s persona when persona create fails before writing', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-create-race-'))
    const file = path.join(dir, 'persona-latest.json')
    try {
      const flowA = JSON.stringify({ email: 'flow-a@example.com', password: 'pw-a' })
      fs.writeFileSync(file, flowA)

      let errSame = null
      try {
        finishPersonaCreate({ status: 1, stdout: '', stderr: '' }, { previousRaw: flowA, file })
      } catch (error) {
        errSame = error
      }
      expect(errSame?.persona).toBeUndefined()

      const flowB = JSON.stringify({ email: 'flow-b@example.com', password: 'pw-b' })
      fs.writeFileSync(file, flowB)
      let errNew = null
      try {
        finishPersonaCreate({ status: 1, stdout: '', stderr: '' }, { previousRaw: flowA, file })
      } catch (error) {
        errNew = error
      }
      expect(errNew?.persona?.email).toBe('flow-b@example.com')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('redacts persona passwords from error strings before result.json/web-results.json are written', async () => {
    const syncResults = runSuite(
      ['sign-in'],
      {
        createPersona: () => ({ email: 'a@example.com', password: 's3cret-sync-pw' }),
        drive: () => {
          throw new Error('assertVisible "s3cret-sync-pw" failed')
        },
        redact: () => {},
        deletePersona: () => {},
      },
      () => 0
    )
    expect(syncResults[0].status).toBe('failed')
    expect(syncResults[0].error).toBe('assertVisible "[redacted]" failed')

    const asyncResults = await runSuiteAsync(
      ['sign-in'],
      {
        createPersona: async () => ({ email: 'b@example.com', password: 's3cret-async-pw' }),
        drive: async () => {
          throw new Error('tapOn "s3cret-async-pw" missing')
        },
        redact: async () => {},
        deletePersona: async () => {},
      },
      { concurrency: 1, now: () => 0 }
    )
    expect(asyncResults[0].status).toBe('failed')
    expect(asyncResults[0].error).toBe('tapOn "[redacted]" missing')
  })
})

describe('evidence redaction', () => {
  it('removes the password from text evidence and leaves images alone', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-redact-'))
    try {
      fs.mkdirSync(path.join(dir, 'run/logs'), { recursive: true })
      fs.writeFileSync(
        path.join(dir, 'run/logs/maestro.log'),
        'Input text s3cretPW COMPLETED\ntext: s3cretPW\n'
      )
      fs.writeFileSync(path.join(dir, 'run/commands.json'), '{"text":"s3cretPW"}')
      fs.writeFileSync(path.join(dir, 'run/shot.png'), 's3cretPW')
      const keep = path.join(dir, 'persona.json')
      fs.writeFileSync(keep, 's3cretPW')
      expect(redactEvidence(dir, 's3cretPW', [keep])).toBe(2)
      expect(fs.readFileSync(path.join(dir, 'run/logs/maestro.log'), 'utf8')).toBe(
        'Input text [redacted] COMPLETED\ntext: [redacted]\n'
      )
      expect(fs.readFileSync(path.join(dir, 'run/commands.json'), 'utf8')).not.toContain('s3cretPW')
      expect(fs.readFileSync(path.join(dir, 'run/shot.png'), 'utf8')).toBe('s3cretPW')
      expect(fs.readFileSync(keep, 'utf8')).toBe('s3cretPW')
      expect(redactEvidence(dir, '')).toBe(0)
      expect(redactEvidence(path.join(dir, 'missing'), 's3cretPW')).toBe(0)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('archives failed cold-start attempt logs before retry and scrubs passwords across both attempts', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-retry-'))
    try {
      fs.mkdirSync(path.join(dir, '2026-11-22_150000/logs'), { recursive: true })
      fs.writeFileSync(path.join(dir, '2026-11-22_150000/logs/maestro.log'), 'crash with s3cretPW')
      expect(archiveAttemptEvidence(dir, 'attempt-1')).toBe(true)
      expect(fs.existsSync(path.join(dir, '2026-11-22_150000'))).toBe(false)
      expect(fs.existsSync(path.join(dir, 'attempt-1/2026-11-22_150000/logs/maestro.log'))).toBe(
        true
      )

      // Second attempt writes its own timestamped folder beside attempt-1/
      fs.mkdirSync(path.join(dir, '2026-11-22_150010/logs'), { recursive: true })
      fs.writeFileSync(path.join(dir, '2026-11-22_150010/logs/maestro.log'), 'pass with s3cretPW')

      expect(redactEvidence(dir, 's3cretPW')).toBe(2)
      expect(
        fs.readFileSync(path.join(dir, 'attempt-1/2026-11-22_150000/logs/maestro.log'), 'utf8')
      ).toBe('crash with [redacted]')
      expect(fs.readFileSync(path.join(dir, '2026-11-22_150010/logs/maestro.log'), 'utf8')).toBe(
        'pass with [redacted]'
      )
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

// Lines from the feedback flow's maestro.log, PR #163 run 45161483340 attempt 1 (#174).
const cdpCrashLog = [
  '11:04:47.500 [ INFO] maestro.cli.runner.MaestroCommandRunner.runCommands$lambda$0: Tap on id: first-run-sign-in RUNNING',
  '11:04:47.976 [ INFO] maestro.Maestro.tap-HgV9Ck0: Tapping on element:  UiElement(...resource-id=first-run-sign-in...)',
  '11:04:51.939 [ERROR] maestro.drivers.CdpWebDriver.invokeSuspend: Failed to execute JS',
  'java.lang.IllegalStateException: No message with id 60 received within 30000ms',
  '\tat maestro.drivers.CdpWebDriver.deviceInfo(CdpWebDriver.kt:276)',
  '11:04:52.986 [ERROR] maestro.orchestra.Orchestra.executeCommands: [Command execution] CommandFailed: null cannot be cast to non-null type kotlin.Int',
].join('\n')
const assertionLog =
  '00:31:39.396 [ERROR] maestro.orchestra.Orchestra.executeCommands: [Command execution] CommandFailed: Assertion is false: id: today-workout-card is visible'

describe('isCdpTransportCrash', () => {
  const running = (time, command) =>
    `${time} [ INFO] maestro.cli.runner.MaestroCommandRunner.runCommands$lambda$0: ${command} RUNNING`

  it('matches the real crash log', () => {
    expect(isCdpTransportCrash(cdpCrashLog)).toBe(true)
  })

  it('is not a crash when a real assertion failure comes after the crash lines', () => {
    expect(isCdpTransportCrash(`${cdpCrashLog}\n${assertionLog}`)).toBe(false)
  })

  it('is a crash when an earlier, recovered failure precedes it', () => {
    expect(isCdpTransportCrash(`${assertionLog}\n${cdpCrashLog}`)).toBe(true)
  })

  it('is not a crash when the page truly hung for the full timeout', () => {
    const hung = cdpCrashLog
      .replace('11:04:51.939', '11:05:18.976')
      .replace('11:04:52.986', '11:05:19.986')
    expect(isCdpTransportCrash(hung)).toBe(false)
    // An unrelated line logged just before the error must not shorten the gap.
    const noisy = hung.replace(
      '11:05:18.976 [ERROR]',
      '11:05:17.900 [ INFO] maestro.Maestro.takeScreenshot: Taking screenshot\n11:05:18.976 [ERROR]'
    )
    expect(isCdpTransportCrash(noisy)).toBe(false)
  })

  it('is not a crash when the exception belongs to an earlier command', () => {
    const laterCommand = [
      cdpCrashLog.split('\n').slice(0, 5).join('\n'),
      running('11:04:52.100', 'Tap on id: sign-in-email'),
      '11:04:52.400 [ERROR] maestro.drivers.CdpWebDriver.invokeSuspend: Failed to execute JS',
      'java.lang.IllegalStateException: Some other JS failure',
      cdpCrashLog.split('\n').at(-1),
    ]
    expect(isCdpTransportCrash(laterCommand.join('\n'))).toBe(false)
    // Same, with no JS error at all in the failing command.
    const noError = laterCommand.filter((_, index) => index !== 2 && index !== 3)
    expect(isCdpTransportCrash(noError.join('\n'))).toBe(false)
  })

  it('is not a crash when the null cast comes long after the exception', () => {
    expect(isCdpTransportCrash(cdpCrashLog.replace('11:04:52.986', '11:05:40.000'))).toBe(false)
  })

  it('declines when the command start is missing', () => {
    expect(isCdpTransportCrash(cdpCrashLog.split('\n').slice(1).join('\n'))).toBe(false)
  })

  it('handles a log that crosses midnight, and logs with no crash', () => {
    const midnight = cdpCrashLog
      .replace('11:04:47.500', '23:59:58.000')
      .replace('11:04:47.976', '23:59:58.500')
      .replace('11:04:51.939', '00:00:02.100')
      .replace('11:04:52.986', '00:00:03.100')
    expect(isCdpTransportCrash(midnight)).toBe(true)
    expect([isCdpTransportCrash(''), isCdpTransportCrash(assertionLog)]).toEqual([false, false])
  })
})

describe('Maestro retry after a DevTools transport crash', () => {
  const layout = (files) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-cdp-'))
    for (const [name, text] of Object.entries(files)) {
      const file = path.join(dir, name)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, text)
    }
    return dir
  }
  const log = '2026-11-23_110429/feedback/logs/maestro.log'
  const cases = [
    {
      name: 'crash at 33s',
      files: { [log]: cdpCrashLog },
      elapsedMs: 33_000,
      reason: 'cdp-transport',
    },
    {
      name: 'crash under 20s',
      files: { [log]: cdpCrashLog },
      elapsedMs: 13_000,
      reason: 'cold-start',
    },
    {
      name: 'assertion false at 40s',
      files: { [log]: assertionLog },
      elapsedMs: 40_000,
      reason: null,
    },
    {
      name: 'assertion false under 20s',
      files: { [log]: assertionLog },
      elapsedMs: 13_000,
      reason: null,
    },
    {
      name: 'assertion false after crash lines, under 20s',
      files: { [log]: `${cdpCrashLog}\n${assertionLog}` },
      elapsedMs: 13_000,
      reason: null,
    },
    { name: 'no log at all under 20s', files: {}, elapsedMs: 5_000, reason: 'cold-start' },
    {
      // A null cast whose JS error is not the transport exception: unproven.
      name: 'null cast from a different JS error, under 20s',
      files: {
        [log]: cdpCrashLog.replace(
          'No message with id 60 received within 30000ms',
          'Some other JS failure'
        ),
      },
      elapsedMs: 13_000,
      reason: null,
    },
    {
      name: 'assertion false after crash lines',
      files: { [log]: `${cdpCrashLog}\n${assertionLog}` },
      elapsedMs: 40_000,
      reason: null,
    },
    {
      name: 'only the websocket line',
      files: { [log]: cdpCrashLog.split('\n').slice(0, 5).join('\n') },
      elapsedMs: 33_000,
      reason: null,
    },
    {
      name: 'crash after a flow screenshot',
      files: { [log]: cdpCrashLog, 'run/takeScreenshot/01-today.png': 'png' },
      elapsedMs: 33_000,
      reason: null,
    },
    {
      name: 'crash only in an archived attempt',
      files: { [`attempt-1/${log}`]: cdpCrashLog, [log]: assertionLog },
      elapsedMs: 33_000,
      reason: null,
    },
    { name: 'passed', files: { [log]: cdpCrashLog }, elapsedMs: 33_000, status: 0, reason: null },
  ]

  it.each(cases)('$name → $reason', ({ files, elapsedMs, status = 1, reason }) => {
    const dir = layout(files)
    try {
      expect(retryReason(dir, { status, elapsedMs })).toBe(reason)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('reads a crash in a nested maestro.log and ignores attempt folders', () => {
    const dir = layout({ [`attempt-2/${log}`]: cdpCrashLog })
    try {
      expect(hasCdpTransportCrash(dir)).toBe(false)
      fs.mkdirSync(path.join(dir, '2026-11-23_110832/feedback/logs'), { recursive: true })
      fs.writeFileSync(path.join(dir, '2026-11-23_110832/feedback/logs/maestro.log'), cdpCrashLog)
      expect(hasCdpTransportCrash(dir)).toBe(true)
      expect(hasCdpTransportCrash(path.join(dir, 'missing'))).toBe(false)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('archives the crashed attempt and launches exactly once more', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-cdp-'))
    try {
      const trace = []
      const status = runWithColdStartRetry(
        dir,
        () => {
          trace.push('launch')
          const file = path.join(
            dir,
            trace.length === 1 ? log : '2026-11-23_110832/x/logs/maestro.log'
          )
          fs.mkdirSync(path.dirname(file), { recursive: true })
          fs.writeFileSync(file, cdpCrashLog)
          return { status: 1, elapsedMs: 33_000 }
        },
        ({ reason }) => trace.push(`retry:${reason}`)
      )
      expect({ status, trace }).toEqual({
        status: 1,
        trace: ['launch', 'retry:cdp-transport', 'launch'],
      })
      expect(fs.existsSync(path.join(dir, 'attempt-1', log))).toBe(true)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('convex file guard', () => {
  it('restores rewritten files and removes created ones', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-guard-'))
    try {
      fs.writeFileSync(path.join(dir, '.env.local'), 'KEEP=1\n')
      const snapshot = snapshotFiles(['.env.local', '.env'], dir)
      fs.writeFileSync(path.join(dir, '.env.local'), 'CONVEX_DEPLOYMENT=dev:other\n')
      fs.writeFileSync(path.join(dir, '.env'), 'NEW=1\n')
      restoreFiles(snapshot)
      expect(fs.readFileSync(path.join(dir, '.env.local'), 'utf8')).toBe('KEEP=1\n')
      expect(fs.existsSync(path.join(dir, '.env'))).toBe(false)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

function listenPort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

describe('sharedBackendAction', () => {
  it('reuses the backend when it already runs this convex/ tree', () => {
    expect(sharedBackendAction({ deployedTree: 'a', headTree: 'a', mainTree: 'b' })).toBe('reuse')
  })

  it("catches up when main's deploy is still queued behind this run", () => {
    expect(sharedBackendAction({ deployedTree: 'old', headTree: 'new', mainTree: 'new' })).toBe(
      'catch-up'
    )
  })

  it('catches up on the first run, before any tree was recorded', () => {
    expect(sharedBackendAction({ deployedTree: '', headTree: 'a', mainTree: 'a' })).toBe('catch-up')
  })

  it("never pushes a PR's convex/ that is behind main's tip", () => {
    expect(sharedBackendAction({ deployedTree: 'new', headTree: 'old', mainTree: 'new' })).toBe(
      'reuse-stale'
    )
    expect(sharedBackendAction({ deployedTree: 'newer', headTree: 'old', mainTree: 'new' })).toBe(
      'reuse-stale'
    )
  })

  it("reuses when main's tree can't be read", () => {
    expect(sharedBackendAction({ deployedTree: 'old', headTree: 'new', mainTree: '' })).toBe(
      'reuse-stale'
    )
    expect(sharedBackendAction({ deployedTree: 'old', headTree: '', mainTree: 'old' })).toBe(
      'reuse'
    )
  })
})

describe('backend fingerprint', () => {
  it('covers convex/, config and dependency files, and the files Convex imports', () => {
    expect(
      backendFingerprintPaths(['convex/a.ts', 'lib/sessionTiming.ts', 'lib/sessionTiming.ts'])
    ).toEqual(['bun.lock', 'convex', 'convex.json', 'lib/sessionTiming.ts', 'package.json'])
  })

  const listing = (...rows) => rows.map(([id, file]) => `100644 blob ${id}\t${file}`).join('\n')

  it('changes when an imported file outside convex/ changes', () => {
    const before = listing(['aaa', 'convex/a.ts'], ['bbb', 'lib/sessionTiming.ts'])
    const after = listing(['aaa', 'convex/a.ts'], ['ccc', 'lib/sessionTiming.ts'])
    expect(fingerprintFromLsTree(before)).not.toBe(fingerprintFromLsTree(after))
    expect(fingerprintFromLsTree('')).toBe('')
  })

  it('declines catch-up when main adds a standalone Convex file the PR lacks', () => {
    const pr = fingerprintFromLsTree(listing(['aaa', 'convex/a.ts']))
    const main = fingerprintFromLsTree(listing(['aaa', 'convex/a.ts'], ['ddd', 'convex/new.ts']))
    expect(pr).not.toBe(main)
    expect(sharedBackendAction({ deployedTree: '', headTree: pr, mainTree: main })).toBe(
      'reuse-stale'
    )
  })

  it('ignores convex tests and the convex README, like the preview selector', () => {
    const base = listing(['aaa', 'convex/a.ts'])
    const withTests = listing(
      ['aaa', 'convex/a.ts'],
      ['eee', 'convex/__tests__/a.test.ts'],
      ['fff', 'convex/README.md']
    )
    expect(fingerprintFromLsTree(withTests)).toBe(fingerprintFromLsTree(base))
  })

  it('a dirty deploy never matches a commit, so the next shared run catches up', () => {
    expect(sharedBackendAction({ deployedTree: DIRTY_TREE, headTree: 'a', mainTree: 'a' })).toBe(
      'catch-up'
    )
  })
})
