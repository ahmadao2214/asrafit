import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  appSourceFiles,
  calledFunctions,
  deployedFunctions,
  functionRefs,
  missingFunctions,
} from './backend-check.mjs'

describe('backend check', () => {
  it('names functions the way convex function-spec does', () => {
    const source = `
      const me = useQuery(api.users.getCurrentUser)
      const save = useMutation(api.admin.programs.save)
      const typed: typeof api.users = x
      const unrelated = myapi.users.getCurrentUser
    `
    expect([...functionRefs(source)].sort()).toEqual([
      'admin/programs.js:save',
      'users.js:getCurrentUser',
    ])
  })

  it('lists only public functions as deployed', () => {
    const spec = {
      functions: [
        { identifier: 'users.js:getCurrentUser', visibility: { kind: 'public' } },
        { identifier: 'users.js:cleanup', visibility: { kind: 'internal' } },
      ],
    }
    expect([...deployedFunctions(spec)]).toEqual(['users.js:getCurrentUser'])
  })

  it('reports what production lacks, sorted', () => {
    const called = new Set(['users.js:setGender', 'users.js:getCurrentUser', 'a.js:b'])
    const deployed = new Set(['users.js:getCurrentUser'])
    expect(missingFunctions(called, deployed)).toEqual(['a.js:b', 'users.js:setGender'])
  })

  it('reads app source only: no tests, stories, Convex or scripts', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backend-check-'))
    try {
      const write = (file, text) => {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
        fs.writeFileSync(path.join(dir, file), text)
      }
      write('hooks/useToday.ts', 'useQuery(api.today.get)')
      write('hooks/__tests__/useToday.test.ts', 'useQuery(api.test.only)')
      write('components/Card.stories.tsx', 'useQuery(api.story.only)')
      write('convex/today.ts', 'api.internal.only')
      write('scripts/x.ts', 'api.script.only')
      write('e2e-artifacts/scratch.ts', 'api.scratch.only')
      expect(appSourceFiles(dir).map((file) => path.relative(dir, file))).toEqual([
        'hooks/useToday.ts',
      ])
      expect([...calledFunctions(dir)]).toEqual(['today.js:get'])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('finds the functions this app calls today', () => {
    expect(calledFunctions().has('users.js:getCurrentUser')).toBe(true)
  })

  // The check reads comments too: one that named a made-up function held every
  // release until it was reworded.
  it('finds every function the app names in this repo', () => {
    const convex = path.resolve(import.meta.dirname, '../../convex')
    const undefinedHere = [...calledFunctions()].filter((ref) => {
      const [file, name] = ref.split('.js:')
      const source = path.join(convex, `${file}.ts`)
      if (!fs.existsSync(source)) return true
      return !new RegExp(`export (const|function) ${name}\\b`).test(fs.readFileSync(source, 'utf8'))
    })
    expect(undefinedHere).toEqual([])
  })
})
