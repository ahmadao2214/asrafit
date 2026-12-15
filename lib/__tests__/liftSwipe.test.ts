import { claimsLiftSwipe, liftSwipeOf } from '../liftSwipe'

describe('liftSwipeOf', () => {
  it('goes to the previous lift on a long swipe right and the next on a long swipe left', () => {
    expect(liftSwipeOf(120, 10, 0.1)).toBe('previous')
    expect(liftSwipeOf(-120, 10, -0.1)).toBe('next')
  })

  it('counts a short fast flick', () => {
    expect(liftSwipeOf(40, 0, 0.9)).toBe('previous')
    expect(liftSwipeOf(-40, 0, -0.9)).toBe('next')
  })

  it('ignores short, slow, vertical, and back-flicked drags', () => {
    expect(liftSwipeOf(50, 0, 0.1)).toBeNull()
    expect(liftSwipeOf(100, 140, 0.1)).toBeNull()
    expect(liftSwipeOf(40, 0, -0.9)).toBeNull()
  })
})

describe('claimsLiftSwipe', () => {
  it('claims a clearly sideways drag and leaves vertical scrolls alone', () => {
    expect(claimsLiftSwipe(30, 5)).toBe(true)
    expect(claimsLiftSwipe(30, 25)).toBe(false)
    expect(claimsLiftSwipe(10, 0)).toBe(false)
  })
})
