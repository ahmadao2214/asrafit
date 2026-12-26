import { CLOSED, hasChanges, rowsStep, type RowsEditing, type RowsPage } from '../rowsEditing'
import { keptSets, rowProgress, setMarks } from '../sessionEdit'
import { GYM_SETUP } from '../trainingEquipment'
import { placeKey, planDraft, type Choice } from '../workoutDraft'
import { skippedText } from '../workoutScreenText'

const lift = (slug: string) => ({
  slug,
  name: slug,
  kind: 'lift' as const,
  side: 'push' as const,
  family: slug as Choice['family'],
  sets: 3,
  reps: '8',
  restSeconds: 60,
  buildUp: false,
  longRest: false,
})
const page = (rowsVersion = 0): RowsPage => ({
  rowsVersion,
  workout: {
    athlete: { ageGroup: '18-35', yearsOfExperience: 5, phase: 'GPP', week: 1 },
    places: {
      [placeKey(GYM_SETUP)]: {
        rows: ['bench', 'row'].map((slug, i) => ({
          ...lift(slug),
          id: String(i),
          own: lift(slug),
        })),
        choices: [{ ...lift('curl'), needs: [], recommended: true }],
      },
    },
  },
  draft: planDraft(GYM_SETUP),
  details: { rows: [], own: [], choices: [] },
})
const { workout } = page()
const less = { type: 'DO', event: { type: 'SETS', id: '0', by: -1 }, workout } as const
const run = (...events: Parameters<typeof rowsStep>[1][]) =>
  events.reduce<RowsEditing>(rowsStep, CLOSED)
const open = [{ type: 'OPEN' }, { type: 'PAGE', page: page() }] as const
const shown = (state: RowsEditing) => {
  if (state.is === 'closed' || state.is === 'loading') throw new Error(state.is)
  return state
}

describe('changing a started workout, step by step', () => {
  it('loads, takes a change, and closes once it is saved', () => {
    expect(run({ type: 'OPEN' }).is).toBe('loading')
    expect(hasChanges(shown(run(...open)))).toBe(false)
    const changed = shown(run(...open, less))
    expect([changed.is, hasChanges(changed)]).toEqual(['editing', true])
    expect(run(...open, less, { type: 'SAVE' }, { type: 'CLOSE' })).toBe(CLOSED)
  })

  it('takes no change while one is on its way', () => {
    const saving = run(...open, less, { type: 'SAVE' })
    expect(rowsStep(saving, less)).toBe(saving)
    expect(rowsStep(saving, { type: 'SAVE' })).toBe(saving)
    expect(rowsStep(saving, { type: 'SKIPPED_REST', id: '0' })).toBe(saving)
    // Its own change comes back before the answer does
    expect(rowsStep(saving, { type: 'PAGE', page: page(1) })).toBe(saving)
  })

  it('keeps the changes when a save fails, to try again or change more', () => {
    const failed = run(...open, less, { type: 'SAVE' }, { type: 'FAILED' })
    expect([failed.is, hasChanges(shown(failed))]).toEqual(['failed', true])
    expect(rowsStep(failed, { type: 'SAVE' }).is).toBe('saving')
    expect(rowsStep(failed, less).is).toBe('editing')
    // Looking around is not a change
    const look = { type: 'DO', event: { type: 'OPEN', sheet: { is: 'add' } }, workout } as const
    expect(rowsStep(failed, look).is).toBe('failed')
  })

  it('starts over from the workout as another phone left it, and says so', () => {
    const saving = [...open, less, { type: 'SAVE' }] as const
    for (const state of [
      run(...open, less, { type: 'PAGE', page: page(1) }),
      run(...saving, { type: 'STALE', page: page(1) }),
      run(...saving, { type: 'FAILED' }, { type: 'PAGE', page: page(1) }),
    ]) {
      const { is, notice, page: at } = shown(state)
      expect([is, at.rowsVersion, hasChanges(shown(state))]).toEqual(['editing', 1, false])
      expect(notice).toBe('Changed on your other phone.')
    }
  })

  it('closes when the workout is over, and an answer after that changes nothing', () => {
    expect(run(...open, { type: 'PAGE', page: null })).toBe(CLOSED)
    expect(
      run({ type: 'FAILED' }, { type: 'STALE', page: page() }, { type: 'PAGE', page: page() })
    ).toBe(CLOSED)
  })

  it('undoes only the skipped row’s own changes', () => {
    const other = { type: 'DO', event: { type: 'SETS', id: '1', by: 1 }, workout } as const
    const { draft } = shown(run(...open, less, other, { type: 'SKIPPED_REST', id: '0' })).screen
    expect(Object.keys(draft.hand.rows)).toEqual(['1'])
  })
})

describe('how far a row is', () => {
  const [open_, logged, skipped] = ['open', 'logged', 'skipped'] as const
  const said = (marks: Parameters<typeof rowProgress>[0], sets: number) => {
    const row = rowProgress(marks, sets)
    return [row.isBegun, row.isDone, skippedText(row)]
  }

  it('is done when every set is behind them, and says what was skipped', () => {
    expect(said(undefined, 3)).toEqual([false, false, ''])
    expect(said([logged, open_, open_], 3)).toEqual([true, false, ''])
    expect(said([logged, logged], 2)).toEqual([true, true, ''])
    expect(said([logged, logged, skipped, skipped], 4)).toEqual([true, true, 'Last 2 skipped'])
    expect(said([logged, skipped], 2)).toEqual([true, true, 'Last set skipped'])
    expect(said([skipped, logged], 2)).toEqual([true, true, '1 skipped'])
    expect(said([skipped, skipped], 2)).toEqual([true, true, 'Skipped'])
  })

  it('is open again with one more set', () => {
    expect(said([logged, logged], 3)).toEqual([true, false, ''])
  })

  it('keeps the sets logged here, and those another phone logged for rows not shown here', () => {
    const marks = {
      '1': setMarks([
        { completed: true, skipped: false },
        { completed: false, skipped: false },
      ]),
      '2': [open_],
    }
    // Unlogged here since the page was read: it can go
    expect(keptSets({ '2': 1, '3': 2 }, marks)).toEqual({ '1': 1, '3': 2 })
  })
})
