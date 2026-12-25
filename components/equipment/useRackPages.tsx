import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Platform, Pressable, type ViewInstance } from 'react-native'
import { ChevronLeft } from '@tamagui/lucide-icons'
import { YStack } from 'tamagui'
import {
  NO_WEIGHTS,
  USUAL_RANGE,
  addWeights,
  isEmpty,
  setAdjustable,
  type AdjustableRange,
  type HomeWeights,
  type RackUnit,
  type WeightKind,
} from '../../lib/homeRack'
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

/** Native reads a title out once its page has settled. */
const FOCUS_DELAY_MS = 100

type Page =
  | { at: 'home' }
  | { at: 'rack'; kind: WeightKind }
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
  // A weight typed but not added yet. Done and Back take it along
  const typed = useRef<number | null>(null)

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

  const open = (kind: WeightKind) => go({ at: 'rack', kind }, 'right')
  const back = () => {
    if (page.at === 'adjustable') return go({ at: 'rack', kind: page.kind }, 'left')
    if (page.at !== 'rack') return
    const { kind } = page
    if (typed.current !== null) {
      onChange({ ...value, [kind]: addWeights(value[kind] ?? NO_WEIGHTS, [typed.current], kind) })
      typed.current = null
    }
    go({ at: 'home' }, 'left')
  }
  const reset = () => {
    typed.current = null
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
  const set = (next: typeof owned) => onChange({ ...value, [kind]: next })
  const headerLead = <BackButton onPress={back} testID={`${testID}-back`} />

  if (page.at === 'adjustable') {
    const keep = (range: AdjustableRange | undefined) => {
      set(setAdjustable(owned, range))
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
              onChange={set}
              unit={kind === 'kettlebell' ? unit : 'lb'}
              onAdjustable={() =>
                go({ at: 'adjustable', kind, range: owned.adjustable ?? USUAL_RANGE }, 'right')
              }
              onTyped={(lb) => (typed.current = lb)}
              testID={`${testID}-rack`}
            />
            <ActionButton
              label={isEmpty(owned) ? emptyLabel : 'Done'}
              onPress={back}
              testID={`${testID}-done`}
            />
          </YStack>
        </StepIn>
      ),
    },
  }
}
