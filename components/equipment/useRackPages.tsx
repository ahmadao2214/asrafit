import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Platform, Pressable, type ViewInstance } from 'react-native'
import { ChevronLeft } from '@tamagui/lucide-icons'
import { YStack } from 'tamagui'
import {
  NO_WEIGHTS,
  USUAL_RANGE,
  isEmpty,
  setAdjustable,
  type AdjustableRange,
  type HomeWeights,
  type RackUnit,
  type WeightKind,
} from '../../lib/homeRack'
import { selectionFeedback } from '../../lib/haptics'
import { openRack, rackNext, type RackAction, type RackState } from '../../lib/rackState'
import { StepIn } from '../screens/onboarding/SavePlanParts'
import { Segmented } from '../screens/training/TrainingParts'
import {
  ActionButton,
  MUTED_OPACITY,
  TextAction,
  focusOn,
  useSystemRoles,
  type SystemSheetProps,
} from '../system'
import { AdjustableDumbbell } from './AdjustableDumbbell'
import { RACK_TOUCH, WeightRack } from './WeightRack'

export const KIND_NAMES: Record<WeightKind, string> = {
  dumbbell: 'Dumbbells',
  kettlebell: 'Kettlebells',
}

const UNITS = [
  { value: 'lb', label: 'lb' },
  { value: 'kg', label: 'kg' },
] as const

/** What a finger feels. Pair and One have their own. */
const FELT = new Set<RackAction['do']>(['tap', 'slideTo', 'add'])

/** Native reads a title out once its page has settled. */
const FOCUS_DELAY_MS = 100

type Page =
  | { at: 'home' }
  | { at: 'rack'; kind: WeightKind; rack: RackState }
  /** `range` is kept only by Done. */
  | { at: 'adjustable'; kind: WeightKind; range: AdjustableRange }

/** The button at the top left of a page that goes back one. */
function BackButton({ onPress, testID }: { onPress: () => void; testID: string }) {
  const roles = useSystemRoles()
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={onPress}
      style={({ pressed }) => ({
        width: RACK_TOUCH,
        height: RACK_TOUCH,
        // The arrow lines up with the sheet's text
        marginLeft: -14,
        marginRight: -8,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? MUTED_OPACITY : 1,
      })}
    >
      <YStack pointerEvents="none">
        <ChevronLeft size={24} color={roles.words} />
      </YStack>
    </Pressable>
  )
}

export interface RackPages {
  /** Null on the sheet's own page. */
  page: {
    /** For the `SystemSheet` that holds the pages. Give it `titleRef` on every page. */
    sheet: Pick<
      SystemSheetProps,
      'page' | 'title' | 'headerLead' | 'headerAction' | 'onBack' | 'revealFocusedInput'
    >
    content: ReactNode
  } | null
  /** Which way the sheet's own page comes in: from the left after a rack, null at first. */
  homeFrom: 'left' | null
  titleRef: RefObject<ViewInstance | null>
  open: (kind: WeightKind) => void
  /** Back one page. A weight that can't be added first says why, and keeps the page once. */
  back: () => void
  /** Back to the sheet's own page without a move, for a sheet that has closed. */
  reset: () => void
}

/**
 * The rack and its adjustable dumbbell as pages of one sheet. The sheet spreads `page.sheet` into
 * its `SystemSheet` and shows `page.content`; it keeps the weights, and decides when they are saved.
 */
export function useRackPages({
  value,
  onChange,
  emptyLabel = 'Done',
  testID,
}: {
  value: HomeWeights
  onChange: (next: HomeWeights) => void
  /** The rack's button while nothing is on it. */
  emptyLabel?: string
  testID: string
}): RackPages {
  const [page, setPage] = useState<Page>({ at: 'home' })
  const [from, setFrom] = useState<'left' | 'right' | null>(null)
  // What their kettlebells say on them. Kept while the sheet is: weights are saved in pounds
  const [unit, setUnit] = useState<RackUnit>('lb')
  const titleRef = useRef<ViewInstance>(null)
  // A quick slide is over before the screen has drawn again, so each step reads the last one here
  const now = useRef({ page, value })
  now.current = { page, value }

  const go = (next: Page, way: 'left' | 'right') => {
    setPage(next)
    setFrom(way)
  }
  useEffect(() => {
    if (from === null) return
    if (Platform.OS === 'web') return focusOn(titleRef.current)
    const timer = setTimeout(() => focusOn(titleRef.current), FOCUS_DELAY_MS)
    return () => clearTimeout(timer)
  }, [page.at, from])

  const rackOf = (kind: WeightKind): Page => ({
    at: 'rack',
    kind,
    rack: openRack(value[kind] ?? NO_WEIGHTS),
  })
  const send = (action: RackAction) => {
    const { page, value } = now.current
    if (page.at !== 'rack') return
    const { kind } = page
    const before = value[kind] ?? NO_WEIGHTS
    const { rack, owned, left } = rackNext({ rack: page.rack, owned: before }, action, {
      kind,
      unit: unitOf(kind),
    })
    const next = { page: { ...page, rack }, value: { ...value, [kind]: owned } }
    now.current = next
    if (owned !== before) {
      onChange(next.value)
      if (FELT.has(action.do)) selectionFeedback()
    }
    if (left) go({ at: 'home' }, 'left')
    else setPage(next.page)
  }
  const unitOf = (kind: WeightKind): RackUnit => (kind === 'kettlebell' ? unit : 'lb')

  const open = (kind: WeightKind) => go(rackOf(kind), 'right')
  const back = () => {
    if (page.at === 'adjustable') go(rackOf(page.kind), 'left')
    else send({ do: 'leave', by: 'back' })
  }
  const reset = () => {
    setPage({ at: 'home' })
    setFrom(null)
  }
  const shared = {
    homeFrom: from === 'left' ? from : null,
    titleRef,
    open,
    back,
    reset,
  }
  if (page.at === 'home') return { ...shared, page: null }

  const { kind } = page
  const owned = value[kind] ?? NO_WEIGHTS
  const headerLead = <BackButton onPress={back} testID={`${testID}-back`} />

  if (page.at === 'adjustable') {
    const keep = (range: AdjustableRange | undefined) => {
      const next = setAdjustable(owned, range)
      onChange({ ...value, [kind]: next })
      back()
    }
    return {
      ...shared,
      page: {
        sheet: {
          page: page.at,
          title: 'How heavy does it go?',
          headerLead,
          onBack: back,
          headerAction: owned.adjustable ? (
            <TextAction
              label="Remove"
              onPress={() => keep(undefined)}
              testID={`${testID}-adjustable-remove`}
            />
          ) : undefined,
        },
        content: (
          <StepIn key="adjustable" from={from}>
            <YStack gap="$4">
              <AdjustableDumbbell
                value={page.range}
                onChange={(range) => setPage({ ...page, range })}
                testID={`${testID}-adjustable`}
              />
              <ActionButton
                label="Done"
                onPress={() => keep(page.range)}
                testID={`${testID}-adjustable-done`}
              />
            </YStack>
          </StepIn>
        ),
      },
    }
  }

  return {
    ...shared,
    page: {
      sheet: {
        page: page.at,
        title: kind === 'dumbbell' ? 'Which dumbbells?' : 'Which kettlebells?',
        headerLead,
        onBack: back,
        revealFocusedInput: true,
        headerAction:
          kind === 'kettlebell' ? (
            <Segmented
              options={UNITS}
              value={unit}
              onChange={setUnit}
              label="What your kettlebells say"
              fitContent
              minTouch={RACK_TOUCH}
              testID={`${testID}-unit`}
            />
          ) : undefined,
      },
      content: (
        <StepIn key={kind} from={from}>
          <YStack gap="$4">
            <WeightRack
              kind={kind}
              value={owned}
              unit={unitOf(kind)}
              rack={page.rack}
              send={send}
              onAdjustable={() =>
                go({ at: 'adjustable', kind, range: owned.adjustable ?? USUAL_RANGE }, 'right')
              }
              testID={`${testID}-rack`}
            />
            <ActionButton
              label={isEmpty(owned) ? emptyLabel : 'Done'}
              onPress={() => send({ do: 'leave', by: 'done' })}
              testID={`${testID}-done`}
            />
          </YStack>
        </StepIn>
      ),
    },
  }
}
