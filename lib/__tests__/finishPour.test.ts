import type { FinishRoom } from '../finish/play'
import { PourPlay } from '../finish/pour'

const PHONE: FinishRoom = { width: 390, height: 610, wordsHeight: 150, wordsLeft: 16 }
const FRAME = 1 / 60

function run(play: PourPlay, seconds: number): boolean {
  let moving = true
  for (let t = 0; t < seconds - 1e-9; t += FRAME) moving = play.advance(FRAME)
  return moving
}
const pour = (room = PHONE) => {
  const onHit = jest.fn()
  const onReady = jest.fn()
  return { onHit, onReady, play: new PourPlay(room, { onHit, onReady }) }
}
const names = (play: PourPlay) => [...new Set(play.layers().map((layer) => layer.name))]
const ice = (play: PourPlay) => play.layers().filter((layer) => layer.name === 'ice')
/** Where the ice is, to the point. */
const spots = (play: PourPlay) =>
  ice(play).map(({ x, y }) => [Math.round(x!), Math.round(y!)] as const)
const slosh = (play: PourPlay) => {
  for (let swipe = 0; swipe < 3; swipe++) {
    play.down(1, 60, 445, 0)
    for (let i = 1; i <= 16; i++) {
      play.move(1, 60 + i * 17, 445, i * 16)
      play.advance(FRAME)
    }
    play.up(1)
  }
}

describe('the pour', () => {
  it('tips, buzzes once as the drink lands, and is under the words inside two seconds', () => {
    const { play, onHit, onReady } = pour()
    run(play, 0.2)
    expect(play.waiting).toBe(true)
    expect(names(play)).toEqual([])
    run(play, 0.7)
    expect(onHit).not.toHaveBeenCalled()
    run(play, 0.4)
    expect(onHit).toHaveBeenCalledTimes(1)
    expect(names(play)).toContain('stream')
    expect(onReady).not.toHaveBeenCalled()
    while (onReady.mock.calls.length === 0) play.advance(FRAME)
    // Every word is on the drink when it shows
    expect(play.level).toBeLessThan(PHONE.height)
    run(play, 8)
    expect(play.advance(FRAME)).toBe(false)
    expect(names(play)).toEqual(['back', 'cooler', 'ice', 'drink', 'front'])
    expect(ice(play)).toHaveLength(7)
    expect([onHit, onReady].map((call) => call.mock.calls.length)).toEqual([1, 1])
  })

  it('has the words ready within two seconds', () => {
    const { play, onReady } = pour()
    run(play, 2)
    expect(onReady).toHaveBeenCalledTimes(1)
  })

  it('has no chalk in it', () => {
    expect(pour().play.dust).toBeNull()
  })

  it('floats the ice at the surface, spread across the screen', () => {
    const { play } = pour()
    run(play, 9)
    const at = spots(play)
    expect(at.filter(([, y]) => Math.abs(y - play.level) > 45)).toEqual([])
    const across = at.map(([x]) => x).sort((a, b) => a - b)
    expect(across[0]).toBeLessThan(PHONE.width * 0.2)
    expect(across[6]).toBeGreaterThan(PHONE.width * 0.8)
  })

  it('sloshes under a finger, throws drops, and calms down again', () => {
    const { play, onHit } = pour()
    run(play, 9)
    const calm = spots(play)
    slosh(play)
    expect(play.advance(FRAME)).toBe(true)
    const thrown = spots(play).filter(
      ([x, y], i) => Math.hypot(x - calm[i][0], y - calm[i][1]) > 20
    )
    expect(thrown.length).toBeGreaterThan(0)
    expect(run(play, 20)).toBe(false)
    expect(spots(play).filter(([, y]) => Math.abs(y - play.level) > 45)).toEqual([])
    expect(onHit).toHaveBeenCalledTimes(1)
  })

  it('stays on the screen and finite however wildly it is stirred', () => {
    const { play } = pour()
    run(play, 9)
    for (let i = 0; i < 40; i++) {
      play.down(1, 200, 440, 0)
      play.move(1, i % 2 ? 5000 : -5000, i % 3 ? 5000 : -5000, 1)
      play.up(1)
      run(play, 0.05)
    }
    const at = spots(play)
    expect(at.flat().every(Number.isFinite)).toBe(true)
    expect(at.filter(([x]) => x < -40 || x > PHONE.width + 40)).toEqual([])
    expect(run(play, 30)).toBe(false)
  })

  it('makes a splash where the drink is tapped, not above it', () => {
    const { play } = pour()
    run(play, 9)
    const tap = (y: number) => {
      play.down(1, 200, y, 0)
      play.up(1)
      return play.advance(FRAME)
    }
    expect(tap(100)).toBe(false)
    expect(tap(600)).toBe(true)
  })

  it('starts at once for an athlete who taps before it does', () => {
    const { play } = pour()
    play.advance(FRAME)
    play.down(1, 200, 300, 0)
    play.up(1)
    play.advance(FRAME)
    expect(play.waiting).toBe(false)
  })

  it('goes straight to the finished picture for Reduce Motion, with no hit to feel', () => {
    const { play, onHit } = pour()
    play.finish()
    expect(names(play)).toEqual(['back', 'cooler', 'ice', 'drink', 'front'])
    expect(play.level).toBeLessThan(PHONE.height)
    const at = spots(play)
    play.finish()
    expect(spots(play)).toEqual(at)
    expect(onHit).not.toHaveBeenCalled()
  })

  it('takes the ice along when more words raise the finished picture', () => {
    const { play } = pour()
    play.finish()
    const [level, at] = [play.level, spots(play)]
    play.resize({ ...PHONE, height: 570, wordsHeight: 190 })
    play.finish()
    expect(play.level).toBeLessThan(level - 20)
    const raised = spots(play).map(([, y], i) => at[i][1] - y)
    for (const up of raised) expect(Math.abs(up - (level - play.level))).toBeLessThan(3)
  })

  it('fits the new screen when the phone turns', () => {
    const { play } = pour()
    run(play, 9)
    const turned = { width: 760, height: 240, wordsHeight: 150, wordsLeft: 120 }
    play.resize(turned)
    run(play, 3)
    expect(play.level).toBeLessThan(turned.height)
    expect(ice(play)).toHaveLength(7)
    expect(Math.max(...spots(play).map(([x]) => x))).toBeGreaterThan(600)
  })
})
