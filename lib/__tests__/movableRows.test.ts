import { dropIndex, edgeSpeed, shiftFor, type RowBox } from '../movableRows'

// Three rows of 52, then one opened to 200, then one of 52
const boxes: RowBox[] = [
  { top: 0, height: 52 },
  { top: 52, height: 52 },
  { top: 104, height: 52 },
  { top: 156, height: 200 },
  { top: 356, height: 52 },
]

describe('where a dragged row drops', () => {
  it('stays until it covers the middle of the next one', () => {
    expect(dropIndex(boxes, 0, 25)).toBe(0)
    expect(dropIndex(boxes, 0, 27)).toBe(1)
    expect(dropIndex(boxes, 2, 79)).toBe(2)
    expect(dropIndex(boxes, 2, 77)).toBe(1)
  })

  it('passes a tall row at that row’s own middle', () => {
    expect(dropIndex(boxes, 2, 200)).toBe(2)
    expect(dropIndex(boxes, 2, 206)).toBe(3)
    expect(dropIndex(boxes, 4, 257)).toBe(4)
    expect(dropIndex(boxes, 4, 255)).toBe(3)
  })

  it('reaches both ends, also for a tall row', () => {
    expect(dropIndex(boxes, 0, 356)).toBe(4)
    expect(dropIndex(boxes, 4, 0)).toBe(0)
    expect(dropIndex(boxes, 3, 0)).toBe(0)
    expect(dropIndex(boxes, 3, 208)).toBe(4)
  })

  it('moves the rows between, and only those', () => {
    const shifts = (from: number, to: number) => boxes.map((_, i) => shiftFor(i, { from, to }))
    expect(shifts(1, 3)).toEqual([0, 0, -1, -1, 0])
    expect(shifts(3, 1)).toEqual([0, 1, 1, 0, 0])
    expect(shifts(2, 2)).toEqual([0, 0, 0, 0, 0])
  })
})

describe('scrolling while a row is held', () => {
  const view = { top: 100, bottom: 600 }
  it('starts near an edge and is fastest at it', () => {
    expect(edgeSpeed(350, view)).toBe(0)
    expect(edgeSpeed(572, view)).toBe(5)
    expect(edgeSpeed(600, view)).toBe(10)
    expect(edgeSpeed(900, view)).toBe(10)
    expect(edgeSpeed(128, view)).toBe(-5)
    expect(edgeSpeed(0, view)).toBe(-10)
  })
})
