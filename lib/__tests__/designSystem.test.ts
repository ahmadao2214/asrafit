import { brandPrimary } from '../../tamagui.config'
import { sportTheme } from '../sportTokens'

it('uses the neutral whiteboard button instead of the old blue for primary actions (#210)', () => {
  expect(brandPrimary).toBe(sportTheme('basketball', 'whiteboard').button.hex)
  expect(brandPrimary.toUpperCase()).not.toBe('#2563EB')
})
