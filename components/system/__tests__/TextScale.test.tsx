import React from 'react'
import { StyleSheet, TextInput } from 'react-native'
import { render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../../lib/typeScale'
import { ActionButton, TextAction } from '../Button'
import { Scorebug } from '../Scorebug'
import { SystemSheet } from '../SystemSheet'
import { TabBar } from '../TabBar'
import { TextScalePreview } from '../textScale'
import { Body, Caption, Display, Overline, SectionTitle, Supporting, Title } from '../Typography'
import { FeedbackChoices, FeedbackField } from '../../feedback/FeedbackParts'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): Record<string, unknown> {
  return (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>
}

const ROLES = [
  ['Display', Display, MAX_FONT_SCALE.display, TYPE_SCALE.display],
  ['Title', Title, MAX_FONT_SCALE.heading, TYPE_SCALE.title],
  ['SectionTitle', SectionTitle, MAX_FONT_SCALE.heading, TYPE_SCALE.section],
  ['Body', Body, MAX_FONT_SCALE.running, TYPE_SCALE.body],
  ['Supporting', Supporting, MAX_FONT_SCALE.running, TYPE_SCALE.supporting],
  ['Caption', Caption, MAX_FONT_SCALE.running, TYPE_SCALE.caption],
  ['Overline', Overline, MAX_FONT_SCALE.overline, TYPE_SCALE.caption],
] as const

describe('text size policy (MAX_FONT_SCALE)', () => {
  it('caps running text at 1.5, headings at 1.35, Display and Overline at 1.25, tabs at 1.15', () => {
    expect(MAX_FONT_SCALE).toMatchObject({
      running: 1.5,
      heading: 1.35,
      control: 1.35,
      display: 1.25,
      overline: 1.25,
      tab: 1.15,
      instrument: 1.6,
    })
  })

  it.each(ROLES)('%s carries its cap by default, at its own size', (_name, Role, cap, type) => {
    const rendered = render(<Role testID="text">Words</Role>, { wrapper: AllTheProviders })
    const node = rendered.getByTestId('text')
    expect(node.props.maxFontSizeMultiplier).toBe(cap)
    expect(flatStyle(node).fontSize).toBe(type.size)
    expect(flatStyle(node).lineHeight).toBe(type.lineHeight)
  })

  it.each(ROLES)("%s takes a caller's own cap over its default", (_name, Role) => {
    const rendered = render(
      <Role testID="text" maxFontSizeMultiplier={1.6}>
        Words
      </Role>,
      { wrapper: AllTheProviders }
    )
    expect(rendered.getByTestId('text').props.maxFontSizeMultiplier).toBe(1.6)
  })

  it.each(ROLES)(
    '%s draws at its capped size under a story preview, as iOS would',
    (_name, Role, cap, type) => {
      const rendered = render(
        <TextScalePreview scale={3}>
          <Role testID="text">Words</Role>
        </TextScalePreview>,
        { wrapper: AllTheProviders }
      )
      const style = flatStyle(rendered.getByTestId('text'))
      expect(style.fontSize).toBeCloseTo(type.size * cap)
      expect(style.lineHeight).toBe(Math.round(type.lineHeight * cap))
    }
  )

  it("scales a caller's own size under the preview, up to the cap the caller gives", () => {
    const rendered = render(
      <TextScalePreview scale={3}>
        <Display testID="big" fontSize={52} lineHeight={60}>
          135
        </Display>
        <Body testID="small" maxFontSizeMultiplier={1.2}>
          Words
        </Body>
      </TextScalePreview>,
      { wrapper: AllTheProviders }
    )
    expect(flatStyle(rendered.getByTestId('big')).fontSize).toBeCloseTo(52 * MAX_FONT_SCALE.display)
    expect(flatStyle(rendered.getByTestId('small')).fontSize).toBeCloseTo(16 * 1.2)
  })

  it('does not grow past the phone setting when the preview is below the cap', () => {
    const rendered = render(
      <TextScalePreview scale={1.1}>
        <Body testID="text">Words</Body>
      </TextScalePreview>,
      { wrapper: AllTheProviders }
    )
    expect(flatStyle(rendered.getByTestId('text')).fontSize).toBeCloseTo(16 * 1.1)
  })

  it('caps button and text-action labels at the control cap; the filled button keeps one line at 48pt', () => {
    const rendered = render(
      <>
        <ActionButton label="Permanently delete my account" testID="button" />
        <TextAction label="Share setup prompt" testID="action" />
      </>,
      { wrapper: AllTheProviders }
    )
    const label = rendered.getByText('Permanently delete my account')
    expect(label.props.maxFontSizeMultiplier).toBe(MAX_FONT_SCALE.control)
    // One line, shrinking to fit, so a long label never wraps and clips in the 48pt face
    expect(label.props.numberOfLines).toBe(1)
    expect(label.props.adjustsFontSizeToFit).toBe(true)
    expect(flatStyle(rendered.getByTestId('button')).height).toBe(48)
    expect(rendered.getByText('Share setup prompt').props.maxFontSizeMultiplier).toBe(
      MAX_FONT_SCALE.control
    )
  })

  it('caps tab labels at 1.15 and keeps each on one line that fits its quarter', () => {
    const rendered = render(
      <TabBar activeTab="profile" onSelect={() => {}} sport="basketball" scheme="chalkboard" />,
      { wrapper: AllTheProviders }
    )
    for (const id of ['today', 'program', 'history', 'profile']) {
      const label = rendered.getByTestId(`tab-${id}-label`)
      expect(label.props.maxFontSizeMultiplier).toBe(MAX_FONT_SCALE.tab)
      expect(label.props.numberOfLines).toBe(1)
      expect(label.props.adjustsFontSizeToFit).toBe(true)
    }
  })

  it('caps the scorebug label and number, and a sheet title', () => {
    const rendered = render(
      <>
        <Scorebug sport="basketball" scheme="chalkboard" week={4} testID="bug" />
        <SystemSheet
          open
          onOpenChange={() => {}}
          sport="basketball"
          scheme="chalkboard"
          title="Rate WanderFit"
          testID="sheet"
        >
          <Body>Body</Body>
        </SystemSheet>
      </>,
      { wrapper: AllTheProviders }
    )
    expect(rendered.getByText('WEEK').props.maxFontSizeMultiplier).toBe(MAX_FONT_SCALE.overline)
    expect(rendered.getByTestId('bug-week-value').props.maxFontSizeMultiplier).toBe(
      MAX_FONT_SCALE.display
    )
    expect(rendered.getByTestId('sheet-title').props.maxFontSizeMultiplier).toBe(
      MAX_FONT_SCALE.heading
    )
  })

  it('caps text inputs and choice chips like running text', () => {
    const rendered = render(
      <>
        <FeedbackField
          label="Details"
          value=""
          onChangeText={() => {}}
          maxLength={10}
          testID="field"
        />
        <FeedbackChoices
          label="How much did it get in the way?"
          options={[
            { value: 'a', label: 'Blocking' },
            { value: 'b', label: 'Annoying' },
          ]}
          value="a"
          onChange={() => {}}
          layout="fill"
          testIDPrefix="chip"
        />
      </>,
      { wrapper: AllTheProviders }
    )
    const input = rendered.UNSAFE_getByType(TextInput)
    expect(input.props.maxFontSizeMultiplier).toBe(MAX_FONT_SCALE.running)
    expect(rendered.getByText('Annoying').props.maxFontSizeMultiplier).toBe(MAX_FONT_SCALE.running)
  })

  it('widens the narrowest evenly split chip with the text size, so a row wraps before a word breaks', () => {
    const chips = (scale: number) => {
      const rendered = render(
        <TextScalePreview scale={scale}>
          <FeedbackChoices
            label="Severity"
            options={[{ value: 'a', label: 'Annoying' }]}
            value="a"
            onChange={() => {}}
            layout="fill"
            testIDPrefix="chip"
          />
        </TextScalePreview>,
        { wrapper: AllTheProviders }
      )
      return flatStyle(rendered.getByTestId('chip-a')).minWidth
    }
    expect(chips(1)).toBe(88)
    expect(chips(3)).toBe(Math.round(88 * MAX_FONT_SCALE.running))
  })
})
