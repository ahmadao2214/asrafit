import { useMemo, useRef } from 'react'
import {
  PanResponder,
  Platform,
  View,
  useWindowDimensions,
  type AccessibilityActionEvent,
  type ViewInstance,
} from 'react-native'
import { XStack, YStack } from 'tamagui'
import { selectionFeedback } from '../../lib/haptics'
import {
  RANGE,
  moveEnd,
  nearestEnd,
  rangeWords,
  type AdjustableRange,
  type Count,
  type RangeEnd,
} from '../../lib/homeRack'
import { Segmented } from '../screens/training/TrainingParts'
import {
  Display,
  MAX_SHEET_WIDTH,
  MUTED_OPACITY,
  Supporting,
  hexWithAlpha,
  useSystemRoles,
} from '../system'
import { AdjustableWeight } from './WeightArt'
import { RACK_TOUCH } from './WeightRack'

const GUTTER = 16
/** Room for half a thumb at each end of the line. */
const INSET = 24
const LINE_TOP = RACK_TOUCH / 2
const KNOB = 22
const TICKS = Array.from({ length: 21 }, (_, i) => i * 5)
const ENDS = [
  ['from', 'Lightest'],
  ['to', 'Heaviest'],
] as const

const COUNTS = [
  { value: '2', label: 'Pair' },
  { value: '1', label: 'One' },
] as const

/** Two ends on one line, in pounds. A touch takes the nearer one. */
function RangeLine({
  value,
  onChange,
  testID,
}: {
  value: AdjustableRange
  onChange: (next: AdjustableRange) => void
  testID: string
}) {
  const roles = useSystemRoles()
  const { width: windowWidth } = useWindowDimensions()
  const length = Math.min(MAX_SHEET_WIDTH, windowWidth) - 2 * GUTTER - 2 * INSET
  const most = Math.max(RANGE.max, value.to)
  const at = (lb: number) => INSET + (lb / most) * length
  const muted = hexWithAlpha(roles.words, MUTED_OPACITY)

  const move = (end: RangeEnd, to: number) => {
    const next = moveEnd(value, end, to)
    if (next[end] === value[end]) return
    onChange(next)
    selectionFeedback()
  }
  const lineRef = useRef<ViewInstance>(null)
  const left = useRef(0)
  const held = useRef<RangeEnd>('to')
  const drag = (pageX: number, takesHold: boolean) => {
    const lb = ((pageX - left.current - INSET) / length) * most
    if (takesHold) held.current = nearestEnd(value, lb)
    move(held.current, lb)
  }
  // The responder is made once; it always calls the latest of these
  const live = useRef(drag)
  live.current = drag
  const drags = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: ({ nativeEvent: { pageX } }) =>
          lineRef.current?.measure((_x, _y, _width, _height, x) => {
            left.current = x
            live.current(pageX, true)
          }),
        onPanResponderMove: (event) => live.current(event.nativeEvent.pageX, false),
        onPanResponderTerminationRequest: () => false,
      }),
    []
  )

  return (
    <View
      ref={lineRef}
      testID={testID}
      style={[
        { height: 72 },
        Platform.OS === 'web' ? ({ touchAction: 'none', cursor: 'pointer' } as object) : null,
      ]}
      {...drags.panHandlers}
    >
      <YStack
        pointerEvents="none"
        position="absolute"
        t={LINE_TOP - 1}
        l={INSET}
        width={length}
        height={2}
        bg={muted}
      />
      {TICKS.map((lb) => (
        <YStack
          key={lb}
          pointerEvents="none"
          position="absolute"
          t={LINE_TOP + 1}
          l={at(lb) - 0.75}
          width={1.5}
          height={lb % 25 === 0 ? 14 : 8}
          bg={muted}
        />
      ))}
      {[25, 50, 75, 100].map((lb) => (
        <Supporting
          key={lb}
          numeric
          aria-hidden
          pointerEvents="none"
          position="absolute"
          t={LINE_TOP + 18}
          l={at(lb) - 24}
          width={48}
          text="center"
          maxFontSizeMultiplier={1.2}
        >
          {`${lb}`}
        </Supporting>
      ))}
      <YStack
        pointerEvents="none"
        position="absolute"
        t={LINE_TOP - 2}
        l={at(value.from)}
        width={at(value.to) - at(value.from)}
        height={4}
        rounded={2}
        bg={roles.marker}
      />
      {ENDS.map(([end, label]) => {
        const step = (by: 1 | -1) => move(end, value[end] + by * RANGE.step)
        return (
          <View
            key={end}
            testID={`${testID}-${end}`}
            accessible
            focusable
            tabIndex={0}
            accessibilityRole="adjustable"
            accessibilityLabel={label}
            accessibilityValue={{
              min: RANGE.min,
              max: most,
              now: value[end],
              text: `${value[end]} pounds`,
            }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(event: AccessibilityActionEvent) =>
              step(event.nativeEvent.actionName === 'increment' ? 1 : -1)
            }
            {...(Platform.OS === 'web'
              ? {
                  role: 'slider',
                  'aria-label': label,
                  'aria-valuemin': RANGE.min,
                  'aria-valuemax': most,
                  'aria-valuenow': value[end],
                  'aria-valuetext': `${value[end]} pounds`,
                  onKeyDown: (event: { key?: string; preventDefault: () => void }) => {
                    const by = {
                      ArrowRight: 1,
                      ArrowUp: 1,
                      ArrowLeft: -1,
                      ArrowDown: -1,
                    }[event.key ?? ''] as 1 | -1 | undefined
                    if (!by) return
                    event.preventDefault()
                    step(by)
                  },
                }
              : null)}
            style={{
              position: 'absolute',
              top: 0,
              left: at(value[end]) - RACK_TOUCH / 2,
              width: RACK_TOUCH,
              height: RACK_TOUCH,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: RACK_TOUCH / 2,
            }}
          >
            <YStack
              pointerEvents="none"
              width={KNOB + 6}
              height={KNOB + 6}
              rounded={(KNOB + 6) / 2}
              borderWidth={3}
              borderColor={roles.instrumentBackground}
              bg={roles.words}
            />
          </View>
        )
      })}
    </View>
  )
}

/** The lightest and heaviest an adjustable dumbbell goes, and whether there are two of them. */
export function AdjustableDumbbell({
  value,
  onChange,
  testID,
}: {
  value: AdjustableRange
  onChange: (next: AdjustableRange) => void
  testID: string
}) {
  return (
    <YStack gap="$4" testID={testID}>
      <YStack items="center" gap="$2">
        <Display
          numeric
          accessibilityRole="text"
          fontSize={44}
          lineHeight={48}
          testID={`${testID}-words`}
        >
          {rangeWords(value)}
        </Display>
        {/* One height for every drawing, so the line under it never moves. */}
        <YStack height={112} justify="flex-end">
          <AdjustableWeight to={value.to} />
        </YStack>
      </YStack>
      <RangeLine value={value} onChange={onChange} testID={`${testID}-range`} />
      <XStack justify="center">
        <Segmented
          options={COUNTS}
          value={value.count === 2 ? '2' : '1'}
          onChange={(next) => onChange({ ...value, count: Number(next) as Count })}
          label="How many"
          fitContent
          minTouch={RACK_TOUCH}
          testID={`${testID}-count`}
        />
      </XStack>
    </YStack>
  )
}
