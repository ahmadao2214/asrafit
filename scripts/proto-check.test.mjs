import {
  COLOR_SCHEME,
  DEFAULT_SPORT,
  MIME,
  SCHEMES,
  SPORTS,
  contrastProblems,
  parseArgs,
  serveStatic,
  storiesFromIndex,
  storyUrl,
} from './proto-check.mjs'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('SPORTS', () => {
  it('lists every sport that has an animation in lib/sportAnimations.ts', () => {
    const source = readFileSync(join(__dirname, '../lib/sportAnimations.ts'), 'utf8')
    const slugs = [...source.matchAll(/^\s+['"]?([a-z-]+)['"]?: require\(/gm)].map((m) => m[1])
    expect([...SPORTS].sort()).toEqual([...slugs].sort())
    expect(SPORTS).toHaveLength(27)
  })
})

describe('parseArgs', () => {
  it('checks basketball in both schemes, after a build, by default', () => {
    expect(parseArgs([])).toEqual({
      sports: [DEFAULT_SPORT],
      schemes: SCHEMES,
      build: true,
      filter: null,
    })
    expect(SCHEMES).toEqual(['chalkboard', 'whiteboard'])
  })

  it('narrows to one sport, one scheme and a filter', () => {
    expect(
      parseArgs([
        '--sport',
        'ice-hockey',
        '--scheme',
        'whiteboard',
        '--filter',
        'today',
        '--no-build',
      ])
    ).toEqual({
      sports: ['ice-hockey'],
      schemes: ['whiteboard'],
      build: false,
      filter: 'today',
    })
  })

  it('takes every sport with --sport all', () => {
    expect(parseArgs(['--sport', 'all']).sports).toEqual(SPORTS)
  })

  it('rejects an unknown sport or scheme, a missing value and an unknown flag', () => {
    expect(() => parseArgs(['--sport', 'pickleball'])).toThrow(
      '--sport must be "all" or a sport slug'
    )
    expect(() => parseArgs(['--scheme', 'dark'])).toThrow(
      '--scheme must be one of chalkboard|whiteboard'
    )
    expect(() => parseArgs(['--sport'])).toThrow('--sport needs a value')
    expect(() => parseArgs(['--direction', 'a'])).toThrow('Unknown argument "--direction"')
  })
})

describe('COLOR_SCHEME', () => {
  it('runs the chalkboard dark and the whiteboard light, as useSportScheme reads them', () => {
    expect(COLOR_SCHEME).toEqual({ chalkboard: 'dark', whiteboard: 'light' })
  })
})

describe('storiesFromIndex', () => {
  const index = {
    entries: {
      'workbench-today--docs': {
        type: 'docs',
        id: 'workbench-today--docs',
        title: 'Workbench/Today',
        name: 'Docs',
      },
      'workbench-today--default': {
        type: 'story',
        id: 'workbench-today--default',
        title: 'Workbench/Today',
        name: 'Default',
      },
      'workbench-sheet--opens': {
        type: 'story',
        id: 'workbench-sheet--opens',
        title: 'Workbench/Sheet',
        name: 'Opens',
      },
    },
  }

  it('keeps stories only, narrowed by id', () => {
    expect(storiesFromIndex(index).map((story) => story.id)).toEqual([
      'workbench-today--default',
      'workbench-sheet--opens',
    ])
    expect(storiesFromIndex(index, 'sheet').map((story) => story.id)).toEqual([
      'workbench-sheet--opens',
    ])
  })
})

describe('storyUrl', () => {
  it('renders the story alone with the sport and scheme globals', () => {
    expect(
      storyUrl('http://127.0.0.1:5000', 'workbench-sheet--opens', {
        sport: 'track-sprints-jumps',
        scheme: 'whiteboard',
      })
    ).toBe(
      'http://127.0.0.1:5000/iframe.html?id=workbench-sheet--opens&viewMode=story&globals=sport:track-sprints-jumps;scheme:whiteboard'
    )
  })
})

describe('contrastProblems', () => {
  it('reports each failing element with its ratio and colours', () => {
    const results = {
      violations: [
        {
          id: 'color-contrast',
          nodes: [
            {
              target: ['#root', '.label'],
              any: [
                {
                  id: 'color-contrast',
                  data: {
                    contrastRatio: 2.1,
                    fgColor: '#777777',
                    bgColor: '#888888',
                    expectedContrastRatio: '4.5:1',
                  },
                },
              ],
            },
          ],
        },
        { id: 'region', nodes: [{ target: ['main'] }] },
      ],
    }
    expect(contrastProblems(results)).toEqual([
      'color-contrast: #root .label 2.1:1 (#777777 on #888888, needs 4.5:1)',
    ])
  })

  it('is empty when nothing fails', () => {
    expect(contrastProblems({ violations: [] })).toEqual([])
    expect(contrastProblems(undefined)).toEqual([])
  })
})

describe('serveStatic', () => {
  it('serves files on a free port, answers the favicon, and 404s the rest', async () => {
    const root = mkdtempSync(join(tmpdir(), 'proto-check-'))
    writeFileSync(join(root, 'index.json'), '{"ok":true}')
    const server = await serveStatic(root)
    try {
      expect(server.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
      const ok = await fetch(`${server.origin}/index.json`)
      expect([ok.status, await ok.json()]).toEqual([200, { ok: true }])
      const favicon = await fetch(`${server.origin}/favicon.ico`)
      expect(favicon.status).toBe(204)
      const missing = await fetch(`${server.origin}/nope.js`)
      expect(missing.status).toBe(404)
    } finally {
      await server.close()
    }
  })

  it('serves wasm as application/wasm, which streaming instantiation needs', async () => {
    expect(MIME['.wasm']).toBe('application/wasm')
    const root = mkdtempSync(join(tmpdir(), 'proto-check-'))
    writeFileSync(join(root, 'player.wasm'), Buffer.from([0, 97, 115, 109]))
    const server = await serveStatic(root)
    try {
      const wasm = await fetch(`${server.origin}/player.wasm`)
      expect([wasm.status, wasm.headers.get('content-type')]).toEqual([200, 'application/wasm'])
    } finally {
      await server.close()
    }
  })
})
