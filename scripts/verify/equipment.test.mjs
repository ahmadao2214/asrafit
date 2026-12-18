import path from 'node:path'
import { loadFlow } from './pw-runner.mjs'
import { androidSuiteSteps } from './android.mjs'
import { root } from './flows.mjs'
import { assertEquipmentTarget } from './persona.mjs'
import { E2E_DEV_HOST } from './targets.mjs'
import {
  assertSettingsEquipment,
  assertWorkoutEquipment,
  needsInspect,
  webSuiteSteps,
} from './run.mjs'

const email = 'e2e.1+clerk_test@example.com'
const gym = { mode: 'gym', gear: [] }
const home = { mode: 'home', gear: [] }

describe('equipment flow', () => {
  it('permits the local E2E host and verified previews with test Clerk only', () => {
    const local = { mode: 'local', host: E2E_DEV_HOST, clerkSecret: 'sk_test_x' }
    expect(() => assertEquipmentTarget(local)).not.toThrow()
    const other = { ...local, host: 'another-project.convex.cloud' }
    expect(() => assertEquipmentTarget(other)).toThrow(/wander-fit-e2e/)
    expect(() => assertEquipmentTarget({ ...other, mode: 'dev' })).toThrow(/wander-fit-e2e/)
    expect(() => assertEquipmentTarget({ ...other, mode: 'preview' })).not.toThrow()
    expect(() => assertEquipmentTarget({ ...local, clerkSecret: 'sk_live_x' })).toThrow(/test key/)
  })

  it('uses the same fixture, journey and persisted checks on web and Android', () => {
    const flow = 'workout-equipment'
    const calls = []
    const create = (state) => ({ email, state })
    const io = {
      createPersona: create,
      createSeededPersona: create,
      inspectPersona: (persona, name) => calls.push([persona.state, name]),
    }
    for (const [dir, steps] of [
      ['web', webSuiteSteps('http://127.0.0.1', io)],
      ['native', androidSuiteSteps(io)],
    ]) {
      const entry = loadFlow(path.join(root, '.maestro', dir, flow + '.yaml'))
      expect(entry.commands.at(-1)).toEqual({ runFlow: '../journeys/workout-equipment.yaml' })
      steps.verify(flow, steps.createPersona(flow))
    }
    expect(calls).toEqual([
      ['equipment', flow],
      ['equipment', flow],
    ])
    const journey = loadFlow(path.join(root, '.maestro/journeys/workout-equipment.yaml'))
    const ids = journey.commands.map((step) => step.tapOn?.id?.split('|')[0]).filter(Boolean)
    expect(ids).toContain('workout-equipment-home')
    // The session the inspect expects (Home with no gear) is the Bodyweight preset
    expect(ids).toContain('workout-equipment-bodyweight')
    expect(ids.indexOf('workout-equipment-bodyweight')).toBeLessThan(
      ids.indexOf('workout-detail-primary')
    )
    expect(ids.filter((id) => id === 'equipment-restore-back_squat')).toHaveLength(2)
    expect(ids.indexOf('equipment-skip-trap_bar_deadlift')).toBeGreaterThan(0)
    expect(ids.indexOf('workout-detail-primary')).toBeGreaterThan(
      ids.indexOf('equipment-skip-trap_bar_deadlift')
    )
  })

  it('requires the exact Home gear saved through Settings', () => {
    expect(needsInspect('app-settings')).toBe(true)
    const inspect = (equipmentSetup) =>
      assertSettingsEquipment(JSON.stringify({ found: true, equipmentSetup }), email)
    expect(() => inspect({ ...home, gear: ['dumbbell'] })).not.toThrow()
    for (const setup of [null, gym, home, { ...home, gear: ['dumbbell', 'band'] }]) {
      expect(() => inspect(setup)).toThrow(/dumbbells/)
    }
  })
})

describe('workout equipment inspect', () => {
  const session = {
    equipmentSetup: home,
    status: 'in_progress',
    templateExerciseIds: ['warm', 'squat', 'trap'],
    exerciseIds: ['warm', 'body', 'trap'],
    mainIndices: [1, 2],
    skippedIndices: [0, 2],
    loggedIndices: [1],
    prescriptions: [
      { sourceId: 'squat', exerciseId: 'body' },
      { sourceId: 'trap', exerciseId: 'trap', equipmentSkipped: true },
    ],
  }
  const inspect = (changes = {}, account = {}) =>
    assertWorkoutEquipment(
      JSON.stringify({
        found: true,
        equipmentSetup: gym,
        equipmentIds: { back_squat: 'squat', bodyweight_squat: 'body', trap_bar_deadlift: 'trap' },
        sessions: [{ ...session, ...changes }],
        ...account,
      }),
      email
    )

  it('compares template indices including warmups to main-only prescriptions', () => {
    expect(inspect()).toMatchObject({ equipmentSetup: gym, sessionSetup: home })
    expect(() => inspect({}, { equipmentSetup: home })).toThrow(/Gym/)
    expect(() => inspect({}, { equipmentIds: undefined })).toThrow(/fixture/)
    expect(() => inspect({}, { sessions: [] })).toThrow(/one in-progress/)
    expect(() => inspect({}, { sessions: [session, session] })).toThrow(/one in-progress/)
    expect(() => inspect({ equipmentSetup: gym })).toThrow(/Home/)
    expect(() => inspect({ equipmentSetup: { ...home, gear: ['band'] } })).toThrow(/Home/)
    expect(() => inspect({ status: 'abandoned' })).toThrow(/in-progress/)
  })

  it('rejects preview-only swaps, wrong sources, inconsistent snapshots and unskipped gaps', () => {
    expect(() => inspect({ exerciseIds: session.templateExerciseIds })).toThrow(/prescriptions/)
    expect(() => inspect({ exerciseIds: ['body', 'trap'] })).toThrow(/template/)
    expect(() => inspect({ prescriptions: [] })).toThrow(/prescriptions/)
    for (const replacement of ['squat', 'unapproved']) {
      expect(() =>
        inspect({
          exerciseIds: ['warm', replacement, 'trap'],
          prescriptions: [{ sourceId: 'squat', exerciseId: replacement }, session.prescriptions[1]],
        })
      ).toThrow(/Bodyweight Squat/)
    }
    expect(() =>
      inspect({
        prescriptions: [{ sourceId: 'trap', exerciseId: 'body' }, session.prescriptions[1]],
      })
    ).toThrow(/prescriptions/)
    expect(() => inspect({ loggedIndices: [] })).toThrow(/Bodyweight Squat/)
    expect(() =>
      inspect({
        prescriptions: [session.prescriptions[0], { sourceId: 'trap', exerciseId: 'trap' }],
      })
    ).toThrow(/Trap Bar Deadlift/)
    expect(() => inspect({ skippedIndices: [0] })).toThrow(/Trap Bar Deadlift/)
    expect(() => inspect({ skippedIndices: [1, 2] })).toThrow(/Bodyweight Squat/)
  })
})
