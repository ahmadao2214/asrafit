import React from 'react'
import { render } from '@testing-library/react-native'
import { setMockTypeface } from '../../../jest/skiaMock'
import { forgetBoardFaces, useBoardFace } from '../boardFaces'

describe('useBoardFace', () => {
  afterEach(() => {
    setMockTypeface(null)
    forgetBoardFaces()
  })

  // #256: a board rebuilds, and replays its opening, whenever its face changes
  it('gives two boards whose fonts land together one face that never changes', () => {
    const own: Record<number, object> = { 1: { board: 1 }, 2: { board: 2 } }
    const seen: Record<number, unknown[]> = { 1: [], 2: [] }
    const Board = ({ source }: { source: number }) => {
      seen[source].push(useBoardFace(source, 'display'))
      return null
    }
    const boards = () => (
      <>
        <Board source={1} />
        <Board source={2} />
      </>
    )
    setMockTypeface((source) => own[source as number])
    const { rerender } = render(boards())
    rerender(boards())

    const faces = [...seen[1], ...seen[2]]
    expect(faces.length).toBeGreaterThanOrEqual(4)
    expect(faces.every((face) => face === own[1])).toBe(true)
  })
})
