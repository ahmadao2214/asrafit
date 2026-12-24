import { Platform } from 'react-native'
import { renderHook } from '@testing-library/react-native'
import { useRadioNavigation } from '../useRadioNavigation'

/** Just enough of a radio in a group for the hook: this environment has no DOM. */
class FakeRadio {
  dataset: Record<string, string> = {}
  focus = jest.fn()
  click = jest.fn()
  constructor(readonly group: { radios: FakeRadio[] }) {
    group.radios.push(this)
  }
  closest() {
    return { querySelectorAll: () => this.group.radios }
  }
}

describe('useRadioNavigation on web', () => {
  const dom = globalThis as { HTMLElement?: unknown }
  let os: { restore: () => void }
  beforeEach(() => {
    os = jest.replaceProperty(Platform, 'OS', 'web')
    dom.HTMLElement = FakeRadio
  })
  afterEach(() => {
    os.restore()
    delete dom.HTMLElement
  })

  function setup() {
    const onPress = jest.fn()
    const { result } = renderHook(() => useRadioNavigation(true, onPress))
    const { onKeyDown } = result.current.webProps as {
      onKeyDown: (event: unknown) => void
    }
    const group = { radios: [] as FakeRadio[] }
    const radios = [new FakeRadio(group), new FakeRadio(group), new FakeRadio(group)]
    const key = (name: string, at: number) => {
      const preventDefault = jest.fn()
      onKeyDown({ key: name, preventDefault, currentTarget: radios[at] })
      return preventDefault
    }
    return { onPress, radios, key }
  }

  it('moves to the next choice and picks it, around the ends', () => {
    const { radios, key } = setup()
    expect(key('ArrowDown', 0)).toHaveBeenCalled()
    expect(radios[1].focus).toHaveBeenCalled()
    expect(radios[1].click).toHaveBeenCalled()
    key('ArrowUp', 0)
    expect(radios[2].click).toHaveBeenCalled()
  })

  it('only moves to a choice that opens a sheet; Space opens it', () => {
    const { onPress, radios, key } = setup()
    radios[2].dataset.opensSheet = 'true'
    key('ArrowDown', 1)
    expect(radios[2].focus).toHaveBeenCalled()
    expect(radios[2].click).not.toHaveBeenCalled()
    key(' ', 2)
    expect(onPress).toHaveBeenCalledTimes(1)
    // Arrowing on passes it by.
    key('ArrowDown', 2)
    expect(radios[0].click).toHaveBeenCalled()
  })
})
