import React, { useContext, useEffect, useState } from 'react'
import {
  Platform,
  Pressable,
  Text as NativeText,
  TextInput,
  type TextInputProps,
  type TextLayoutEvent,
  type TextStyle,
  View,
} from 'react-native'
import { Text, XStack, YStack } from 'tamagui'
import { RADIUS_ROLES, SPACE } from '../../lib/spaceScale'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../lib/typeScale'
import {
  Caption,
  MUTED_OPACITY,
  SheetCaretContext,
  Supporting,
  hexWithAlpha,
  spaceActivates,
  useFontScale,
  useScaledType,
  useSystemRoles,
  type LineSpan,
  type TextActionIcon,
} from '../system'

/** The words-colour label above a field or a set of choices. */
export function FieldLabel({ children, nativeID }: { children: string; nativeID?: string }) {
  return (
    <Supporting fontWeight="600" nativeID={nativeID}>
      {children}
    </Supporting>
  )
}

/** Keeps an empty last line, or an empty draft, as a line of its own. */
const ZERO_WIDTH_SPACE = '\u200B'

type DrawnLine = TextLayoutEvent['nativeEvent']['lines'][number]

/** The caret's line, or `null` when the lines were measured from another draft. */
function findCaretLine(lines: DrawnLine[], text: string, caret: number, paddingTop: number) {
  if (lines.map((line) => line.text).join('') !== text + ZERO_WIDTH_SPACE) return null
  let start = 0
  // At a wrap, the caret is drawn at the start of the next line.
  let index = lines.findIndex((line) => {
    if (caret < start + line.text.length) return true
    start += line.text.length
    return false
  })
  if (index < 0) {
    index = lines.length - 1
    start -= lines[index].text.length
  }
  const span = ({ y, height }: DrawnLine): LineSpan => ({
    top: paddingTop + y,
    bottom: paddingTop + y + height,
  })
  const line = lines[index]
  const previous = lines[index - 1]
  const next = lines[index + 1]
  // The field may wrap one word, or one character of a long word, away from this copy.
  const wraps = (above: DrawnLine | undefined) => above && !above.text.endsWith('\n')
  const isBetweenWords = (above: DrawnLine) => /\s$/.test(above.text)
  const afterWrap = previous && isBetweenWords(previous) ? line.text.search(/\s|$/) : 1
  const beforeWrap = isBetweenWords(line) ? line.text.length - line.text.search(/\S*\s+$/) : 1
  const neighbour =
    wraps(previous) && caret - start <= afterWrap
      ? previous
      : next && wraps(line) && start + line.text.length - caret <= beforeWrap
        ? next
        : undefined
  return { ...span(line), neighbour: neighbour && span(neighbour) }
}

/**
 * Tells the sheet which line of a long field the caret is on. Android has no event for
 * it, so this lays out the whole draft, unseen, in the field's own type and width, and
 * counts characters through the lines it wrapped into. Counting works for text without
 * spaces too, such as Chinese or a long link.
 */
function CaretLineProbe({
  text,
  caret,
  style,
}: {
  text: string
  caret: number
  style: TextStyle & { paddingTop: number }
}) {
  const sheetCaret = useContext(SheetCaretContext)
  const [lines, setLines] = useState<DrawnLine[]>([])
  const { paddingTop } = style
  useEffect(() => {
    sheetCaret?.report(findCaretLine(lines, text, caret, paddingTop) ?? 'measuring')
  }, [sheetCaret, lines, text, caret, paddingTop])
  useEffect(() => () => sheetCaret?.report(null), [sheetCaret])
  if (!sheetCaret) return null
  return (
    // Android ignores pointerEvents on text itself. Without this view, a tap on a line
    // under the probe counts as a tap outside the field, and the sheet closes the keyboard.
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 }}
    >
      <NativeText
        testID="caret-line-probe"
        textBreakStrategy="simple"
        maxFontSizeMultiplier={MAX_FONT_SCALE.running}
        onTextLayout={(event) => setLines(event.nativeEvent.lines)}
        style={style}
      >
        {text + ZERO_WIDTH_SPACE}
      </NativeText>
    </View>
  )
}

export interface FeedbackFieldProps {
  label: string
  value: string
  onChangeText: (text: string) => void
  /** Omit when the caller validates the normalized value. */
  maxLength?: number
  placeholder?: string
  multiline?: boolean
  /** On Android the field owns its text until it is remounted (#387). */
  androidUncontrolled?: boolean
  /** Shows "N characters left" once fewer than this many remain. */
  countdownFrom?: number
  /** The placeholder says enough on screen; screen readers still hear the label. */
  hideLabel?: boolean
  /** Extra TextInput props (autoCapitalize, editable, nativeID...). */
  inputProps?: Omit<TextInputProps, 'value' | 'defaultValue' | 'onChangeText' | 'style' | 'testID'>
  testID: string
}

/**
 * A labelled text field on a sheet (DESIGN.md: no gray, no fill). A 1pt hairline
 * in the words at 0.72; focus turns the stroke to `marker` at 2pt without moving
 * the text. Body size (16) so iOS doesn't zoom on focus.
 *
 * Android can replace the native text when a controlled value changes and move
 * the cursor mid-delete (#387). Feedback drafts opt out of that synchronization
 * and change the field key when clearing the draft.
 */
export function FeedbackField({
  label,
  value,
  onChangeText,
  maxLength,
  placeholder,
  multiline = false,
  androidUncontrolled = false,
  countdownFrom,
  hideLabel = false,
  inputProps,
  testID,
}: FeedbackFieldProps) {
  const roles = useSystemRoles()
  const type = useScaledType(TYPE_SCALE.body, MAX_FONT_SCALE.running)
  const [focused, setFocused] = useState(false)
  const [initialValue] = useState(value)
  const [caret, setCaret] = useState(0)
  const tracksCaret = Platform.OS === 'android' && androidUncontrolled && multiline
  const growsOnIOS = Platform.OS === 'ios' && multiline
  const muted = hexWithAlpha(String(roles.words), MUTED_OPACITY)
  const stroke = focused ? 2 : 1
  const remaining = maxLength === undefined ? undefined : maxLength - value.length

  return (
    <YStack gap="$2">
      {hideLabel ? null : <FieldLabel>{label}</FieldLabel>}
      <TextInput
        testID={testID}
        {...(Platform.OS === 'android' && androidUncontrolled
          ? { defaultValue: initialValue }
          : { value })}
        onChangeText={
          maxLength === undefined ? onChangeText : (text) => onChangeText(text.slice(0, maxLength))
        }
        maxLength={maxLength}
        placeholder={placeholder}
        placeholderTextColor={String(muted)}
        accessibilityLabel={label}
        aria-label={label}
        multiline={multiline}
        // On a phone this is a cap. Longer text would scroll inside the field, which then keeps
        // drags from the sheet and moves its lines. minHeight already gives four lines.
        numberOfLines={tracksCaret || growsOnIOS ? undefined : multiline ? 4 : 1}
        // iOS scrolls the sheet to the caret only if the field can't scroll itself.
        scrollEnabled={growsOnIOS ? false : undefined}
        textAlignVertical={multiline ? 'top' : 'center'}
        onFocus={() => setFocused(true)}
        onSelectionChange={
          tracksCaret ? (event) => setCaret(event.nativeEvent.selection.end) : undefined
        }
        maxFontSizeMultiplier={MAX_FONT_SCALE.running}
        {...inputProps}
        onBlur={(event) => {
          setFocused(false)
          inputProps?.onBlur?.(event)
        }}
        style={{
          minHeight: multiline ? 104 : 48,
          // The stroke grows on focus; the padding gives the point back so text doesn't shift
          paddingHorizontal: SPACE[4] - (stroke - 1),
          paddingVertical: SPACE[3] - (stroke - 1),
          borderRadius: RADIUS_ROLES.container,
          borderWidth: stroke,
          borderColor: String(focused ? roles.marker : muted),
          backgroundColor: 'transparent',
          color: String(roles.words),
          fontFamily: 'PlusJakartaSans',
          fontSize: type.fontSize,
          lineHeight: type.lineHeight,
          ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
        }}
      />
      {tracksCaret && focused ? (
        <CaretLineProbe
          text={value}
          caret={caret}
          style={{
            // The field's stroke and padding together, which stay the same on focus
            paddingHorizontal: SPACE[4] + 1,
            paddingTop: SPACE[3] + 1,
            fontFamily: 'PlusJakartaSans',
            fontSize: type.fontSize,
            lineHeight: type.lineHeight,
          }}
        />
      ) : null}
      {countdownFrom !== undefined && remaining !== undefined && remaining <= countdownFrom ? (
        <Caption numeric text="right" testID={`${testID}-remaining`}>
          {`${remaining} characters left`}
        </Caption>
      ) : null}
    </YStack>
  )
}

export interface FeedbackChoicesProps<T extends string> {
  label: string
  options: ReadonlyArray<{ value: T; label: string; icon?: TextActionIcon }>
  /** Undefined until the athlete picks one. */
  value: T | undefined
  onChange: (value: T) => void
  /** `wrap` lays chips out in rows; `fill` splits one row evenly. */
  layout?: 'wrap' | 'fill'
  testIDPrefix: string
  /** The label is already on screen beside the chips; screen readers still hear it. */
  hideLabel?: boolean
  disabled?: boolean
}

/**
 * One-of-several choices as outlined chips (DESIGN.md: the chosen item takes
 * `marker` as its 2pt stroke and its label colour, never a fill).
 */
export function FeedbackChoices<T extends string>({
  label,
  options,
  value,
  onChange,
  layout = 'wrap',
  testIDPrefix,
  hideLabel = false,
  disabled = false,
}: FeedbackChoicesProps<T>) {
  const roles = useSystemRoles()
  const muted = hexWithAlpha(String(roles.words), MUTED_OPACITY)
  const type = useScaledType(TYPE_SCALE.supporting, MAX_FONT_SCALE.running)
  // An even split needs room for each label: the narrowest chip grows with the
  // text, so at a large size the row wraps instead of breaking a word
  const scale = Math.min(useFontScale(), MAX_FONT_SCALE.running)
  const minChip = options.some((option) => option.icon)
    ? // The icon, its gap and the padding keep their size; the label grows
      Math.round(50 + 46 * scale)
    : Math.round(88 * scale)

  return (
    <YStack gap="$2">
      {hideLabel ? null : <FieldLabel>{label}</FieldLabel>}
      <XStack
        gap="$2"
        flexWrap="wrap"
        role="radiogroup"
        aria-label={label}
        accessibilityLabel={label}
      >
        {options.map(({ icon: Icon, ...option }) => {
          const selected = option.value === value
          const stroke = selected ? 2 : 1
          return (
            <Pressable
              key={option.value}
              testID={`${testIDPrefix}-${option.value}`}
              role="radio"
              accessibilityRole="radio"
              accessibilityState={{ selected, checked: selected, disabled }}
              aria-checked={selected}
              aria-disabled={disabled || undefined}
              disabled={disabled}
              onPress={() => onChange(option.value)}
              {...spaceActivates(disabled ? undefined : () => onChange(option.value))}
              style={({ pressed }) => ({
                flexGrow: layout === 'fill' ? 1 : 0,
                flexBasis: layout === 'fill' ? 0 : 'auto',
                minWidth: layout === 'fill' ? Math.max(88, minChip) : undefined,
                minHeight: 44,
                paddingHorizontal: SPACE[3] - (stroke - 1),
                borderRadius: RADIUS_ROLES.container,
                borderWidth: stroke,
                borderColor: String(selected ? roles.marker : muted),
                backgroundColor: 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
                // Any dimmer and a picked label falls under 4.5:1
                opacity: pressed ? 0.9 : 1,
                cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
              })}
            >
              <XStack items="center" gap="$2" pointerEvents="none">
                {Icon ? (
                  <Icon size={18} color={selected ? roles.marker : roles.words} aria-hidden />
                ) : null}
                <Text
                  fontFamily="$body"
                  fontSize={type.fontSize}
                  lineHeight={type.lineHeight}
                  maxFontSizeMultiplier={MAX_FONT_SCALE.running}
                  text="center"
                  // One weight: a bolder pick would widen the chip and push its neighbours.
                  fontWeight="600"
                  color={selected ? roles.marker : roles.words}
                  selectable={false}
                >
                  {option.label}
                </Text>
              </XStack>
            </Pressable>
          )
        })}
      </XStack>
    </YStack>
  )
}

/** A failed send, in words. Status has no colour role, so it stays the words at full opacity. */
export function FeedbackError({ children, testID }: { children: string; testID: string }) {
  return (
    <Supporting opacity={1} fontWeight="600" role="alert" testID={testID}>
      {children}
    </Supporting>
  )
}
