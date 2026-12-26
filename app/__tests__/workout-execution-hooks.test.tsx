import { AppState } from 'react-native'
import { act, renderHook } from '@testing-library/react-native'
import { useExerciseQueue } from '../../hooks/useExerciseQueue'
import { PAUSE_TIMEOUT_MS, usePauseResume } from '../../hooks/usePauseResume'
import { useRestTimer } from '../../hooks/useRestTimer'
import { AUTOSAVE_DELAY_MS, useSetLog } from '../../hooks/useSetLog'
import { useWarmupSequence } from '../../hooks/useWarmupSequence'
import { startExecution, type ExerciseCompletion } from '../../lib/workoutExecution'

// The hooks lifted out of the Execute route. They need React to run, so they
// are tested here, next to the screen that uses them (AGENTS.md).

const warmupStep = (id: string, warmupPhase?: string) => ({
  exerciseId: id,
  sets: 1,
  reps: '10',
  restSeconds: 0,
  orderIndex: 0,
  section: 'warmup',
  warmupPhase,
  exercise: { name: id },
})
const lift = (id: string, sets: number) => ({
  exerciseId: id,
  sets,
  reps: '10',
  restSeconds: 60,
  orderIndex: 0,
  section: 'main',
  exercise: { name: id },
})

const template = [
  warmupStep('cat_cow', 'mobility'),
  lift('goblet_squat', 2),
  lift('romanian_deadlift', 1),
  lift('plank', 1),
]
const NOW = new Date('2026-11-29T10:00:00Z').getTime()

beforeEach(() => {
  jest.useFakeTimers()
  jest.setSystemTime(NOW)
})
afterEach(() => {
  jest.useRealTimers()
})

describe('useExerciseQueue', () => {
  function loaded(order: number[] = [1, 2, 3], position = 0) {
    const hook = renderHook(() => useExerciseQueue(template))
    act(() => hook.result.current.load(order, position))
    return hook
  }

  it("shows the main exercises in the athlete's order", () => {
    const { result } = loaded([3, 1, 2])
    expect(result.current.exercises.map((e) => e.exerciseId)).toEqual([
      'plank',
      'goblet_squat',
      'romanian_deadlift',
    ])
    expect(result.current.current?.exerciseId).toBe('plank')
    expect(result.current.isLast).toBe(false)
  })

  it('steps on and back, and stops at both ends', () => {
    const { result } = loaded()
    let moved = true
    act(() => {
      moved = result.current.stepBack()
    })
    expect([moved, result.current.position]).toEqual([false, 0])

    act(() => void result.current.stepForward())
    act(() => void result.current.stepForward())
    expect([result.current.position, result.current.isLast]).toEqual([2, true])
    act(() => {
      moved = result.current.stepForward()
    })
    expect([moved, result.current.position]).toEqual([false, 2])
  })

  it('jumps to an exercise picked from the queue', () => {
    const { result } = loaded()
    act(() => result.current.goTo(2))
    expect(result.current.current?.exerciseId).toBe('plank')
  })

  it('passes over equipment skips in either direction, including at the end', () => {
    const rows = template.map((row, i) => ({ ...row, equipmentSkipped: i === 2 }))
    const { result } = renderHook(() => useExerciseQueue(rows))
    act(() => result.current.load([1, 2, 3], 0))
    act(() => void result.current.stepForward())
    expect(result.current.position).toBe(2)
    act(() => void result.current.stepBack())
    expect(result.current.position).toBe(0)
    act(() => result.current.load([1, 3, 2], 1))
    expect(result.current.isLast).toBe(true)
    expect(result.current.stepForward()).toBe(false)
  })

  it('reorders what is next and leaves the current exercise where it is', () => {
    const { result } = loaded()
    let moved = false
    act(() => {
      moved = result.current.reorder(2, 1)
    })
    expect(moved).toBe(true)
    expect(result.current.order).toEqual([1, 3, 2])

    act(() => {
      moved = result.current.reorder(0, 2)
    })
    expect(moved).toBe(false)
    expect(result.current.order).toEqual([1, 3, 2])
  })
})

describe('useExerciseQueue when the exercises changed', () => {
  // 3 is the cooldown, in hand
  const replaced = (next: number[], position = 2, reopened: number[] = []) => {
    const { result } = renderHook(() => useExerciseQueue(template))
    act(() => result.current.load([1, 2, 3], position))
    act(() => result.current.replace(next, reopened, false))
    return result.current.order[result.current.position]
  }

  it('goes to one that joined before the cooldown in hand (regression)', () => {
    expect(replaced([1, 2, 4, 3])).toBe(4)
  })

  it('goes back to a finished one that got another set (regression)', () => {
    expect(replaced([1, 2, 3], 2, [1])).toBe(1)
    // One still to come is reached anyway
    expect(replaced([1, 2, 3], 0, [2])).toBe(1)
  })

  it('leaves the lift the athlete is on, and Next leads back before the end (regression)', () => {
    const { result } = renderHook(() => useExerciseQueue(template))
    const inHand = () => result.current.order[result.current.position]
    act(() => result.current.load([1, 2, 3], 1))
    act(() => result.current.replace([1, 2, 3], [1], true))
    expect(inHand()).toBe(2)
    act(() => void result.current.stepForward())
    expect([inHand(), result.current.isLast]).toEqual([3, false])
    act(() => void result.current.stepForward())
    expect(inHand()).toBe(1)
    // Been there: the last one is the last one again
    act(() => result.current.goTo(2))
    expect(result.current.isLast).toBe(true)
  })

  it.each([false, true])(
    'goes to the first new one when the last exercise is taken out, training: %s (regression)',
    (stays) => {
      const after = (next: number[], reopened: number[] = []) => {
        const { result } = renderHook(() => useExerciseQueue(template))
        act(() => result.current.load([1, 2, 3], 2))
        act(() => result.current.replace(next, reopened, stays))
        return result.current.order[result.current.position]
      }
      expect(after([1, 2, 4, 5])).toBe(4)
      expect(after([1, 2], [1])).toBe(1)
      expect(after([1, 2])).toBe(2)
    }
  )

  // The lift at `position` is taken out, and 3 is skipped for its equipment
  it.each([
    ['one that joined after it', [1, 2, 3], 1, [1, 3, 4], [], 4],
    ['one that has open sets again', [1, 2, 3], 1, [1, 3], [1], 1],
    ['the last one the athlete can do', [1, 3, 2], 2, [1, 3], [], 1],
    ['a skipped one when that is all there is', [2, 3], 0, [3], [], 3],
  ])(
    'passes a skipped exercise by, for %s (regression)',
    (_, was, position, next, reopened, to) => {
      const landings = [true, false].map((stays) => {
        const { result } = renderHook(() => useExerciseQueue(template))
        act(() => result.current.load(was, position))
        act(() => result.current.replace(next, reopened, stays, [3]))
        return result.current.order[result.current.position]
      })
      expect(landings).toEqual([to, to])
    }
  )

  it('stays with the lift in hand for one that joins later, or a new order', () => {
    expect(replaced([1, 2, 4, 3], 1)).toBe(2)
    expect(replaced([3, 1, 2])).toBe(3)
  })
})

describe('useExerciseQueue with an order saved elsewhere', () => {
  function loaded(order: number[] = [1, 2, 3], position = 0) {
    const hook = renderHook(() => useExerciseQueue(template))
    act(() => hook.result.current.load(order, position))
    return hook
  }

  it('takes the new order and keeps the lift in hand', () => {
    const { result } = loaded([1, 2, 3], 1)
    expect(result.current.current?.exerciseId).toBe('romanian_deadlift')
    let changed = false
    act(() => {
      changed = result.current.adopt([2, 3, 1])
    })
    expect(changed).toBe(true)
    expect(result.current.order).toEqual([2, 3, 1])
    expect(result.current.current?.exerciseId).toBe('romanian_deadlift')
    expect(result.current.position).toBe(0)
    // Nothing of the athlete's here to save
    expect(result.current.unsavedOrder).toBeNull()
  })

  it('reports no change for the order it already shows', () => {
    const { result } = loaded([1, 2, 3])
    let changed = true
    act(() => {
      changed = result.current.adopt([1, 2, 3])
    })
    expect(changed).toBe(false)
  })

  it("keeps the athlete's reorder until a save acknowledges it, then takes new orders again", () => {
    const { result } = loaded([1, 2, 3])
    act(() => void result.current.reorder(2, 1))
    expect(result.current.unsavedOrder).toEqual([1, 3, 2])

    // The server still has the old order (the save hasn't landed): not taken
    let changed = true
    act(() => {
      changed = result.current.adopt([1, 2, 3])
    })
    expect(changed).toBe(false)
    expect(result.current.order).toEqual([1, 3, 2])

    // A save of an older order doesn't clear a newer reorder
    act(() => result.current.acknowledge([1, 2, 3]))
    expect(result.current.unsavedOrder).toEqual([1, 3, 2])

    act(() => result.current.acknowledge([1, 3, 2]))
    expect(result.current.unsavedOrder).toBeNull()
    act(() => {
      changed = result.current.adopt([3, 2, 1])
    })
    expect(changed).toBe(true)
    expect(result.current.order).toEqual([3, 2, 1])
    expect(result.current.current?.exerciseId).toBe('goblet_squat')
  })
})

describe('useSetLog', () => {
  function setup(overrides: { order?: number[]; ended?: boolean } = {}) {
    const save = jest.fn().mockResolvedValue(undefined)
    const endedRef = { current: overrides.ended ?? false }
    const over = { current: false }
    const start = startExecution(template, [], undefined)
    const hook = renderHook(
      ({ ready }: { ready: boolean }) =>
        useSetLog({
          setRoom: null,
          templateExercises: template,
          order: overrides.order ?? start.order,
          ready,
          endedRef,
          isOver: () => over.current,
          save,
        }),
      { initialProps: { ready: false } }
    )
    act(() => hook.result.current.load(start.completions, start.warmup))
    hook.rerender({ ready: true })
    return { ...hook, save, endedRef, over }
  }

  it('logs a set against its slot and completes the exercise on its last set', () => {
    const { result } = setup()
    act(() => result.current.logSet(0, 0, { completed: true, skipped: false, repsCompleted: 10 }))
    expect(result.current.completions[0].sets[0].repsCompleted).toBe(10)
    expect(result.current.completions[0].completed).toBe(false)
    act(() => result.current.logSet(0, 1, { completed: true, skipped: false, repsCompleted: 10 }))
    expect(result.current.completions[0].completed).toBe(true)
  })

  it('keeps a surviving extra in its original slot after leaving the lift and reloading', () => {
    const { result } = setup()
    const logged = { completed: true, skipped: false, repsCompleted: 10 }
    const clear = { completed: false, skipped: false }
    const start = startExecution(template, [], undefined)
    start.completions[0] = {
      ...start.completions[0],
      completed: true,
      sets: [logged, logged, logged, logged],
    }
    act(() => result.current.load(start.completions, start.warmup))
    act(() => result.current.logSet(0, 2, clear))
    act(() => result.current.dropExtras(1))
    const payload = result.current.currentPayload()
    expect(result.current.completions[0].sets).toHaveLength(3)
    expect(payload[1].sets).toEqual([logged, logged, clear, logged])
    const resume = startExecution(template, payload, undefined)
    act(() => result.current.load(resume.completions, resume.warmup))
    expect(result.current.completions[0].sets).toHaveLength(3)
    const edit = { ...logged, repsCompleted: 15 }
    act(() => result.current.logSet(0, 2, edit))
    expect(result.current.currentPayload()[1].sets).toEqual([logged, logged, clear, edit])
  })

  it('does not recycle a cleared extra slot when the same set is logged again', () => {
    const { result } = setup()
    const logged = { completed: true, skipped: false, repsCompleted: 10 }
    const clear = { completed: false, skipped: false }
    const start = startExecution(template, [], undefined)
    start.completions[0] = {
      ...start.completions[0],
      completed: true,
      sets: [logged, logged, logged],
    }
    act(() => result.current.load(start.completions, start.warmup))
    act(() => result.current.logSet(0, 2, clear))
    expect(result.current.currentPayload()[1].sets).toEqual([logged, logged, clear])
    act(() => result.current.logSet(0, 2, logged))
    expect(result.current.currentPayload()[1].sets).toEqual([logged, logged, clear, logged])
    start.completions[0].sets = [logged, logged]
    act(() => result.current.load(start.completions, start.warmup, [3]))
    act(() => result.current.addSet(0, logged))
    expect(result.current.currentPayload()[1].sets).toEqual([logged, logged, clear, logged])
  })

  it('saves two seconds after the last change, warm-up included, in template order', async () => {
    const { result, save } = setup({ order: [3, 1, 2] })
    act(() => result.current.logSet(2, 0, { completed: true, skipped: false }))
    act(() => jest.advanceTimersByTime(AUTOSAVE_DELAY_MS - 1))
    expect(save).not.toHaveBeenCalled()
    await act(async () => {
      jest.advanceTimersByTime(1)
    })
    const saved = save.mock.calls.at(-1)?.[0]
    expect(saved.exerciseOrder).toEqual([3, 1, 2])
    expect(saved.exercises.map((e: ExerciseCompletion) => e.exerciseId)).toEqual([
      'cat_cow',
      'goblet_squat',
      'romanian_deadlift',
      'plank',
    ])
    expect(saved.exercises[3].sets[0].completed).toBe(true)
  })

  it('arms the save again after a cancelled one, with the sets it was waiting on', async () => {
    const { result, save } = setup()
    save.mockClear()
    act(() => result.current.logSet(0, 0, { completed: true, skipped: false }))
    // A pause cancels the waiting save, then fails
    act(() => result.current.cancelPendingSave())
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DELAY_MS * 2)
    })
    expect(save).not.toHaveBeenCalled()
    act(() => result.current.scheduleSave())
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    })
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0].exercises[1].sets[0].completed).toBe(true)
  })

  it('waits for the changes to stop before it saves', async () => {
    const { result, save } = setup()
    save.mockClear()
    act(() => result.current.logSet(0, 0, { completed: true, skipped: false }))
    act(() => jest.advanceTimersByTime(1500))
    act(() => result.current.logSet(0, 1, { completed: true, skipped: false }))
    act(() => jest.advanceTimersByTime(1500))
    expect(save).not.toHaveBeenCalled()
    await act(async () => {
      jest.advanceTimersByTime(500)
    })
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('saves nothing once the session has ended', async () => {
    const { result, save, endedRef } = setup()
    act(() => result.current.logSet(0, 0, { completed: true, skipped: false }))
    endedRef.current = true
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DELAY_MS * 2)
    })
    expect(save).not.toHaveBeenCalled()
  })

  it('drops a waiting save when it is cancelled', async () => {
    const { result, save } = setup()
    act(() => result.current.logSet(0, 0, { completed: true, skipped: false }))
    act(() => result.current.cancelPendingSave())
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DELAY_MS * 2)
    })
    expect(save).not.toHaveBeenCalled()
  })

  it('tries a failed save again by itself, and tells the athlete only when it keeps failing', async () => {
    const { result, save } = setup()
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    const pass = (ms: number) =>
      act(async () => {
        jest.advanceTimersByTime(ms)
      })
    try {
      save.mockRejectedValueOnce(new Error('server'))
      act(() => result.current.logSet(0, 0, { completed: true, skipped: false }))
      await pass(AUTOSAVE_DELAY_MS)
      expect(result.current.saveFailing).toBe(false)
      await pass(AUTOSAVE_DELAY_MS * 2)
      expect(save).toHaveBeenCalledTimes(2)
      expect(result.current.saveFailing).toBe(false)

      save.mockRejectedValueOnce(new Error('server')).mockRejectedValueOnce(new Error('server'))
      act(() => result.current.logSet(0, 1, { completed: true, skipped: false }))
      await pass(AUTOSAVE_DELAY_MS)
      expect(result.current.saveFailing).toBe(false)
      await pass(AUTOSAVE_DELAY_MS * 2)
      expect(result.current.saveFailing).toBe(true)
      expect(result.current.completions[0].sets.every((set) => set.completed)).toBe(true)

      // The next try carries every set, and clears the line
      await pass(AUTOSAVE_DELAY_MS * 4)
      expect(save).toHaveBeenCalledTimes(5)
      expect(save.mock.calls[4][0].exercises[1].sets.every((s: any) => s.completed)).toBe(true)
      expect(result.current.saveFailing).toBe(false)
      await pass(120_000)
      expect(save).toHaveBeenCalledTimes(5)
    } finally {
      error.mockRestore()
    }
  })

  it('sends a waiting save at once when the app is put away, and only then', async () => {
    // jest-expo mocks AppState; its handlers are only recorded
    const listen = jest.mocked(AppState.addEventListener).mockClear()
    const { result, save } = setup()
    const put = async (state: 'inactive' | 'background') =>
      act(async () => listen.mock.calls.forEach(([, handler]) => handler(state)))
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    })
    save.mockClear()
    await put('background')
    expect(save).not.toHaveBeenCalled()
    act(() => result.current.logSet(0, 0, { completed: true, skipped: false }))
    await put('inactive')
    expect(save).not.toHaveBeenCalled()
    await put('background')
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0].exercises[1].sets[0].completed).toBe(true)
  })

  it('stops trying once the workout has ended, and after one last try once the screen is gone', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      for (const leave of ['end', 'unmount']) {
        const { result, save, endedRef, unmount } = setup()
        save.mockRejectedValue(new Error('server'))
        act(() => result.current.logSet(0, 0, { completed: true, skipped: false }))
        await act(async () => {
          jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
        })
        if (leave === 'end') endedRef.current = true
        else unmount()
        await act(async () => {
          jest.advanceTimersByTime(120_000)
        })
        expect([leave, save.mock.calls.length]).toEqual([leave, leave === 'end' ? 1 : 2])
      }
    } finally {
      error.mockRestore()
    }
  })

  it('stays quiet, and stops, when a save fails because the session is over', async () => {
    const { result, save, over } = setup()
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      // Production hides why: only the session's own status says it
      save.mockImplementation(async () => {
        over.current = true
        throw new Error('[Request ID: 0a1b2c3d4e5f6071] Server Error')
      })
      act(() => result.current.logSet(0, 0, { completed: true, skipped: false }))
      await act(async () => {
        jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
      })
      expect(save).toHaveBeenCalledTimes(1)
      expect(error).not.toHaveBeenCalled()
      await act(async () => {
        jest.advanceTimersByTime(120_000)
      })
      expect(save).toHaveBeenCalledTimes(1)
      expect(result.current.saveFailing).toBe(false)
    } finally {
      error.mockRestore()
    }
  })
})

describe('useSetLog and the order', () => {
  function setup(order: number[] | null) {
    const save = jest.fn().mockResolvedValue(undefined)
    const onOrderSaved = jest.fn()
    const endedRef = { current: false }
    const start = startExecution(template, [], undefined)
    const hook = renderHook(
      ({ ready, pending }: { ready: boolean; pending: number[] | null }) =>
        useSetLog({
          setRoom: null,
          templateExercises: template,
          order: pending,
          ready,
          endedRef,
          isOver: () => false,
          save,
          onOrderSaved,
        }),
      { initialProps: { ready: false, pending: order } }
    )
    act(() => hook.result.current.load(start.completions, start.warmup))
    hook.rerender({ ready: true, pending: order })
    return { ...hook, save, onOrderSaved }
  }

  it("leaves the server's order alone when the athlete hasn't reordered here", async () => {
    const { result, save, onOrderSaved } = setup(null)
    act(() => result.current.logSet(0, 0, { completed: true, skipped: false }))
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    })
    const saved = save.mock.calls.at(-1)?.[0]
    expect(saved.exerciseOrder).toBeUndefined()
    expect(onOrderSaved).not.toHaveBeenCalled()
  })

  it('saves a reorder made here and reports it saved', async () => {
    const { save, onOrderSaved, rerender } = setup(null)
    save.mockClear()
    rerender({ ready: true, pending: [3, 1, 2] })
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    })
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0].exerciseOrder).toEqual([3, 1, 2])
    expect(onOrderSaved).toHaveBeenCalledWith([3, 1, 2])

    // The acknowledged order going back to null is not a change to save
    rerender({ ready: true, pending: null })
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DELAY_MS * 2)
    })
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('omits an order acknowledged while the next set waits to autosave', async () => {
    const { save, result, rerender } = setup([3, 1, 2])
    act(() => result.current.logSet(0, 0, { completed: true, skipped: false }))
    rerender({ ready: true, pending: null })
    await act(async () => {
      jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    })
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0].exerciseOrder).toBeUndefined()
  })

  it('keeps a reorder unacknowledged when its save fails', async () => {
    const { save, onOrderSaved, rerender } = setup(null)
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      save.mockRejectedValueOnce(new Error('offline'))
      rerender({ ready: true, pending: [3, 1, 2] })
      await act(async () => {
        jest.advanceTimersByTime(AUTOSAVE_DELAY_MS)
      })
      expect(onOrderSaved).not.toHaveBeenCalled()
    } finally {
      error.mockRestore()
    }
  })
})

describe('useWarmupSequence', () => {
  it('holds the athlete in the warm-up until it is finished', () => {
    const { result } = renderHook(() => useWarmupSequence(template))
    expect(result.current.steps.map((s) => s.name)).toEqual(['cat_cow'])
    expect(result.current.minutes).toBeGreaterThan(0)
    act(() => result.current.load(false))
    expect(result.current.active).toBe(true)
    act(() => result.current.finish())
    expect(result.current.active).toBe(false)
  })

  it('opens past the warm-up when the session already has progress', () => {
    const { result } = renderHook(() => useWarmupSequence(template))
    act(() => result.current.load(true))
    expect(result.current.active).toBe(false)
  })

  it('counts only the first load, so a later save cannot bring the warm-up back or skip it', () => {
    const { result } = renderHook(() => useWarmupSequence(template))
    act(() => result.current.load(false))
    act(() => result.current.load(true))
    expect(result.current.active).toBe(true)
  })

  it('has no warm-up to show for a template without one', () => {
    const { result } = renderHook(() => useWarmupSequence([lift('goblet_squat', 2)]))
    expect([result.current.active, result.current.steps, result.current.minutes]).toEqual([
      false,
      [],
      0,
    ])
  })
})

describe('usePauseResume', () => {
  type TestSession =
    | { _id: string; pausedAt?: number; pauseReason?: 'exit' | 'left_open' }
    | undefined
  const leftOpen = (pausedAt: number) =>
    ({ _id: 'session_1', pausedAt, pauseReason: 'left_open' }) as const
  const exited = (pausedAt: number) =>
    ({ _id: 'session_1', pausedAt, pauseReason: 'exit' }) as const

  function setup(
    session: TestSession,
    { live = { current: true } }: { live?: { current: boolean } } = {}
  ) {
    const pauseSession = jest.fn().mockResolvedValue({ success: true })
    const resumeSession = jest.fn().mockResolvedValue({ success: true })
    const cancelPendingSave = jest.fn()
    const scheduleSave = jest.fn()
    const endedRef = { current: false }
    const hook = renderHook(
      (props: { session: TestSession }) =>
        usePauseResume({
          session: props.session,
          endedRef,
          cancelPendingSave,
          scheduleSave,
          pauseSession,
          resumeSession,
          canResume: () => live.current,
        }),
      { initialProps: { session } }
    )
    return { ...hook, pauseSession, resumeSession, cancelPendingSave, scheduleSave, endedRef, live }
  }

  it('ends the pause when a paused session opens', () => {
    const { resumeSession } = setup({ _id: 'session_1', pausedAt: NOW - 60_000 })
    expect(resumeSession).toHaveBeenCalledWith({ sessionId: 'session_1' })
  })

  it('resumes a pause once, however often the session reloads', () => {
    const { result, resumeSession, rerender } = setup({ _id: 'session_1', pausedAt: NOW - 60_000 })
    rerender({ session: { _id: 'session_1', pausedAt: NOW - 60_000 } })
    rerender({ session: { _id: 'session_1', pausedAt: NOW - 60_000 } })
    // A heartbeat asking again doesn't resend it either
    act(() => result.current.resumeIfPaused())
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it('resumes a second pause that arrives without the running state between (phone locked across both)', () => {
    // Locked mid-rest: the laptop's Today pauses at A; the phone unlocks and resumes
    const { resumeSession, rerender } = setup({ _id: 'session_1' })
    rerender({ session: leftOpen(NOW - 600_000) })
    expect(resumeSession).toHaveBeenCalledTimes(1)
    // Locked again before the running state arrived; the laptop pauses again
    // at R, and on unlock the phone gets R straight away
    rerender({ session: leftOpen(NOW - 60_000) })
    expect(resumeSession).toHaveBeenCalledTimes(2)
    expect(resumeSession).toHaveBeenLastCalledWith({ sessionId: 'session_1' })
  })

  it('a resume that fails is sent again on the next beat', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const pauseSession = jest.fn()
      const resumeSession = jest
        .fn()
        .mockRejectedValueOnce(new Error('token refresh after unlock'))
        .mockResolvedValue({ success: true })
      const { result } = renderHook(() =>
        usePauseResume({
          session: { _id: 'session_1', pausedAt: NOW - 60_000 },
          endedRef: { current: false },
          cancelPendingSave: jest.fn(),
          scheduleSave: jest.fn(),
          pauseSession,
          resumeSession,
        })
      )
      await act(async () => {})
      expect(resumeSession).toHaveBeenCalledTimes(1)
      expect(error).toHaveBeenCalledWith('Failed to resume workout:', expect.any(Error))
      await act(async () => {
        result.current.resumeIfPaused()
      })
      expect(resumeSession).toHaveBeenCalledTimes(2)
      // Done now: no third
      await act(async () => {
        result.current.resumeIfPaused()
      })
      expect(resumeSession).toHaveBeenCalledTimes(2)
    } finally {
      error.mockRestore()
    }
  })

  it("doesn't resume a left-open pause while the athlete isn't on the screen (hidden tab, blurred), and does on return", () => {
    const live = { current: false }
    const { result, resumeSession, rerender } = setup({ _id: 'session_1' }, { live })
    rerender({ session: leftOpen(NOW - 30_000) })
    act(() => result.current.resumeIfPaused())
    expect(resumeSession).not.toHaveBeenCalled()
    // The athlete comes back to this tab: its focus/foreground beat resumes it
    live.current = true
    act(() => result.current.resumeIfPaused())
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  describe('an Exit on another device, while this screen is open', () => {
    it('stands on a focused, visible screen: no resume, and beats leave it', () => {
      const { result, resumeSession, rerender } = setup({ _id: 'session_1' })
      rerender({ session: exited(NOW - 5_000) })
      act(() => result.current.resumeIfPaused())
      act(() => result.current.resumeIfPaused())
      expect(resumeSession).not.toHaveBeenCalled()
    })

    it('a pause with no reason (from before the field) counts as an Exit', () => {
      const { resumeSession, rerender } = setup({ _id: 'session_1' })
      rerender({ session: { _id: 'session_1', pausedAt: NOW - 5_000 } })
      expect(resumeSession).not.toHaveBeenCalled()
    })

    it('ends when the athlete acts here (claim), before the save', () => {
      const { result, resumeSession, rerender } = setup({ _id: 'session_1' })
      rerender({ session: exited(NOW - 5_000) })
      act(() => result.current.claim())
      expect(resumeSession).toHaveBeenCalledTimes(1)
      expect(resumeSession).toHaveBeenCalledWith({ sessionId: 'session_1' })
      // Acting again on the same pause sends nothing more
      act(() => result.current.claim())
      expect(resumeSession).toHaveBeenCalledTimes(1)
    })

    it('a claim on a hidden screen waits until the athlete is on it', () => {
      const live = { current: false }
      const { result, resumeSession, rerender } = setup({ _id: 'session_1' }, { live })
      rerender({ session: exited(NOW - 5_000) })
      act(() => result.current.claim())
      expect(resumeSession).not.toHaveBeenCalled()
      live.current = true
      act(() => result.current.resumeIfPaused())
      expect(resumeSession).toHaveBeenCalledTimes(1)
    })

    it('a later Exit there stands again after the athlete claimed the earlier one', () => {
      const { result, resumeSession, rerender } = setup({ _id: 'session_1' })
      rerender({ session: exited(NOW - 50_000) })
      act(() => result.current.claim())
      rerender({ session: { _id: 'session_1' } })
      rerender({ session: exited(NOW - 5_000) })
      act(() => result.current.resumeIfPaused())
      expect(resumeSession).toHaveBeenCalledTimes(1)
    })
  })

  it('opening an Exit pause resumes it: opening is the athlete coming back', () => {
    const { resumeSession } = setup(exited(NOW - 60_000))
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it('opening a pause with no reason (from before the field) resumes it', () => {
    const { resumeSession } = setup({ _id: 'session_1', pausedAt: NOW - 60_000 })
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it('waits for the session to load before it counts as opened', () => {
    const { resumeSession, rerender } = setup(undefined)
    rerender({ session: exited(NOW - 60_000) })
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it("never claims the athlete's own Exit on this screen", async () => {
    const { result, resumeSession, rerender } = setup({ _id: 'session_1' })
    await act(async () => {
      await result.current.pause({ sessionId: 'session_1', exercises: [] })
    })
    rerender({ session: exited(NOW) })
    act(() => result.current.claim())
    act(() => result.current.resumeIfPaused())
    expect(resumeSession).not.toHaveBeenCalled()
  })

  it('leaves a running session alone', () => {
    const { resumeSession } = setup({ _id: 'session_1' })
    expect(resumeSession).not.toHaveBeenCalled()
  })

  it('pauses on exit: stops saves, drops the waiting one, and sends the progress', async () => {
    const { result, pauseSession, cancelPendingSave, endedRef } = setup({ _id: 'session_1' })
    let paused = false
    await act(async () => {
      paused = await result.current.pause({ sessionId: 'session_1', exercises: [] })
    })
    expect(paused).toBe(true)
    expect(endedRef.current).toBe(true)
    expect(cancelPendingSave).toHaveBeenCalledTimes(1)
    expect(pauseSession).toHaveBeenCalledWith({ sessionId: 'session_1', exercises: [] })
  })

  it('does not undo its own pause when the paused session comes back', async () => {
    const { result, resumeSession, rerender } = setup({ _id: 'session_1' })
    await act(async () => {
      await result.current.pause({ sessionId: 'session_1', exercises: [] })
    })
    rerender({ session: { _id: 'session_1', pausedAt: NOW } })
    expect(resumeSession).not.toHaveBeenCalled()
  })

  it('resumes every pause from outside while the athlete stays on the workout', () => {
    // Today on another device took the open workout for one left open, twice
    const { resumeSession, rerender } = setup({ _id: 'session_1' })
    rerender({ session: leftOpen(NOW - 50_000) })
    expect(resumeSession).toHaveBeenCalledTimes(1)
    rerender({ session: { _id: 'session_1' } })
    rerender({ session: leftOpen(NOW - 10_000) })
    expect(resumeSession).toHaveBeenCalledTimes(2)
    // The same pause read again isn't resumed twice
    rerender({ session: leftOpen(NOW - 10_000) })
    expect(resumeSession).toHaveBeenCalledTimes(2)
  })

  it("still keeps the athlete's own Exit after an outside pause was resumed", async () => {
    const { result, resumeSession, rerender } = setup({ _id: 'session_1' })
    rerender({ session: leftOpen(NOW - 50_000) })
    rerender({ session: { _id: 'session_1' } })
    expect(resumeSession).toHaveBeenCalledTimes(1)
    await act(async () => {
      await result.current.pause({ sessionId: 'session_1', exercises: [] })
    })
    rerender({ session: { _id: 'session_1', pausedAt: NOW } })
    expect(resumeSession).toHaveBeenCalledTimes(1)
  })

  it('reports a failed pause instead of throwing, and lets saving start again', async () => {
    const { result, pauseSession, endedRef } = setup({ _id: 'session_1' })
    const error = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      pauseSession.mockRejectedValueOnce(new Error('offline'))
      let paused = true
      await act(async () => {
        paused = await result.current.pause({ sessionId: 'session_1', exercises: [] })
      })
      expect(paused).toBe(false)
      expect(endedRef.current).toBe(false)
    } finally {
      error.mockRestore()
    }
  })

  it('arms the autosave again after a failed pause, and not after a saved one', async () => {
    const { result, pauseSession, scheduleSave } = setup({ _id: 'session_1' })
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await act(async () => {
        await result.current.pause({ sessionId: 'session_1', exercises: [] })
      })
      expect(scheduleSave).not.toHaveBeenCalled()
      pauseSession.mockRejectedValueOnce(new Error('offline'))
      await act(async () => {
        await result.current.pause({ sessionId: 'session_1', exercises: [] })
      })
      expect(scheduleSave).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })

  /** A pause the server answers only when `settle` is called. */
  function hangingPause(pauseSession: jest.Mock) {
    let settle: (ok: boolean) => void = () => {}
    pauseSession.mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          settle = (ok) => (ok ? resolve({ success: true }) : reject(new Error('offline')))
        })
    )
    return (ok: boolean) => settle(ok)
  }

  it("counts a pause that hasn't settled in time as failed: stays, and saving starts again", async () => {
    const { result, pauseSession, resumeSession, scheduleSave, endedRef } = setup({
      _id: 'session_1',
    })
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      hangingPause(pauseSession)
      let paused: boolean | undefined
      act(() => {
        void result.current.pause({ sessionId: 'session_1', exercises: [] }).then((ok) => {
          paused = ok
        })
      })
      await act(async () => {
        jest.advanceTimersByTime(PAUSE_TIMEOUT_MS - 1)
      })
      expect(paused).toBeUndefined()
      expect(endedRef.current).toBe(true)
      await act(async () => {
        jest.advanceTimersByTime(1)
      })
      expect(paused).toBe(false)
      expect(endedRef.current).toBe(false)
      expect(scheduleSave).toHaveBeenCalledTimes(1)
      expect(resumeSession).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('resumes a pause that lands after it timed out, while the athlete is still on the workout', async () => {
    const { result, pauseSession, resumeSession, scheduleSave } = setup({ _id: 'session_1' })
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const settle = hangingPause(pauseSession)
      act(() => {
        void result.current.pause({ sessionId: 'session_1', exercises: [] })
      })
      await act(async () => {
        jest.advanceTimersByTime(PAUSE_TIMEOUT_MS)
      })
      await act(async () => settle(true))
      expect(resumeSession).toHaveBeenCalledWith({ sessionId: 'session_1' })
      // Once for the timeout, once more so the late pause's older sets don't stand
      expect(scheduleSave).toHaveBeenCalledTimes(2)
    } finally {
      warn.mockRestore()
    }
  })

  it('a late pause whose resume fails is resumed by the next beat', async () => {
    const { result, pauseSession, resumeSession, rerender } = setup({ _id: 'session_1' })
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      let land: () => void = () => {}
      pauseSession.mockImplementationOnce(
        () => new Promise((resolve) => (land = () => resolve({ success: true, pausedAt: NOW })))
      )
      resumeSession.mockRejectedValueOnce(new Error('offline'))
      act(() => {
        void result.current.pause({ sessionId: 'session_1', exercises: [] })
      })
      await act(async () => {
        jest.advanceTimersByTime(PAUSE_TIMEOUT_MS)
      })
      // The pause lands late; this screen still reads the session running
      await act(async () => land())
      expect(resumeSession).toHaveBeenCalledTimes(1)
      expect(error).toHaveBeenCalledWith('Failed to resume after a late pause:', expect.any(Error))
      // The pause the server wrote reaches the screen: the Exit it came from
      // timed out, so it is the athlete's to end, and the failed resume is
      // sent again (on arrival, and by any beat after)
      rerender({ session: exited(NOW) })
      await act(async () => {})
      expect(resumeSession).toHaveBeenCalledTimes(2)
      await act(async () => {
        result.current.resumeIfPaused()
      })
      expect(resumeSession).toHaveBeenCalledTimes(2)
    } finally {
      warn.mockRestore()
      error.mockRestore()
    }
  })

  it('a late pause whose resume fails, read only after: a beat resumes it', async () => {
    const { result, pauseSession, resumeSession, rerender } = setup({ _id: 'session_1' })
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      let land: () => void = () => {}
      pauseSession.mockImplementationOnce(
        () => new Promise((resolve) => (land = () => resolve({ success: true, pausedAt: NOW })))
      )
      // Both the late-pause resume and the one on arrival fail; the beat after works
      resumeSession
        .mockRejectedValueOnce(new Error('offline'))
        .mockRejectedValueOnce(new Error('offline'))
      act(() => {
        void result.current.pause({ sessionId: 'session_1', exercises: [] })
      })
      await act(async () => {
        jest.advanceTimersByTime(PAUSE_TIMEOUT_MS)
      })
      await act(async () => land())
      rerender({ session: exited(NOW) })
      await act(async () => {})
      expect(resumeSession).toHaveBeenCalledTimes(2)
      await act(async () => {
        result.current.resumeIfPaused()
      })
      expect(resumeSession).toHaveBeenCalledTimes(3)
    } finally {
      warn.mockRestore()
      error.mockRestore()
    }
  })

  it('leaves a late pause alone once a later Exit has paused the session', async () => {
    const { result, pauseSession, resumeSession, endedRef } = setup({ _id: 'session_1' })
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const settle = hangingPause(pauseSession)
      act(() => {
        void result.current.pause({ sessionId: 'session_1', exercises: [] })
      })
      await act(async () => {
        jest.advanceTimersByTime(PAUSE_TIMEOUT_MS)
      })
      let paused = false
      await act(async () => {
        paused = await result.current.pause({ sessionId: 'session_1', exercises: [] })
      })
      expect(paused).toBe(true)
      await act(async () => settle(true))
      expect(endedRef.current).toBe(true)
      expect(resumeSession).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('does nothing more when a timed-out pause fails after all', async () => {
    const { result, pauseSession, resumeSession, scheduleSave } = setup({ _id: 'session_1' })
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const settle = hangingPause(pauseSession)
      act(() => {
        void result.current.pause({ sessionId: 'session_1', exercises: [] })
      })
      await act(async () => {
        jest.advanceTimersByTime(PAUSE_TIMEOUT_MS)
      })
      await act(async () => settle(false))
      expect(resumeSession).not.toHaveBeenCalled()
      expect(scheduleSave).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })
})

describe('useRestTimer', () => {
  it('is not resting until a rest starts', () => {
    const { result } = renderHook(() => useRestTimer())
    expect(result.current.reading).toBeNull()
  })

  it('counts up to the prescribed rest and stays there', () => {
    const { result } = renderHook(() => useRestTimer())
    act(() => result.current.start(120))
    expect(result.current.reading).toMatchObject({
      elapsedSeconds: 0,
      totalSeconds: 120,
      done: false,
    })
    act(() => jest.advanceTimersByTime(74_000))
    expect(result.current.reading).toMatchObject({ elapsedSeconds: 74, done: false })
    act(() => jest.advanceTimersByTime(60_000))
    expect(result.current.reading).toMatchObject({ elapsedSeconds: 120, fraction: 1, done: true })
  })

  it('starts over when the next set is logged', () => {
    const { result } = renderHook(() => useRestTimer())
    act(() => result.current.start(120))
    act(() => jest.advanceTimersByTime(30_000))
    act(() => result.current.start(90))
    expect(result.current.reading).toMatchObject({ elapsedSeconds: 0, totalSeconds: 90 })
  })

  it('ends when it is skipped', () => {
    const { result } = renderHook(() => useRestTimer())
    act(() => result.current.start(120))
    act(() => result.current.skip())
    expect(result.current.reading).toBeNull()
  })
})
