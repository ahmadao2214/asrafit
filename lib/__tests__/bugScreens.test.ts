import fs from 'fs'
import path from 'path'
import { bugScreenForSegments, isBugScreen } from '../bugScreens'

describe('bug screen registry', () => {
  it('maps every production route without reading any params', () => {
    const root = path.resolve(__dirname, '../../app')
    const missing = fs
      .readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter(
        (file) => file.endsWith('.tsx') && !/(^|\/)(_layout|__tests__|dev|\+not-found)/.test(file)
      )
      .filter((file) => bugScreenForSegments(file.slice(0, -4).split('/')) === 'not_found')
    expect(missing).toEqual([])
    expect(bugScreenForSegments(['(athlete)'])).toBe('today')
    expect(bugScreenForSegments(['(athlete)', 'workout', 'execute', '[id]'])).toBe(
      'workout_execute'
    )
  })

  it('rejects unknown keys, raw links and object properties', () => {
    for (const value of [
      '__proto__',
      'toString',
      'constructor',
      '/profile',
      'sport?name=example',
      'user_1',
    ]) {
      expect(isBugScreen(value)).toBe(false)
      expect(bugScreenForSegments([value])).toBe('not_found')
    }
    expect(isBugScreen('workout_review')).toBe(true)
  })
})
