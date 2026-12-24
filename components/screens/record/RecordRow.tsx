import React, { type ReactNode } from 'react'
import { Platform, Pressable } from 'react-native'
import { ChevronDown, ChevronRight, ExternalLink } from '@tamagui/lucide-icons'
import { XStack, YStack, type ColorTokens } from 'tamagui'
import { SPACE } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import {
  Body,
  Divider,
  MUTED_OPACITY,
  Overline,
  Supporting,
  SurfaceCard,
  spaceActivates,
  SwitchMark,
  useSystemRoles,
} from '../../system'

export const RECORD_ROW_MIN_HEIGHT = 52
/** Every row icon is this size, in a box one Body line tall, so labels line up. */
export const RECORD_ROW_ICON_SIZE = 20
const ICON_BOX = 24

/** A lucide icon. Bare, 20pt, in the words colour. No tile. */
type RowIcon = React.ComponentType<{ size?: number; color?: ColorTokens }>

export interface RecordRowProps {
  label: string
  supporting?: string
  value?: string
  /** Tabular figures on the value (a number the athlete counts). */
  numericValue?: boolean
  /** Value at full opacity (a number the athlete lifts) rather than muted. */
  strongValue?: boolean
  /** Leading icon: it names the row at a glance, on rows that open something and on fact rows alike. */
  icon?: RowIcon
  /**
   * Keep the value on one line and clip its middle with an ellipsis, so both
   * ends stay readable (an email keeps its start and its domain). Only for a
   * value the athlete can still read in full some other way.
   */
  clipValue?: boolean
  /**
   * A dot after the label: there is something here the athlete hasn't opened.
   * Colour alone says nothing to a screen reader, so give the row its
   * `accessibilityLabel` too.
   */
  dot?: boolean
  /** A pressable row that opens nothing: no chevron. */
  hideTrail?: boolean
  /** A web page: the trailing mark is an external link, and VoiceOver says so. */
  external?: boolean
  onPress?: () => void
  /** Set when the row opens a section in place. */
  expanded?: boolean
  /**
   * Makes the row a switch: pressing anywhere on it flips the setting,
   * VoiceOver reads it as a switch (the label is its name) with this state,
   * and the trailing mark is a SwitchMark instead of a chevron or a value.
   */
  checked?: boolean
  disabled?: boolean
  accessibilityLabel?: string
  testID: string
}

/**
 * One grouped-list row: an optional bare icon, the label (and optional
 * supporting line) on the left, an optional value and a chevron on the right.
 * Pressable rows are buttons with a 52pt target. Paint is the words colour only.
 */
export function RecordRow({
  label,
  supporting,
  value,
  numericValue = false,
  strongValue = false,
  icon: Icon,
  clipValue = false,
  dot = false,
  hideTrail = false,
  external = false,
  onPress,
  expanded,
  checked,
  disabled = false,
  accessibilityLabel,
  testID,
}: RecordRowProps) {
  const roles = useSystemRoles()
  const isSwitch = checked !== undefined
  // Open in place points down, so it doesn't read as a way to another screen
  const Trail = external ? ExternalLink : expanded ? ChevronDown : ChevronRight
  const spoken =
    accessibilityLabel ??
    (isSwitch
      ? label
      : external
        ? `${label}, opens in browser`
        : value
          ? `${label}, ${value}`
          : label)

  const icon = Icon ? (
    <YStack
      testID={`${testID}-icon`}
      width={ICON_BOX}
      height={ICON_BOX}
      items="center"
      justify="center"
      shrink={0}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Icon size={RECORD_ROW_ICON_SIZE} color={roles.words} />
    </YStack>
  ) : null

  const name = (
    // text="left": RNW renders role="button" rows with the UA's centred text.
    <Body fontWeight={supporting ? '600' : '500'} text="left" shrink={1} testID={`${testID}-label`}>
      {label}
    </Body>
  )
  const words = (
    <>
      {dot ? (
        <XStack items="center" gap="$2">
          {name}
          <YStack
            testID={`${testID}-dot`}
            width={8}
            height={8}
            rounded={4}
            shrink={0}
            bg={roles.marker}
          />
        </XStack>
      ) : (
        name
      )}
      {supporting ? (
        <Supporting text="left" testID={`${testID}-supporting`}>
          {supporting}
        </Supporting>
      ) : null}
    </>
  )

  const valueProps = {
    testID: `${testID}-value`,
    numeric: numericValue,
    fontWeight: strongValue ? ('600' as const) : ('400' as const),
    opacity: strongValue ? 1 : MUTED_OPACITY,
  }

  const content = (
    <XStack
      // A switch's state as an id, for Maestro web, which reports no checked state
      testID={isSwitch ? `${testID}-${checked ? 'on' : 'off'}` : undefined}
      minH={RECORD_ROW_MIN_HEIGHT}
      items="center"
      gap="$3"
      px="$4"
      py="$2.5"
      pointerEvents={onPress ? 'none' : 'auto'}
    >
      {/*
        The icon is centred on the row, like the chevron at the other end. On a
        two-line row an icon riding the first line looked too high beside it.
      */}
      {icon}
      {clipValue && value ? (
        // A clipped value takes the room, so the label keeps its own width
        <>
          <YStack shrink={0} gap="$0.5" testID={`${testID}-sides`}>
            {words}
          </YStack>
          <Body
            {...valueProps}
            text="right"
            flex={1}
            shrink={1}
            minW={0}
            numberOfLines={1}
            ellipsizeMode="middle"
          >
            {value}
          </Body>
        </>
      ) : (
        // Label and value share a line while both fit; when they don't, the
        // value drops under the label instead of squeezing it into a column
        // (a squeezed label breaks mid-word at large text sizes)
        <XStack
          testID={`${testID}-sides`}
          flex={1}
          shrink={1}
          minW={0}
          flexWrap="wrap"
          items="center"
          columnGap="$3"
          rowGap="$0.5"
        >
          <YStack grow={1} shrink={1} minW={0} maxW="100%" gap="$0.5">
            {words}
          </YStack>
          {value && !isSwitch ? (
            // Left-aligned: on the label's line it sits at the end anyway (the
            // label takes the free space), and under the label it lines up with it
            <Body {...valueProps} text="left" shrink={1} minW={0} maxW="100%">
              {value}
            </Body>
          ) : null}
        </XStack>
      )}
      {isSwitch ? (
        // The row dims itself when disabled, so the mark doesn't dim twice
        <SwitchMark checked={Boolean(checked)} testID={`${testID}-switch`} />
      ) : null}
      {onPress && !isSwitch && !hideTrail ? (
        <YStack
          testID={`${testID}-trail`}
          shrink={0}
          opacity={MUTED_OPACITY}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          aria-hidden
        >
          <Trail size={16} color={roles.words} />
        </YStack>
      ) : null}
    </XStack>
  )

  if (!onPress) {
    return <YStack testID={testID}>{content}</YStack>
  }

  return (
    <Pressable
      testID={testID}
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole={isSwitch ? 'switch' : 'button'}
      role={isSwitch ? 'switch' : undefined}
      accessibilityState={
        isSwitch
          ? { checked, disabled }
          : expanded === undefined
            ? disabled
              ? { disabled }
              : undefined
            : { expanded, disabled }
      }
      aria-expanded={expanded}
      aria-checked={isSwitch ? checked : undefined}
      aria-disabled={disabled || undefined}
      accessibilityLabel={spoken}
      {...(isSwitch ? spaceActivates(disabled ? undefined : onPress) : null)}
      style={({ pressed }) => ({
        minHeight: RECORD_ROW_MIN_HEIGHT,
        opacity: disabled || pressed ? MUTED_OPACITY : 1,
        cursor: Platform.OS === 'web' && !disabled ? 'pointer' : 'auto',
      })}
    >
      {content}
    </Pressable>
  )
}

export interface RecordGroupProps {
  sport: Sport | string
  scheme: Scheme
  /** Uppercase section label above the group. */
  label?: string
  children: ReactNode
  testID: string
}

/**
 * A labelled group of rows in one SurfaceCard, with inset hairline dividers
 * between rows (DESIGN.md: a divider is the words at 0.72).
 */
export function RecordGroup({ sport, scheme, label, children, testID }: RecordGroupProps) {
  const rows = React.Children.toArray(children).filter(Boolean)
  return (
    <YStack gap="$2" testID={testID}>
      {label ? <Overline testID={`${testID}-label`}>{label}</Overline> : null}
      <SurfaceCard sport={sport} scheme={scheme} padded={false}>
        {rows.map((row, index) => (
          <React.Fragment key={index}>
            {index > 0 ? <Divider sport={sport} scheme={scheme} inset={SPACE[4]} /> : null}
            {row}
          </React.Fragment>
        ))}
      </SurfaceCard>
    </YStack>
  )
}
