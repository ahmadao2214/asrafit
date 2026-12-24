import { DropPlay } from '../finish/drop'
import type { FinishRoom } from '../finish/play'

const PHONE: FinishRoom = { width: 390, height: 610, wordsHeight: 150, wordsLeft: 16 }
const FRAME = 1 / 60

function run(play: DropPlay, seconds: number): boolean {
  let moving = true
  for (let t = 0; t < seconds - 1e-9; t += FRAME) moving = play.advance(FRAME)
  return moving
}
const drop = (room = PHONE) => {
  const onHit = jest.fn()
  const onReady = jest.fn()
  return { onHit, onReady, play: new DropPlay(room, 400, { onHit, onReady }) }
}
const tap = (play: DropPlay, id = 1) => {
  play.down(id, 195, 100, 0)
  play.up(id)
}
/** A finger that starts on the bar and goes up by this much, a frame at a time. */
const pullUp = (play: DropPlay, by: number, x = 120) => {
  play.down(1, x, 380, 0)
  for (let i = 1; i <= 10; i++) {
    play.move(1, x, 380 - (by * i) / 10, i * 16)
    play.advance(FRAME)
  }
  run(play, 0.3)
}
const names = (play: DropPlay) => play.layers().map((layer) => layer.name)
/** What a kept drawing is known by. Undefined for one that is drawn afresh. */
const keyOf = (play: DropPlay, name: string) =>
  play.layers().find((layer) => layer.name === name)?.key
const grains = (play: DropPlay) => {
  let count = 0
  play.dust.eachGrain(() => count++)
  return count
}

describe('the drop', () => {
  it('waits, falls, hits once inside two seconds, then rests on a broken floor', () => {
    const { play, onHit, onReady } = drop()
    run(play, 0.4)
    expect(play.waiting).toBe(true)
    expect(names(play)).toEqual([])
    run(play, 0.2)
    expect(play.current).toBe('falling')
    expect(names(play)).toEqual(['shadow', 'far', 'near'])
    expect(onHit).not.toHaveBeenCalled()
    run(play, 0.6)
    expect(play.current).toBe('down')
    expect(onHit).toHaveBeenCalledTimes(1)
    expect(onReady).toHaveBeenCalledTimes(1)
    expect(names(play)).toEqual(['floor', 'far', 'slabs', 'near', 'chips'])
    expect(run(play, 12)).toBe(false)
    expect(names(play)).toEqual(['floor', 'far', 'slabs', 'near'])
    expect(onHit).toHaveBeenCalledTimes(1)
  })

  it('comes from above the screen, on a tall one too', () => {
    for (const height of [610, 1100]) {
      const { play } = drop({ ...PHONE, height })
      while (play.waiting) play.advance(FRAME)
      const bar = play.layers().find((layer) => layer.name === 'near')!
      const bottom = bar.y! - play.barHeight * 90 * play.scale
      expect(bottom).toBeLessThan(0)
    }
  })

  it('leaves its chalk on the floor, where it stays', () => {
    const { play } = drop()
    run(play, 12)
    const lying = grains(play)
    expect(lying).toBeGreaterThan(200)
    run(play, 60)
    expect(grains(play)).toBe(lying)
    // All of it above the words, none of it hanging in the air
    const floor = PHONE.height * 0.73
    play.dust.eachGrain((i) => {
      expect(play.dust.y[i]).toBeGreaterThan(floor - 90)
      expect(play.dust.y[i]).toBeLessThan(PHONE.height)
    })
  })

  it('drops again on a tap and breaks more floor, up to a point', () => {
    const { play, onHit } = drop()
    tap(play)
    run(play, 3)
    expect(onHit).toHaveBeenCalledTimes(1)
    const kept = [keyOf(play, 'floor')]
    for (let i = 0; i < 6; i++) {
      tap(play)
      expect(play.current).toBe('lifting')
      run(play, 3)
      kept.push(keyOf(play, 'floor'))
    }
    expect(onHit).toHaveBeenCalledTimes(7)
    expect(kept[1]).not.toBe(kept[0])
    expect(kept[6]).toBe(kept[5])
  })

  it('ignores a tap while it falls or right after it hits', () => {
    const { play, onHit } = drop()
    tap(play)
    run(play, 0.1)
    tap(play)
    expect(play.current).toBe('falling')
    run(play, 0.4)
    tap(play)
    expect(play.current).toBe('down')
    run(play, 2)
    expect(onHit).toHaveBeenCalledTimes(1)
  })

  it('follows a finger that pulls it up, and falls when it is let go', () => {
    const { play, onHit } = drop()
    run(play, 4)
    pullUp(play, 200)
    expect(play.current).toBe('held')
    const high = play.barHeight
    expect(high).toBeGreaterThan(1.5)
    // It stays up for as long as it is held, however far the finger goes
    pullUp(play, 200)
    expect(run(play, 2)).toBe(true)
    play.move(1, 120, -4000, 600)
    run(play, 1)
    expect(play.barHeight).toBeGreaterThan(high)
    expect(play.barHeight).toBeLessThan(6)
    play.up(1)
    expect(play.current).toBe('falling')
    run(play, 2)
    expect(play.barHeight).toBe(0)
    expect(onHit).toHaveBeenCalledTimes(2)
  })

  it('sets it down without a buzz from just off the floor', () => {
    const { play, onHit } = drop()
    run(play, 4)
    const floor = keyOf(play, 'floor')
    pullUp(play, 30)
    play.up(1)
    run(play, 3)
    expect(play.current).toBe('down')
    expect(onHit).toHaveBeenCalledTimes(1)
    expect(keyOf(play, 'floor')).toBe(floor)
  })

  it('falls when the system takes the finger away', () => {
    const { play } = drop()
    run(play, 4)
    pullUp(play, 200)
    play.cancel()
    run(play, 3)
    expect(play.current).toBe('down')
  })

  it('leaves the bar alone for a finger that goes sideways, and swishes the chalk', () => {
    const { play, onHit } = drop()
    run(play, 12)
    const before = Array.from(play.dust.x)
    play.down(1, 60, 470, 0)
    for (let i = 1; i <= 10; i++) play.move(1, 60 + i * 12, 470, i * 16)
    play.up(1)
    expect(run(play, 0.2)).toBe(true)
    expect(before.some((x, i) => Math.abs(play.dust.x[i] - x) > 5)).toBe(true)
    expect(play.current).toBe('down')
    expect(run(play, 12)).toBe(false)
    expect(onHit).toHaveBeenCalledTimes(1)
  })

  it('goes straight to the finished picture for Reduce Motion, with no hit to feel', () => {
    const { play, onHit } = drop()
    play.finish()
    expect(names(play)).toEqual(['floor', 'far', 'slabs', 'near'])
    expect(play.barHeight).toBe(0)
    expect(grains(play)).toBeGreaterThan(200)
    const chalk = Array.from(play.dust.y)
    play.finish()
    expect(Array.from(play.dust.y)).toEqual(chalk)
    expect(onHit).not.toHaveBeenCalled()
  })

  it('takes the chalk along when a line of words appears below', () => {
    const { play } = drop()
    run(play, 12)
    const lift = () => play.layers()[0].y! - play.dust.y[0]
    const before = lift()
    play.resize({ ...PHONE, height: 560, wordsHeight: 200 })
    run(play, 3)
    expect(play.layers()[0].y).toBeCloseTo(560 * 0.73, 0)
    expect(lift()).toBeCloseTo(before, 0)
  })
})
