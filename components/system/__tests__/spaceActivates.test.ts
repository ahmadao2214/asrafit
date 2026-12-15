import { Platform } from 'react-native'
import { spaceActivates } from '../spaceActivates'

type KeyDown = (event: { key: string; repeat?: boolean; preventDefault: () => void }) => void

function keyDown(props: ReturnType<typeof spaceActivates>): KeyDown {
  return props.onKeyDown as unknown as KeyDown
}

function press(handler: KeyDown, key: string, repeat = false) {
  const preventDefault = jest.fn()
  handler({ key, repeat, preventDefault })
  return preventDefault
}

describe('spaceActivates', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  describe('on web', () => {
    beforeEach(() => {
      jest.replaceProperty(Platform, 'OS', 'web')
    })

    it('presses once per Space and keeps the page from scrolling', () => {
      const onPress = jest.fn()
      const handler = keyDown(spaceActivates(onPress))
      expect(press(handler, ' ')).toHaveBeenCalledTimes(1)
      expect(onPress).toHaveBeenCalledTimes(1)
      press(handler, 'Spacebar')
      expect(onPress).toHaveBeenCalledTimes(2)
    })

    it('ignores a held Space after the first press', () => {
      const onPress = jest.fn()
      const handler = keyDown(spaceActivates(onPress))
      press(handler, ' ')
      expect(press(handler, ' ', true)).toHaveBeenCalledTimes(1)
      expect(onPress).toHaveBeenCalledTimes(1)
    })

    it('leaves Enter and other keys to React Native Web', () => {
      const onPress = jest.fn()
      const handler = keyDown(spaceActivates(onPress))
      for (const key of ['Enter', 'Tab', 'ArrowDown', 'a']) {
        expect({ key, prevented: press(handler, key).mock.calls.length }).toEqual({
          key,
          prevented: 0,
        })
      }
      expect(onPress).not.toHaveBeenCalled()
    })

    it('adds nothing for a disabled control', () => {
      expect(spaceActivates(undefined)).toEqual({})
    })
  })

  it('adds nothing on native, so VoiceOver and TalkBack keep their behaviour', () => {
    jest.replaceProperty(Platform, 'OS', 'ios')
    expect(spaceActivates(jest.fn())).toEqual({})
  })
})
