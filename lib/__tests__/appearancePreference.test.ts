import fs from 'fs'
import path from 'path'
import {
  APPEARANCES,
  APPEARANCE_COPY,
  APPEARANCE_KEY,
  createAppearanceStore,
  resolveColorScheme,
} from '../appearancePreference'

function memoryStorage(saved?: string) {
  const data = new Map<string, string>(saved === undefined ? [] : [[APPEARANCE_KEY, saved]])
  const storage = {
    data,
    failReads: false,
    failWrites: false,
    getItem(key: string) {
      if (storage.failReads) throw new Error('storage locked')
      return data.get(key) ?? null
    },
    setItem(key: string, value: string) {
      if (storage.failWrites) throw new Error('storage full')
      data.set(key, value)
    },
  }
  return storage
}

describe('appearance choices (#261)', () => {
  it('offers exactly the device setting and the two boards', () => {
    expect(APPEARANCES.map((option) => APPEARANCE_COPY[option].label)).toEqual([
      'Use device',
      'Whiteboard',
      'Chalkboard',
    ])
  })

  it('follows the device only on Use device', () => {
    const devices = ['light', 'dark', 'unspecified', null, undefined]
    const resolved = (option: (typeof APPEARANCES)[number]) =>
      devices.map((device) => resolveColorScheme(option, device))
    expect(resolved('system')).toEqual(['light', 'dark', 'light', 'light', 'light'])
    expect(resolved('whiteboard')).toEqual(devices.map(() => 'light'))
    expect(resolved('chalkboard')).toEqual(devices.map(() => 'dark'))
  })
})

describe('appearance store (#261)', () => {
  it('starts on the device setting when nothing usable is saved', () => {
    expect(createAppearanceStore(memoryStorage()).get()).toBe('system')
    expect(createAppearanceStore(memoryStorage('sepia')).get()).toBe('system')
  })

  it('has the saved choice before anything subscribes, so the first render is right', () => {
    expect(createAppearanceStore(memoryStorage('chalkboard')).get()).toBe('chalkboard')
  })

  it('applies a choice at once, tells listeners, and is there after a reopen', () => {
    const storage = memoryStorage()
    const store = createAppearanceStore(storage)
    const seen: string[] = []
    const stop = store.subscribe(() => seen.push(store.get()))
    store.choose('whiteboard')
    store.choose('chalkboard')
    expect(createAppearanceStore(storage).get()).toBe('chalkboard')
    store.choose('system')
    expect(createAppearanceStore(storage).get()).toBe('system')
    stop()
    store.choose('whiteboard')
    expect(seen).toEqual(['whiteboard', 'chalkboard', 'system'])
  })

  it('falls back to the device setting when storage cannot be read, and still takes a choice', () => {
    const storage = memoryStorage('chalkboard')
    storage.failReads = true
    const store = createAppearanceStore(storage)
    expect(store.get()).toBe('system')
    store.choose('whiteboard')
    expect(store.get()).toBe('whiteboard')
  })

  it('keeps an unsaved choice in memory and says so until a save works', () => {
    const storage = memoryStorage()
    storage.failWrites = true
    const store = createAppearanceStore(storage)
    store.choose('chalkboard')
    expect([store.get(), store.saveFailed()]).toEqual(['chalkboard', true])
    storage.failWrites = false
    store.choose('chalkboard')
    expect([store.get(), store.saveFailed()]).toEqual(['chalkboard', false])
    expect(storage.data.get(APPEARANCE_KEY)).toBe('chalkboard')
  })
})

it('only the appearance hook reads the device scheme, so no screen can miss the choice', () => {
  const root = path.resolve(__dirname, '../..')
  const readers = ['app', 'components', 'hooks', 'lib'].flatMap((dir) =>
    (fs.readdirSync(path.join(root, dir), { recursive: true }) as string[])
      .filter((file) => /\.tsx?$/.test(file) && !file.includes('__tests__'))
      .map((file) => path.join(dir, file))
      .filter((file) =>
        /\buseColorScheme\b(?!`)|\bAppearance\.(getColorScheme|addChangeListener)\b|prefers-color-scheme/.test(
          fs.readFileSync(path.join(root, file), 'utf8')
        )
      )
  )
  expect(readers).toEqual(['hooks/useAppearancePreference.ts'])
})
