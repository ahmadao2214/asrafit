import { renderHook } from '@testing-library/react-native'
import { useFigureTurn } from '../figureTurn'

describe('useFigureTurn', () => {
  it('tells the player which frames are held still', () => {
    const player = {
      packed: jest.fn((_t: number, _azimuth?: number, _still?: boolean) => new Float32Array(1)),
      prepareTurn: jest.fn(),
    }
    const { result, rerender } = renderHook(
      ({ held }: { held: boolean }) => useFigureTurn(player, held, false),
      { initialProps: { held: true } }
    )
    result.current.getPacked(0.5)
    expect(player.packed.mock.lastCall?.[2]).toBe(true)
    rerender({ held: false })
    result.current.getPacked(0.5)
    expect(player.packed.mock.lastCall?.[2]).toBe(false)
  })
})
