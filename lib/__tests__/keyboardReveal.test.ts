import { keyboardOverlap, revealScrollOffset } from '../keyboardReveal'

describe('keyboardOverlap', () => {
  it('is the part of the sheet under the keyboard', () => {
    expect(keyboardOverlap(800, 520)).toBe(280)
  })

  it('is zero when the window already resized above the keyboard', () => {
    // adjustResize: the sheet ends at the keyboard top, so no second inset.
    expect(keyboardOverlap(520, 520)).toBe(0)
    expect(keyboardOverlap(500, 520)).toBe(0)
  })

  it('is zero for an unknown measurement', () => {
    expect(keyboardOverlap(Number.NaN, 520)).toBe(0)
  })
})

describe('revealScrollOffset', () => {
  const base = { viewTop: 120, viewBottom: 800, keyboardTop: 520, offset: 40, margin: 16 }

  it('scrolls a field hidden by the keyboard up to just above it', () => {
    // Details field 560–664: bottom must reach 520 - 16 = 504.
    expect(revealScrollOffset({ ...base, fieldTop: 560, fieldBottom: 664 })).toBe(40 + 160)
  })

  it('leaves a visible field alone, so a manual scroll stays put', () => {
    expect(revealScrollOffset({ ...base, fieldTop: 200, fieldBottom: 300 })).toBeNull()
  })

  it('scrolls back down to a field above the visible top', () => {
    expect(revealScrollOffset({ ...base, fieldTop: 80, fieldBottom: 128 })).toBe(0)
    expect(revealScrollOffset({ ...base, offset: 200, fieldTop: 80, fieldBottom: 128 })).toBe(160)
  })

  it('keeps the top of a field taller than the visible space in view', () => {
    expect(revealScrollOffset({ ...base, fieldTop: 300, fieldBottom: 900 })).toBe(40 + 180)
  })

  it('uses the view bottom when the keyboard sits lower than the view', () => {
    expect(
      revealScrollOffset({ ...base, keyboardTop: 900, viewBottom: 600, fieldTop: 560, fieldBottom: 620 })
    ).toBe(40 + 36)
  })

  it('does nothing when the keyboard leaves no room', () => {
    expect(revealScrollOffset({ ...base, keyboardTop: 130, fieldTop: 560, fieldBottom: 664 })).toBeNull()
  })
})
