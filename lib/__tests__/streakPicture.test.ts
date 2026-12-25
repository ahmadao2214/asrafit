import type { Pen } from '../boardInk'
import { ALL_SPORTS, SCHEMES, sportTheme } from '../sportTokens'
import type { Fire, Streak } from '../streak'
import {
  SITTING,
  StreakPlay,
  moveOf,
  streakColors,
  streakIsEmpty,
  streakLabel,
  streakLook,
  streakPicture,
  streakWords,
  type StreakLook,
} from '../streakPicture'
import { CHALK_GEAR_SHADER, CHALK_SHADER, clearChalkShader } from '../exerciseFigure/chalk/shader'
import { PONYTAIL_POINTS } from '../exerciseFigure/chalk/ponytail'
import { BONE_FLOATS, SCENE_TAIL } from '../exerciseFigure/chalk/renderer'
import { createMoveFigure } from '../streakPicture/figure'
import { hasBall } from '../streakPicture/ball'
import type { SportSlug } from '../sportTokens'

const streak = (weeks: number, fire: Fire, trained = 0, toKeep = 2): Streak => ({
  weeks,
  fire,
  thisWeek: { trained, toKeep },
})

describe('what the streak says', () => {
  it.each([
    [streak(1, 'burning'), '1 week', undefined],
    [streak(30, 'burning'), '30 weeks', undefined],
    [streak(6, 'low'), '6 weeks', 'Train or it goes out'],
    // Said right after a workout, so never "Train"
    [streak(6, 'low', 1), '6 weeks', 'One more keeps it'],
    [streak(6, 'low', 1, 3), '6 weeks', 'Two more keep it'],
    [streak(0, 'out'), 'Light it again', undefined],
  ])('%j', (given, count, risk) => {
    expect(streakWords(given)).toEqual(risk ? { count, risk } : { count })
  })

  it('says nothing before the first week, or while lighting it again', () => {
    expect(streakWords(streak(0, 'unlit', 0, 3))).toEqual({})
    expect(streakWords(streak(0, 'unlit', 1, 3))).toEqual({})
    expect(streakWords(streak(0, 'out', 1))).toEqual({})
  })

  it('is empty only with nothing kept and nothing trained this week', () => {
    expect(streakIsEmpty(streak(0, 'unlit', 0))).toBe(true)
    for (const some of [
      streak(0, 'unlit', 1),
      streak(0, 'out', 0),
      streak(0, 'held', 0),
      streak(6, 'burning', 0),
    ])
      expect(streakIsEmpty(some)).toBe(false)
  })

  it('says it is on hold, with the number when there is one', () => {
    expect(streakWords(streak(6, 'held'))).toEqual({ count: '6 weeks', side: 'On hold' })
    expect(streakWords(streak(0, 'held', 1))).toEqual({ count: 'On hold' })
    expect(streakLabel(streak(6, 'held'))).toBe('Streak: 6 weeks. On hold')
    expect(streakLabel(streak(0, 'held'))).toBe('On hold')
  })

  it('reads as one line', () => {
    expect(streakLabel(streak(6, 'low'))).toBe('Streak: 6 weeks. Train or it goes out')
    expect(streakLabel(streak(0, 'unlit', 1))).toBe('Streak: 1 day trained this week')
    expect(streakLabel(streak(0, 'out', 2, 3))).toBe('Streak: 2 days trained this week')
  })
})

describe('how the fire looks', () => {
  it('grows with the weeks, quickly at first, and stops at thirty', () => {
    const size = (weeks: number) => streakLook(streak(weeks, 'burning')).size
    expect([size(1), size(30), size(90)]).toEqual([0, 1, 1])
    expect(size(6) - size(1)).toBeGreaterThan(size(30) - size(25))
  })

  it('has a mark for each day toward the first week, also after it went out', () => {
    expect(streakLook(streak(0, 'unlit', 1))).toEqual({ fire: 'none', size: 0, marks: 1 })
    expect(streakLook(streak(0, 'out', 2, 3))).toEqual({ fire: 'none', size: 0, marks: 2 })
    expect(streakLook(streak(0, 'out'))).toEqual({ fire: 'out', size: 0, marks: 0 })
  })

  it('is a campfire on hold, the same for everyone', () => {
    const campfire = { fire: 'held', size: 0, marks: 0 }
    expect(streakLook(streak(6, 'held'))).toEqual(campfire)
    expect(streakLook(streak(0, 'held', 2))).toEqual(campfire)
  })
})

describe('the move', () => {
  const run = (sport: SportSlug, step: number) => {
    const play = new StreakPlay(moveOf(sport), true)
    let seconds = 0
    while (!play.still && seconds < 20) {
      play.advance(step)
      seconds += step
    }
    return { play, seconds }
  }

  it('is over in a few seconds and rests where a still one is, at any frame rate', () => {
    for (const sport of ALL_SPORTS) {
      const rest = new StreakPlay(moveOf(sport), false).moment
      for (const step of [1 / 60, 0.05]) {
        const { play, seconds } = run(sport, step)
        const { clock } = play.moment
        expect([sport, seconds < 6, play.moment]).toEqual([sport, true, { ...rest, clock }])
      }
    }
  })

  it('never starts when it may not move', () => {
    const play = new StreakPlay(moveOf('gymnastics'), false)
    expect([play.still, play.moving]).toEqual([true, false])
  })
})

/** A pen that notes how much was filled and every number that isn't one. */
function notingPen() {
  const wrong: string[] = []
  let fills = 0
  const pen = new Proxy({} as Record<string, unknown>, {
    get: (own, key) =>
      own[String(key)] ??
      ((...given: unknown[]) => {
        if (key === 'fill') fills++
        if (given.some((n) => typeof n === 'number' && !Number.isFinite(n))) wrong.push(String(key))
      }),
  }) as unknown as Pen
  return { pen, wrong, fills: () => fills }
}

describe('the picture', () => {
  const LOOKS: StreakLook[] = [
    { fire: 'burning', size: 0, marks: 0 },
    { fire: 'burning', size: 1, marks: 0 },
    { fire: 'low', size: 0.5, marks: 0 },
    { fire: 'out', size: 0, marks: 0 },
    { fire: 'none', size: 0, marks: 0 },
    { fire: 'none', size: 0, marks: 3 },
  ]

  it('is a ball or the athlete for every sport', () => {
    expect(ALL_SPORTS.filter((sport) => hasBall(sport) === (moveOf(sport) !== null))).toEqual([])
    expect(ALL_SPORTS.filter((sport) => moveOf(sport))).toHaveLength(9)
  })

  it.each(['standard', 'female'] as const)('draws every sport and state, %s', (athlete) => {
    for (const sport of ALL_SPORTS) {
      const figure = moveOf(sport) ? createMoveFigure(sport, athlete) : null
      const moving = new StreakPlay(moveOf(sport), true)
      moving.advance(0.7)
      const moments = [new StreakPlay(moveOf(sport), false).moment, moving.moment]
      for (const small of [true, false]) {
        const box = small ? { width: 104, height: 68 } : { width: 390, height: 300 }
        const ground = sportTheme(sport, 'chalkboard').boardSurface.hex
        const colors = streakColors('chalkboard', ground)
        for (const look of LOOKS) {
          const picture = streakPicture({ sport, look, ...box, small, colors, figure })
          for (const moment of moments) {
            const { pen, wrong, fills } = notingPen()
            picture.back(pen, moment)
            picture.front?.(pen, moment)
            const stand = picture.stand?.(moment)
            const view = stand ? [stand.frame, stand.view.width, ...stand.view.center] : []
            expect([sport, look.fire, wrong, view.every(Number.isFinite)]).toEqual([
              sport,
              look.fire,
              [],
              true,
            ])
            // The athlete is drawn elsewhere, so without a fire there may be nothing here
            if (look.fire === 'burning') expect(fills()).toBeGreaterThan(0)
          }
          expect(picture.spare).toBeGreaterThanOrEqual(0)
          expect(picture.spare).toBeLessThan(box.width)
        }
      }
    }
  })

  it.each(ALL_SPORTS)('strikes one brief spark where the first move ends: %s', (sport) => {
    const colors = streakColors('chalkboard', '#110c08')
    const FRAME = 1 / 30
    /** The times it showed fire, as stretches of [from, seconds]. */
    const burnt = (marks: number, { small = false, moves = true } = {}) => {
      let burns = false
      const pen = new Proxy({} as Pen, {
        get: () => () => {},
        set: (_, key, value: string) => {
          if (key !== 'fillStyle' && key !== 'strokeStyle') return true
          burns ||= colors.fire.some((fire) => value.replace(/ /g, '').includes(fire))
          return true
        },
      })
      const figure = moveOf(sport) && createMoveFigure(sport, 'standard')
      const look: StreakLook = { fire: 'none', size: 0, marks }
      const box = small ? { width: 104, height: 68 } : { width: 390, height: 300 }
      const picture = streakPicture({ sport, look, ...box, small, colors, figure })
      const play = new StreakPlay(moveOf(sport), moves)
      const seen: [number, number][] = []
      let before = false
      for (let i = 0; i < (moves ? 6 : 1) / FRAME; i++) {
        burns = false
        picture.back(pen, play.moment)
        if (burns && !before) seen.push([i * FRAME, 0])
        if (burns) seen[seen.length - 1][1] += FRAME
        before = burns
        play.advance(FRAME)
      }
      return seen
    }
    const sparks = burnt(1)
    expect(sparks).toHaveLength(1)
    const [[start, seconds]] = sparks
    expect(start).toBeGreaterThan(0.2)
    expect(seconds).toBeGreaterThan(0.2)
    expect(seconds).toBeLessThan(0.5)
    // Nowhere else: nobody trained, the small picture, one that holds still
    expect([burnt(0), burnt(1, { small: true }), burnt(1, { moves: false })]).toEqual([[], [], []])
  })

  it.each(ALL_SPORTS)('has nothing where the fire will be before the first week: %s', (sport) => {
    const colors = streakColors('chalkboard', '#110c08')
    const figure = moveOf(sport) && createMoveFigure(sport, 'standard')
    const play = new StreakPlay(moveOf(sport), true)
    const moments = [new StreakPlay(moveOf(sport), false).moment]
    for (const time of [0.3, 0.6, 0.6, 0.8]) {
      play.advance(time)
      moments.push({ ...play.moment, struck: undefined })
    }
    for (const small of [true, false]) {
      const box = small ? { width: 104, height: 68 } : { width: 390, height: 300 }
      const inked = (marks: number) => {
        const look: StreakLook = { fire: 'none', size: 0, marks }
        const picture = streakPicture({ sport, look, ...box, small, colors, figure })
        return moments.map((moment) => {
          const { pen, fills } = notingPen()
          picture.back(pen, moment)
          return fills()
        })
      }
      // Days trained add nothing to the ball, the floor and what the athlete stands on
      expect(inked(3)).toEqual(inked(0))
      if (small && moveOf(sport)) expect(inked(3)).toEqual(moments.map(() => 0))
    }
  })

  it.each(['standard', 'female'] as const)('is a campfire on hold, %s', (athlete) => {
    const look: StreakLook = { fire: 'held', size: 0, marks: 0 }
    const colors = streakColors('chalkboard', sportTheme('soccer', 'chalkboard').boardSurface.hex)
    const { moment } = new StreakPlay(null, false)
    for (const sport of ALL_SPORTS) {
      const figure = createMoveFigure(sport, athlete, SITTING)
      for (const box of [
        { width: 390, height: 300, small: false },
        { width: 320, height: 220, small: false },
        { width: 104, height: 68, small: true },
      ]) {
        const picture = streakPicture({ sport, look, ...box, colors, figure })
        const { pen, wrong, fills } = notingPen()
        picture.back(pen, moment)
        const { view, frame } = picture.stand!(moment)
        expect([sport, wrong, [frame, view.width, ...view.center].every(Number.isFinite)]).toEqual([
          sport,
          [],
          true,
        ])
        expect(fills()).toBeGreaterThan(3)
      }
      // Without a figure to draw, the fire is still there
      expect(
        streakPicture({ sport, look, width: 390, height: 300, small: false, colors, figure: null })
          .stand
      ).toBeNull()
    }
  })

  it('has its own colors on each board', () => {
    const [dark, light] = SCHEMES.map((scheme) =>
      streakColors(scheme, sportTheme('soccer', scheme).boardSurface.hex)
    )
    expect(dark).not.toEqual(light)
  })
})

describe('her ponytail', () => {
  /** The tip against the tie, on every frame of the move at 60 a second. */
  const tips = (sport: SportSlug) => {
    const figure = createMoveFigure(sport, 'female')!
    const picture = streakPicture({
      sport,
      look: { fire: 'burning', size: 0.5, marks: 0 },
      width: 390,
      height: 300,
      small: false,
      colors: streakColors('chalkboard', sportTheme(sport, 'chalkboard').boardSurface.hex),
      figure,
    })
    const play = new StreakPlay(moveOf(sport), true)
    const path: number[][] = []
    while (!play.still) {
      const block = figure.packed(picture.stand!(play.moment))
      const tie = BONE_FLOATS + SCENE_TAIL
      const tip = tie + (PONYTAIL_POINTS - 1) * 4
      path.push([0, 1, 2].map((i) => block[tip + i] - block[tie + i]))
      play.advance(1 / 60)
    }
    return path
  }

  it.each(['running', 'swimming', 'gymnastics', 'wrestling'] as const)(
    'swings through every lap and back up from the landing: %s',
    (sport) => {
      const path = tips(sport)
      const steps = path.slice(1).map((tip, i) => Math.hypot(...tip.map((n, k) => n - path[i][k])))
      // It never snaps back to hanging, and it is at rest when the picture is
      expect(Math.max(...steps)).toBeLessThan(0.12)
      expect(Math.max(...steps.slice(-3))).toBeLessThan(0.012)
    }
  )
})

describe('the athlete with nothing behind them', () => {
  it('is the same shader but for the ground it leaves out', () => {
    const lines = (shader: string) => new Set(shader.split('\n').map((line) => line.trim()))
    for (const [gear, whole] of [
      [false, CHALK_SHADER],
      [true, CHALK_GEAR_SHADER],
    ] as const) {
      const clear = lines(clearChalkShader(gear))
      expect([...lines(whole)].filter((line) => !clear.has(line))).toEqual([
        'return vec4f(fg.rgb+paint.bg.rgb*(1.-fg.a),1.);',
      ])
    }
  })
})
