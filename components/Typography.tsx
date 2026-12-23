import React from 'react'
import { GetProps, Text, styled } from 'tamagui'
import { TYPE_SCALE, MIN_FONT_SIZE } from '../lib/typeScale'

export { TYPE_SCALE, MIN_FONT_SIZE }

/**
 * Type roles for the exercise figure's developer tools. The app's screens use
 * the roles in components/system/Typography.tsx instead.
 *
 * Display is Bebas Neue; the rest are Plus Jakarta Sans.
 */

/** Fixed-width digits for values that change while you look at them. */
export const numeric = { fontVariant: ['tabular-nums' as const] }

export const Display = styled(Text, {
  name: 'Display',
  fontFamily: '$heading',
  fontSize: TYPE_SCALE.display.size,
  lineHeight: TYPE_SCALE.display.lineHeight,
  letterSpacing: 0.5,
  color: '$color12',
})

export const Title = styled(Text, {
  name: 'Title',
  fontFamily: '$body',
  fontWeight: '700',
  fontSize: TYPE_SCALE.title.size,
  lineHeight: TYPE_SCALE.title.lineHeight,
  color: '$color12',
})

const SectionTitleText = styled(Text, {
  name: 'SectionTitle',
  fontFamily: '$body',
  fontWeight: '600',
  fontSize: TYPE_SCALE.section.size,
  lineHeight: TYPE_SCALE.section.lineHeight,
  color: '$color12',
})

/** A section heading. VoiceOver announces it as a heading. */
export function SectionTitle(props: GetProps<typeof SectionTitleText>) {
  return <SectionTitleText accessibilityRole="header" {...props} />
}

export const Body = styled(Text, {
  name: 'Body',
  fontFamily: '$body',
  fontSize: TYPE_SCALE.body.size,
  lineHeight: TYPE_SCALE.body.lineHeight,
  color: '$color12',
})

export const Supporting = styled(Text, {
  name: 'Supporting',
  fontFamily: '$body',
  fontSize: TYPE_SCALE.supporting.size,
  lineHeight: TYPE_SCALE.supporting.lineHeight,
  color: '$color11',
})

export const Caption = styled(Text, {
  name: 'Caption',
  fontFamily: '$body',
  fontSize: TYPE_SCALE.caption.size,
  lineHeight: TYPE_SCALE.caption.lineHeight,
  color: '$color10',
})
