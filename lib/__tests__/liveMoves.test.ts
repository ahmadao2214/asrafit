/** The General Fitness moves: the jar that ends a workout and the sofa that is the streak. */
import { PONYTAIL_POINTS } from '../exerciseFigure/chalk/ponytail'
import { BONE_FLOATS } from '../exerciseFigure/chalk/pose'
import { BLOCK_FLOATS, SCENE_TAIL } from '../exerciseFigure/chalk/renderer'
import { TAIL_BONE } from '../exerciseFigure/chalk/tail'
import type { Act } from '../liveMoves/act'
import { JAR_BONES, Jar } from '../liveMoves/jar'
import { JarPlay } from '../liveMoves/jarPlay'
import { MOST_SEATS, SOFA_BONES, Sofa } from '../liveMoves/sofa'
import { SofaPlay, sceneBefore, sofaScene } from '../liveMoves/sofaPlay'
import { Stage } from '../liveMoves/stage'
import { letGoSpeed } from '../liveMoves/touch'
import type { Streak } from '../streak'
import type { Pen } from '../boardInk'
import { streakColors } from '../streakPicture'
import { boundsOf } from '../streakPicture/bounds'

const FRAME = 1 / 60
const BIG = { width: 390, height: 340, small: false }
const view = { ...BIG, room: { x: 0, y: 0, width: 390, height: 340 } }
const streak = (weeks: number, fire: Streak['fire'], trained = 0, toKeep = 2): Streak => ({
  weeks,
  fire,
  thisWeek: { trained, toKeep },
})
/** Seconds until it is still, or null when it never is. */
function rest(play: { still: boolean; advance(seconds: number): void }, seconds = 25) {
  for (let time = 0; time < seconds; time += FRAME) {
    if (play.still) return time
    play.advance(FRAME)
  }
  return null
}
/** How many seats the frame for the renderer has. */
const seatsIn = (play: SofaPlay) => {
  const props = play.figure.packed().subarray(2 * BLOCK_FLOATS)
  return Array.from({ length: MOST_SEATS }, (_, k) => props[k * 16 + 15]).filter(Boolean).length
}
/** How far the tip of her ponytail is behind the middle of her head, in metres. */
const tipBehindHead = (packed: Float32Array) => {
  const head = packed.subarray(TAIL_BONE * 16)
  const tip = packed.subarray(BONE_FLOATS + SCENE_TAIL + (PONYTAIL_POINTS - 1) * 4)
  const middle = [0, 1].map((r) => head[4 + r] * -0.012 + head[8 + r] * 0.735 + head[12 + r])
  const level = Math.hypot(head[4], head[5])
  return ((tip[0] - middle[0]) * head[4] + (tip[1] - middle[1]) * head[5]) / level
}
const touch = (play: SofaPlay | JarPlay, path: [number, number][], held = 1) => {
  play.down(1, ...path[0], 0)
  path.slice(1).forEach(([x, y], i) => {
    play.advance(FRAME)
    play.move(1, x, y, (i + 1) * 16)
  })
  for (let i = 0; i < held; i++) play.advance(FRAME)
  play.up(1)
}
const UP: [number, number][] = [0, 1, 2, 3, 4].map((i) => [195, 260 - 40 * i])
const DOWN: [number, number][] = [0, 1, 2, 3, 4].map((i) => [195, 100 + 40 * i])
const TOUCHES: [string, [number, number][], number][] = [
  ['tap', [[195, 200]], 4],
  ['long press', [[195, 200]], 200],
  ['flick up', UP, 1],
  ['flick down', DOWN, 1],
]

describe('what the sofa shows of a streak', () => {
  it.each([
    ['nothing trained yet: they sit', streak(0, 'unlit'), 0, { kind: 'none' }],
    ['a day toward the first week', streak(0, 'unlit', 1), 1, { kind: 'marks', marks: 1 }],
    ['the fire went out: they sit', streak(0, 'out'), 0, { kind: 'ash' }],
    ['a day toward a new first week', streak(0, 'out', 1), 1, { kind: 'marks', marks: 1 }],
    ['a seat a week', streak(4, 'burning'), 4, { kind: 'burning' }],
    ['about to go out', streak(6, 'low'), 6, { kind: 'low' }],
    ['ten seats at most', streak(30, 'burning'), MOST_SEATS, { kind: 'burning' }],
  ] as const)('%s', (_, of, seats, flame) => {
    expect(sofaScene(of)).toEqual({ seats, flame })
  })

  it.each([
    ['the first day gets them up', streak(0, 'unlit', 1), 0, { kind: 'none' }],
    ['the first day after a fire', streak(0, 'out', 1), 0, { kind: 'ash' }],
    ['a second day', streak(0, 'unlit', 2, 3), 1, { kind: 'marks', marks: 1 }],
    ['the first week kept', streak(1, 'burning', 2), 1, { kind: 'marks', marks: 1 }],
    ['the first week kept in one day', streak(1, 'burning', 1, 1), 0, { kind: 'none' }],
    ['another week kept', streak(5, 'burning', 2), 4, { kind: 'burning' }],
    ['a day before the week is kept', streak(5, 'burning', 1), 5, { kind: 'burning' }],
    ['a day after it was', streak(5, 'burning', 3), 5, { kind: 'burning' }],
    ['past ten', streak(12, 'burning', 2), MOST_SEATS, { kind: 'burning' }],
  ] as const)('starts from before the workout: %s', (_, of, seats, flame) => {
    expect(sceneBefore(of)).toEqual({ seats, flame })
  })
})

describe('the sofa on Today', () => {
  it('holds still, with every seat there, when no workout was finished', () => {
    const play = new SofaPlay(streak(4, 'burning', 2), 'standard', BIG, false)
    expect(play.still).toBe(true)
    expect(seatsIn(play)).toBe(4)
  })

  it.each([
    [streak(5, 'burning', 2), 4, 5],
    [streak(5, 'burning', 3), 5, 5],
    [streak(1, 'burning', 2), 1, 1],
    [streak(12, 'burning', 2), MOST_SEATS, MOST_SEATS],
  ])('makes its move once and comes to rest: %j', (of, before, after) => {
    const feel = jest.fn()
    const play = new SofaPlay(of, 'female', BIG, true, feel)
    expect(seatsIn(play)).toBe(before)
    expect(rest(play)).toBeLessThan(9)
    expect(seatsIn(play)).toBe(after)
    // Nobody touched it, so nothing is felt
    expect(feel).not.toHaveBeenCalled()
  })

  it.each([0, 4, 10])('has her ponytail behind her head at once, at %i weeks', (weeks) => {
    const play = new SofaPlay(streak(weeks, weeks ? 'burning' : 'out'), 'female', BIG, false)
    expect(tipBehindHead(play.figure.packed())).toBeGreaterThan(0.1)
  })

  it('has no other seat show through the one they get up with', () => {
    const play = new SofaPlay(streak(0, 'unlit', 1), 'standard', BIG, true)
    play.advance(FRAME)
    expect(seatsIn(play)).toBe(1)
  })

  it('gets through a first frame that took no time', () => {
    const play = new SofaPlay(streak(4, 'burning', 2), 'standard', BIG, true)
    play.advance(0)
    play.advance(FRAME)
    expect(play.figure.packed().every(Number.isFinite)).toBe(true)
  })

  it.each(TOUCHES)(
    'never changes the streak with a finger, and rests again: %s',
    (_, path, held) => {
      const feel = jest.fn()
      const play = new SofaPlay(streak(4, 'burning', 2), 'standard', BIG, false, feel)
      touch(play, path, held)
      expect(play.still).toBe(false)
      expect(rest(play)).not.toBeNull()
      expect(feel).toHaveBeenCalled()
      expect(seatsIn(play)).toBe(4)
    }
  )

  it.each([0, 1, 6, 10])('has its fire trail as if it had stood there, at %i weeks', (weeks) => {
    const act = new Sofa(weeks)
    expect(new Stage(act, SOFA_BONES, 'standard', view)).toBeDefined()
    const trail = () => act.fires().map(({ path }) => path)
    const first = trail()
    for (let i = 0; i < 120; i++) act.step(1 / 120)
    expect(trail()).toEqual(first)
  })

  it('works their pose out once to stand still, not for every step', () => {
    const steps = jest.spyOn(Sofa.prototype, 'step')
    expect(new SofaPlay(streak(6, 'burning'), 'standard', BIG, false)).toBeDefined()
    expect(steps).toHaveBeenCalledTimes(1)
    steps.mockRestore()
  })

  it('leaves its own move alone when a finger comes down in it', () => {
    const feel = jest.fn()
    const play = new SofaPlay(streak(4, 'burning', 2), 'standard', BIG, true, feel)
    play.advance(FRAME)
    touch(play, UP)
    expect(rest(play)).not.toBeNull()
    expect(seatsIn(play)).toBe(4)
    expect(feel).not.toHaveBeenCalled()
  })

  it('keeps the sofa over their heads in the picture', () => {
    const play = new SofaPlay(streak(9, 'burning', 2), 'standard', BIG, true)
    const stage = (play as unknown as { stage: Stage }).stage
    let top = Infinity
    while (!play.still) {
      play.advance(FRAME)
      top = Math.min(top, stage.bounds().top)
    }
    // The bounds are about 15 points generous
    expect(top).toBeGreaterThan(-10)
  })

  it.each([1, 4, 10])('fits the strip beside the words at %i weeks', (weeks) => {
    const strip = { width: 104, height: 68, small: true }
    const play = new SofaPlay(streak(weeks, 'burning'), 'standard', strip, false)
    expect(play.spare).toBeGreaterThanOrEqual(0)
    const { stage, zoom } = play as unknown as { stage: Stage; zoom: number }
    const them = stage.bounds()
    expect(them.left * zoom).toBeGreaterThanOrEqual(play.spare - 0.01)
    expect(them.right * zoom).toBeLessThanOrEqual(strip.width + 0.01)
    expect(them.top * zoom).toBeGreaterThanOrEqual(-0.01)
    expect(them.bottom * zoom).toBeLessThanOrEqual(strip.height + 0.01)
  })
})

describe('the spark of the sofa before the first week', () => {
  const colors = streakColors('chalkboard', '#110c08')
  const FIRST = streak(0, 'unlit', 1)
  /** Frame by frame, whether anything has the color of fire. */
  const watch = (of: Streak, { moves = false, room = BIG, who = 'standard' as const } = {}) => {
    const play = new SofaPlay(of, who, room, moves)
    const lit: boolean[] = []
    let burns = false
    const pen = new Proxy({} as Pen, {
      get: () => () => ({}),
      set: (_, key, value) => {
        if (key !== 'fillStyle' && key !== 'strokeStyle') return true
        burns ||= colors.fire.some((fire) => String(value).replace(/ /g, '').includes(fire))
        return true
      },
    })
    const run = (seconds: number) => {
      for (let time = 0; time < seconds; time += FRAME) {
        play.advance(FRAME)
        // Drawing is slow, and a spark is there for more than twenty frames: every third shows it
        if (lit.length % 3 === 0) {
          burns = false
          play.draw(pen, colors)
        }
        lit.push(burns)
      }
    }
    const tap = () => {
      play.down(1, 195, 200, 0)
      run(0.07)
      play.up(1)
    }
    const starts = () => lit.flatMap((now, i) => (now && !lit[i - 1] ? [i * FRAME] : []))
    return { play, run, tap, starts, seconds: () => lit.filter(Boolean).length * FRAME }
  }

  it.each([1, 2])('is struck once, when its own move is over, on day %i', (trained) => {
    const { play, run, starts, seconds } = watch(streak(0, 'unlit', trained, 3), { moves: true })
    run(9)
    expect(starts()).toHaveLength(1)
    expect(starts()[0]).toBeGreaterThan(0.9)
    expect(seconds()).toBeGreaterThan(0.2)
    expect(seconds()).toBeLessThan(0.6)
    expect(play.still).toBe(true)
  })

  it('is not there at rest, beside the words, or where nobody has trained', () => {
    const rests = watch(FIRST)
    rests.run(2)
    const small = watch(FIRST, { room: { width: 104, height: 68, small: true } })
    small.run(2)
    const out = watch(streak(0, 'out'))
    out.tap()
    out.run(4)
    expect([rests, small, out].map(({ starts }) => starts())).toEqual([[], [], []])
  })

  it('is all there is: no line behind them, still, moving or in play', () => {
    const inked = (of: Streak) => {
      const play = new SofaPlay(of, 'standard', BIG, true)
      return Array.from({ length: 40 }, (_, i) => {
        for (let k = 0; k < 6; k++) play.advance(FRAME)
        if (i === 30) play.down(1, 195, 200, 0)
        let fills = 0
        const pen = new Proxy({} as Pen, {
          get: (_, key) => () => {
            if (key === 'fill') fills++
            return {}
          },
          set: () => true,
        })
        play.draw(pen, colors)
        return fills
      })
    }
    // It was one line for each day trained. Day one starts sitting down, so its move is another one
    expect(inked(streak(0, 'unlit', 3, 4))).toEqual(inked(streak(0, 'unlit', 2, 4)))
  })

  it('is struck once after a hold, and not while it is held', () => {
    const { play, run, starts } = watch(FIRST)
    play.down(1, 195, 200, 0)
    run(1.5)
    expect(starts()).toEqual([])
    play.up(1)
    run(6)
    expect(starts()).toHaveLength(1)
  })

  it.each([
    ['a short hold', [195, 200], 0.25],
    ['a drag that stops before it is let go', [285, 200], 0.2],
    ['a small drag', [220, 200], 0.2],
  ] as [string, [number, number], number][])('is struck once after %s', (_, to, held) => {
    const { play, run, starts } = watch(FIRST)
    play.down(1, 195, 200, 0)
    run(0.05)
    play.move(1, ...to, 50)
    run(held)
    play.up(1)
    run(5)
    expect(starts()).toHaveLength(1)
  })

  it('comes at once after one tap, though a touch is reported twice', () => {
    const { play, run, starts } = watch(FIRST)
    play.down(1, 195, 200, 0)
    play.down(1, 195, 200, 0)
    run(0.07)
    play.up(1)
    run(3)
    expect(starts()).toHaveLength(1)
    expect(starts()[0]).toBeLessThan(0.8)
  })

  it('is not there when the finger is taken away before anything moved', () => {
    const { play, run, starts } = watch(FIRST)
    play.down(1, 195, 200, 0)
    run(0.05)
    play.cancel()
    run(3)
    expect(starts()).toEqual([])
  })

  it.each([0.1, 0.3, 0.42, 0.5, 0.8])('is no stream under taps %f s apart', (gap) => {
    const { run, tap, starts } = watch(FIRST)
    for (let i = 0; i < 6; i++) {
      tap()
      run(gap)
    }
    run(5)
    expect(starts().length).toBeGreaterThan(0)
    expect(starts().length).toBeLessThan(3)
  })
})

describe('the jar at the end of a workout', () => {
  const room = { width: 390, height: 640, wordsHeight: 150, wordsLeft: 16 }
  const events = () => ({ onHit: jest.fn(), onTouch: jest.fn(), onReady: jest.fn() })
  const run = (play: JarPlay, seconds = 25) => {
    for (let time = 0; time < seconds; time += FRAME) if (!play.advance(FRAME)) return time
    return null
  }
  const opened = (feel = events()) => {
    const play = new JarPlay(room, 'standard', feel)
    play.figure.shown()
    run(play)
    return play
  }

  it('waits for the athlete, opens once, and comes to rest', () => {
    const feel = events()
    const play = new JarPlay(room, 'female', feel)
    for (let i = 0; i < 120; i++) play.advance(FRAME)
    expect(play.waiting).toBe(true)
    play.figure.shown()
    expect(run(play)).toBeLessThan(12)
    expect([feel.onHit, feel.onReady, feel.onTouch].map((f) => f.mock.calls.length)).toEqual([
      1, 1, 0,
    ])
    expect(play.figure.packed().every(Number.isFinite)).toBe(true)
  })

  it.each([0.09, 0.12, 0.15, 0.2])('opens once when it is tapped every %f s', (every) => {
    const onHit = jest.fn()
    const play = new JarPlay(room, 'standard', { onHit })
    play.figure.shown()
    let next = 0.3
    for (let time = 0; time < 5; time += FRAME) {
      const tapped = time >= next && time < 3
      if (tapped) play.down(1, 195, 280, time * 1000)
      play.advance(FRAME)
      if (tapped) play.up(1)
      if (tapped) next += every
    }
    expect(onHit).toHaveBeenCalledTimes(1)
  })

  it('opens the next jar, not the same one again, for a finger that holds on', () => {
    const onHit = jest.fn()
    const play = new JarPlay(room, 'standard', { onHit })
    play.figure.shown()
    while (!onHit.mock.calls.length) play.advance(FRAME)
    for (let i = 0; i < 12; i++) play.advance(FRAME)
    play.down(1, 195, 280, 0)
    for (let i = 0; i < 180; i++) play.advance(FRAME)
    play.up(1)
    expect(onHit).toHaveBeenCalledTimes(1)
    expect(run(play)).not.toBeNull()
  })

  it.each([
    ['a hold right after it opens', 0.18, [[195, 280]], 180],
    ['a hold just before the lid is back on', 0.92, [[195, 280]], 180],
    ['a flick to the side', 0.18, [0, 1, 2, 3, 4].map((i) => [100 + 40 * i, 280]), 1],
  ] as [string, number, [number, number][], number][])(
    'opens the second jar once too: %s',
    (_, after, path, held) => {
      const feel = events()
      const play = opened(feel)
      // They keep at the bigger jar until it gives as well
      for (let i = 0; i < 1200 && feel.onHit.mock.calls.length < 2; i++) {
        if (i % 12 === 0) play.down(1, 195, 280, i * 16)
        play.advance(FRAME)
        if (i % 12 === 0) play.up(1)
      }
      expect(feel.onHit).toHaveBeenCalledTimes(2)
      for (let time = 0; time < after; time += FRAME) play.advance(FRAME)
      touch(play, path, held)
      for (let i = 0; i < 60; i++) play.advance(FRAME)
      expect(feel.onHit).toHaveBeenCalledTimes(2)
    }
  )

  it('has her ponytail behind her head from the first frame, also when it starts over', () => {
    const play = new JarPlay(room, 'female', events())
    const tips = [tipBehindHead(play.figure.packed())]
    play.figure.shown()
    for (let i = 0; i < 60; i++) {
      play.advance(FRAME)
      tips.push(tipBehindHead(play.figure.packed()))
    }
    play.putOff()
    tips.push(tipBehindHead(play.figure.packed()))
    expect(Math.min(...tips)).toBeGreaterThan(0.05)
  })

  it('starts over when it is put off while the lid is stuck, and not once it gave', () => {
    const feel = events()
    const play = new JarPlay(room, 'standard', feel)
    play.figure.shown()
    for (let i = 0; i < 90; i++) play.advance(FRAME)
    expect(play.waiting).toBe(false)
    expect(play.putOff()).toBe(true)
    expect([play.waiting, feel.onHit.mock.calls.length]).toEqual([true, 0])
    expect(run(play)).not.toBeNull()
    expect(feel.onHit).toHaveBeenCalledTimes(1)
    expect(play.putOff()).toBe(false)
  })

  it('is simply open with Reduce Motion, and nothing is felt', () => {
    const feel = events()
    const play = new JarPlay(room, 'standard', feel)
    play.finish()
    expect(play.waiting).toBe(false)
    expect(feel.onHit).not.toHaveBeenCalled()
  })

  it.each(TOUCHES)('answers a finger and rests again: %s', (_, path, held) => {
    const feel = events()
    const play = opened(feel)
    touch(play, path, held)
    expect(run(play)).not.toBeNull()
    expect(feel.onTouch.mock.calls.length + feel.onHit.mock.calls.length).toBeGreaterThan(1)
  })
})

describe('their bodies', () => {
  const bend = (joints: Record<string, readonly number[]>, side: string) => {
    const way = (from: string, to: string) => {
      const v = joints[to].map((x, i) => x - joints[from][i])
      const length = Math.hypot(...v)
      return v.map((x) => x / length)
    }
    const fore = way(`lowerarm_${side}`, `hand_${side}`)
    const hand = way(`hand_${side}`, `middle_01_${side}`)
    return (Math.acos(fore.reduce((sum, x, i) => sum + x * hand[i], 0)) * 180) / Math.PI
  }
  const acts: [string, () => Act, number][] = [
    ['jar', () => new Jar(3), JAR_BONES],
    ['sofa', () => new Sofa(4), SOFA_BONES],
  ]
  it.each(acts)('never bend a wrist past what a wrist does: %s', (_, make, bones) => {
    const act = make()
    const stage = new Stage(act, bones, 'standard', view)
    act.play()
    let most = 0
    for (let time = 0; time < 8; time += FRAME) {
      stage.advance(FRAME)
      for (const body of [act.last, act.partner?.()]) {
        for (const side of body ? ['l', 'r'] : []) most = Math.max(most, bend(body!.joints, side))
      }
    }
    expect(most).toBeLessThan(65)
  })

  it.each(acts)('never slide a foot that is on the floor: %s', (_, make, bones) => {
    const act = make()
    const stage = new Stage(act, bones, 'standard', view)
    act.play()
    const was: Record<string, readonly number[]> = {}
    let most = 0
    for (let time = 0; time < 8; time += FRAME) {
      stage.advance(FRAME)
      for (const [who, body] of [act.last, act.partner?.()].entries()) {
        for (const side of body ? ['l', 'r'] : []) {
          const ball = body!.joints[`ball_${side}`]
          const before = was[who + side]
          if (before && ball[2] < 0.02 && before[2] < 0.02) {
            most = Math.max(most, Math.hypot(ball[0] - before[0], ball[1] - before[1]))
          }
          was[who + side] = ball
        }
      }
    }
    // Metres in one frame
    expect(most).toBeLessThan(0.012)
  })
})

describe('how fast a finger let go', () => {
  const path = [0, 1, 2, 3, 4].map((i) => ({ at: i * 0.016, x: 0, y: -10 * i }))
  it('reads the newest movement', () => {
    const [x, y] = letGoSpeed(path, 0)
    expect(x).toBeCloseTo(0)
    expect(y).toBeCloseTo(-625)
  })
  it('is nothing once the finger had stopped, or never moved', () => {
    expect(letGoSpeed(path, 0.1)).toEqual([0, 0])
    expect(letGoSpeed(path.slice(0, 1), 0)).toEqual([0, 0])
    expect(letGoSpeed([], 0)).toEqual([0, 0])
  })
})

it('draws something behind them in every state', () => {
  const colors = streakColors('whiteboard', '#ffffff')
  for (const of of [
    streak(0, 'unlit'),
    streak(0, 'unlit', 1),
    streak(0, 'out'),
    streak(3, 'low'),
  ]) {
    const play = new SofaPlay(of, 'standard', BIG, false)
    const { left, right } = boundsOf((pen) => play.draw(pen, colors), '')
    expect(right - left).toBeGreaterThan(300)
  }
})
