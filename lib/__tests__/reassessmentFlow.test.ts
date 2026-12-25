import {
  CORE_LIFT_ORDER,
  changedMaxes,
  checkInMaxesFrom,
  checkInParams,
  confirmLabel,
  decisionOf,
  difficultyOf,
  effortLabelOf,
  energyLabelOf,
  energyOf,
  EFFORT_LABELS,
  ENERGY_LABELS,
  feltLine,
  isBlockFinished,
  legOf,
  maxesParams,
  maxesReady,
  nextStepLine,
  parseCheckInParams,
  pendingCheckInFrom,
  phaseAfter,
  phaseNameOf,
  reassessmentHeadline,
  reassessmentSummary,
  sentenceCase,
  skillLevelUp,
  type CheckInMax,
} from '../reassessmentFlow'

const PENDING_STATUS = {
  reassessmentPending: true,
  pendingForPhase: 'GPP',
  completionStats: {
    expected: 16,
    completed: 14,
    completionRate: 0.875,
    weeksPerPhase: 4,
    blockStartedAt: 0,
  },
  nextPhase: 'SPP',
  isFullCycleComplete: false,
  currentSkillLevel: 'Novice',
  canUpgradeSkillLevel: true,
  nextSkillLevel: 'Moderate',
}

describe('check-in answers', () => {
  it('maps every label to the value completeReassessment takes, and back', () => {
    for (const label of EFFORT_LABELS) {
      expect(effortLabelOf(difficultyOf(label))).toBe(label)
    }
    for (const label of ENERGY_LABELS) {
      expect(energyLabelOf(energyOf(label))).toBe(label)
    }
    expect(difficultyOf('Just right')).toBe('just_right')
    expect(difficultyOf('Too hard')).toBe('too_hard')
    expect(energyOf('Moderate')).toBe('moderate')
  })

  it('round-trips the answers through route params', () => {
    const answers = {
      difficulty: 'challenging' as const,
      energy: 'high' as const,
      notes: 'Left knee sore',
    }
    expect(parseCheckInParams(checkInParams(answers))).toEqual({ ...answers, maxesUpdated: false })
    expect(parseCheckInParams(maxesParams(answers, true))).toEqual({
      ...answers,
      maxesUpdated: true,
    })
  })

  it('refuses missing or unknown answers instead of saving a guess', () => {
    expect(parseCheckInParams({})).toBeNull()
    expect(parseCheckInParams({ difficulty: 'just_right' })).toBeNull()
    expect(parseCheckInParams({ difficulty: 'meh', energy: 'low' })).toBeNull()
    expect(parseCheckInParams({ difficulty: 'just_right', energy: '' })).toBeNull()
  })

  it('takes the first value of a repeated param', () => {
    expect(parseCheckInParams({ difficulty: ['too_easy', 'too_hard'], energy: ['low'] })).toEqual({
      difficulty: 'too_easy',
      energy: 'low',
      notes: '',
      maxesUpdated: false,
    })
  })

  it('reads the answers back as one line', () => {
    expect(feltLine({ difficulty: 'just_right', energy: 'moderate' })).toBe(
      'Just right · Moderate energy'
    )
    expect(feltLine({ difficulty: 'too_hard', energy: 'low' })).toBe('Too hard · Low energy')
  })
})

describe('the pending block', () => {
  it('is null until a check-in is pending', () => {
    expect(pendingCheckInFrom(undefined)).toBeNull()
    expect(pendingCheckInFrom(null)).toBeNull()
    expect(
      pendingCheckInFrom({ ...PENDING_STATUS, reassessmentPending: false, pendingForPhase: null })
    ).toBeNull()
  })

  it('names phases as words, never codes', () => {
    expect(pendingCheckInFrom(PENDING_STATUS)).toEqual({
      phase: 'Build',
      nextPhase: 'Train',
      isFullCycleComplete: false,
      startsAfterDate: false,
      completedSessions: 14,
      plannedSessions: 16,
      weeksInBlock: 4,
      skillLevelOnMoveOn: 'Moderate',
    })
    expect(phaseNameOf('SPP')).toBe('Train')
    expect(phaseNameOf('SSP')).toBe('Sharpen')
    expect(phaseNameOf('unknown')).toBe('Build')
  })

  it('never counts more sessions trained than were planned ("15 of 12")', () => {
    const pending = pendingCheckInFrom({
      ...PENDING_STATUS,
      completionStats: { ...PENDING_STATUS.completionStats!, expected: 12, completed: 15 },
    })
    expect(pending?.completedSessions).toBe(12)
    expect(pending?.plannedSessions).toBe(12)
  })

  it('wraps Sharpen to Build as a full cycle', () => {
    const pending = pendingCheckInFrom({
      ...PENDING_STATUS,
      pendingForPhase: 'SSP',
      nextPhase: 'GPP',
      isFullCycleComplete: true,
    })
    expect(pending).toMatchObject({
      phase: 'Sharpen',
      nextPhase: 'Build',
      isFullCycleComplete: true,
    })
  })

  it('treats missing stats as zero of zero', () => {
    expect(pendingCheckInFrom({ ...PENDING_STATUS, completionStats: null })).toMatchObject({
      completedSessions: 0,
      plannedSessions: 0,
      weeksInBlock: null,
    })
  })

  it('raises the skill level only for Too easy or Just right, as the mutation does', () => {
    const pending = pendingCheckInFrom(PENDING_STATUS)!
    expect(skillLevelUp(pending, 'too_easy')).toBe('Moderate')
    expect(skillLevelUp(pending, 'just_right')).toBe('Moderate')
    expect(skillLevelUp(pending, 'challenging')).toBeNull()
    expect(skillLevelUp(pending, 'too_hard')).toBeNull()
    const noRaise = pendingCheckInFrom({
      ...PENDING_STATUS,
      canUpgradeSkillLevel: false,
      nextSkillLevel: null,
    })!
    expect(skillLevelUp(noRaise, 'too_easy')).toBeNull()
  })
})

describe('the result in words', () => {
  it('calls a block complete only when every planned session was trained', () => {
    expect(isBlockFinished(16, 16)).toBe(true)
    expect(isBlockFinished(17, 16)).toBe(true)
    expect(isBlockFinished(15, 16)).toBe(false)
    expect(isBlockFinished(0, 0)).toBe(false)
    expect(reassessmentHeadline('Build', 16, 16)).toEqual({
      title: 'Build complete',
      label: 'You finished Build',
    })
    expect(reassessmentHeadline('Train', 9, 16)).toEqual({
      title: 'Your Train phase is over',
      label: 'Sessions trained in Train',
    })
    expect(reassessmentHeadline('Build', 0, 16).title).toBe('Your Build phase is over')
  })

  it('counts sessions plainly', () => {
    expect(reassessmentSummary(16, 16)).toBe('You trained every planned session in this phase.')
    expect(reassessmentSummary(0, 16)).toBe('You trained 0 of 16 planned sessions in this phase.')
    expect(reassessmentSummary(0, 0)).toBe('This phase had no planned sessions.')
  })
})

describe('the choice', () => {
  it('maps the screen ids to the mutation decision', () => {
    expect(decisionOf('move-on')).toBe('move_on')
    expect(decisionOf('repeat')).toBe('repeat')
  })

  it('draws the leg of the phase trained next', () => {
    expect(legOf(phaseAfter('move-on', 'Build', 'Train'))).toBe(1)
    expect(legOf(phaseAfter('repeat', 'Build', 'Train'))).toBe(0)
    expect(legOf(phaseAfter('move-on', 'Train', 'Sharpen'))).toBe(2)
    expect(legOf(phaseAfter('move-on', 'Sharpen', 'Build'))).toBe(0)
    expect(legOf(phaseAfter('repeat', 'Sharpen', 'Build'))).toBe(2)
  })

  it('states the one next step for the real phases', () => {
    expect(
      nextStepLine({
        phase: 'Build',
        nextPhase: 'Train',
        isFullCycleComplete: false,
        maxesUpdated: true,
        skillLevelUp: null,
      })
    ).toEqual({ label: 'Move on to Train', supporting: 'Train draws onto your board today.' })
  })

  it('says a new cycle and a skill raise when they apply', () => {
    expect(
      nextStepLine({
        phase: 'Sharpen',
        nextPhase: 'Build',
        isFullCycleComplete: true,
        maxesUpdated: false,
        skillLevelUp: 'Advanced',
      }).supporting
    ).toBe('A new cycle draws onto your board today. Your skill level goes up to Advanced.')
  })

  it('says the full plan waits when the athlete’s date is still ahead', () => {
    expect(
      nextStepLine({
        phase: 'Sharpen',
        nextPhase: 'Build',
        isFullCycleComplete: true,
        startsAfterDate: true,
        maxesUpdated: false,
        skillLevelUp: null,
      })
    ).toEqual({
      label: 'Move on to Build',
      supporting: 'Your full plan starts after your date.',
    })
  })

  it('labels the confirm button with what happens', () => {
    expect(confirmLabel('Train')).toBe('Confirm & start Train')
  })
})

describe('maxes', () => {
  const lifts = [
    { slug: 'trap_bar_deadlift', name: 'Trap Bar Deadlift', currentMax: null },
    { slug: 'goblet_squat', name: 'Goblet Squat', currentMax: 60 },
    { slug: 'back_squat', name: 'Back Squat', currentMax: 135 },
    { slug: 'bench_press', name: 'Bench Press', currentMax: 0 },
  ]

  it('lists the core lifts only, in order, in sentence case, with no max as null', () => {
    expect(checkInMaxesFrom(lifts)).toEqual([
      { slug: 'back_squat', name: 'Back squat', value: 135 },
      { slug: 'bench_press', name: 'Bench press', value: null },
      { slug: 'trap_bar_deadlift', name: 'Trap bar deadlift', value: null },
    ])
    expect(CORE_LIFT_ORDER).toEqual(['back_squat', 'bench_press', 'trap_bar_deadlift'])
    expect(sentenceCase('  BENCH PRESS ')).toBe('Bench press')
  })

  it('leaves out a core lift the query did not return', () => {
    expect(
      checkInMaxesFrom([{ slug: 'bench_press', name: 'Bench Press', currentMax: 145 }])
    ).toEqual([{ slug: 'bench_press', name: 'Bench press', value: 145 }])
  })

  const current: CheckInMax[] = [
    { slug: 'back_squat', name: 'Back squat', value: 135 },
    { slug: 'bench_press', name: 'Bench press', value: 145 },
    { slug: 'trap_bar_deadlift', name: 'Trap bar deadlift', value: null },
  ]

  it('is ready with nothing changed, and with a new lift left empty', () => {
    expect(maxesReady(current, {})).toBe(true)
    expect(maxesReady(current, { trap_bar_deadlift: null })).toBe(true)
    expect(maxesReady(current, { trap_bar_deadlift: 225 })).toBe(true)
  })

  it('is not ready when a lift that had a max is cleared or out of range', () => {
    expect(maxesReady(current, { back_squat: null })).toBe(false)
    expect(maxesReady(current, { back_squat: 0 })).toBe(false)
    expect(maxesReady(current, { bench_press: 2001 })).toBe(false)
    expect(maxesReady(current, { bench_press: 2000 })).toBe(true)
  })

  it('saves only the lifts that changed', () => {
    expect(changedMaxes(current, {})).toEqual([])
    expect(changedMaxes(current, { back_squat: 135, bench_press: 150 })).toEqual([
      { exerciseSlug: 'bench_press', oneRepMax: 150 },
    ])
    expect(changedMaxes(current, { trap_bar_deadlift: 182.5, back_squat: null })).toEqual([
      { exerciseSlug: 'trap_bar_deadlift', oneRepMax: 182.5 },
    ])
    expect(changedMaxes(current, { bench_press: 2500 })).toEqual([])
  })
})
