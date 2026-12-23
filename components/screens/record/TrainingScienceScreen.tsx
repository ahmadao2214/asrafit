import React, { useRef, useState } from 'react'
import { View, type ScrollView } from 'react-native'
import { XStack, YStack } from 'tamagui'
import { APP_NAME } from '../../../lib/appName'
import {
  FIRST_YEAR_PRIMARY_PERCENT,
  primaryLiftLoadRange,
  YOUTH_START_PRIMARY_PERCENT,
} from '../../../lib/intensityScaling'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { Body, Caption, SectionTitle, Supporting, SurfaceCard } from '../../system'
import { RecordGroup, RecordRow } from './RecordRow'
import { RecordShell } from './RecordShell'

/** "65%", or "70–75%" for a range: the load main lifts get in a phase. */
export function phaseLoadLabel(phase: 'GPP' | 'SPP' | 'SSP'): string {
  const { min, max } = primaryLiftLoadRange(phase)
  const pct = (value: number) => Math.round(value * 100)
  return min === max ? `${pct(min)}%` : `${pct(min)}–${pct(max)}%`
}

/**
 * What first-year athletes lift where it is not the phase's load: 65% in Train
 * and Sharpen at any age, and 60% in Build at 14–17.
 */
export function firstYearLoadNote(phase: 'GPP' | 'SPP' | 'SSP'): string {
  const pct = (share: number) => `${Math.round(share * 100)}%`
  return phase === 'GPP'
    ? `First year, ages 14–17: ${pct(YOUTH_START_PRIMARY_PERCENT)}`
    : `First year: ${pct(FIRST_YEAR_PRIMARY_PERCENT)}`
}

/**
 * The three phases, as words. Load is what main lifts get after the first
 * year (the scaler's own numbers, so it can't drift); first-year athletes
 * stay at 65%, or start at 60% at ages 14–17. No fill.
 */
export const PHASES = [
  {
    word: 'Build',
    body: 'Movement quality, work capacity and athletic durability. This builds the engine everything else runs on.',
    specs: [
      { label: 'Load', value: phaseLoadLabel('GPP'), note: firstYearLoadNote('GPP') },
      { label: 'Reps', value: 'Higher' },
      { label: 'Tempo', value: 'Controlled' },
    ],
  },
  {
    word: 'Train',
    body: 'Turns that base into the strength, speed and power your sport asks for.',
    specs: [
      { label: 'Load', value: phaseLoadLabel('SPP'), note: firstYearLoadNote('SPP') },
      { label: 'Focus', value: 'Sport moves' },
      { label: 'Tempo', value: 'Faster' },
    ],
  },
  {
    word: 'Sharpen',
    body: 'Competition readiness: lower volume and higher intensity, keeping what you built.',
    specs: [
      { label: 'Load', value: phaseLoadLabel('SSP'), note: firstYearLoadNote('SSP') },
      { label: 'Volume', value: 'Lower' },
      { label: 'Tempo', value: 'Explosive' },
    ],
  },
] as const
export type PhaseWord = (typeof PHASES)[number]['word']

export type SectionId = 'numbers' | 'intensity' | 'category' | 'factors' | 'rest'

/**
 * Where a Profile link lands: a section, or `experience`, the Training
 * experience part of Your profile factors (it opens that section and lands on
 * the part, past the Age explanation).
 */
export type ScienceLink = SectionId | 'experience'

/** Where the page scrolls for a link: the target's top in the page, less a 16pt margin. */
export function scrollTarget(anchorY: number, targetY: number): number {
  return Math.max(0, anchorY + targetY - 16)
}

/** Whether a route param names a link target, so a link can open it. */
export function isScienceLink(value: unknown): value is ScienceLink {
  return value === 'experience' || SECTIONS.some((section) => section.id === value)
}

/** The section a link opens. */
export function linkSection(link: ScienceLink): SectionId {
  return link === 'experience' ? 'factors' : link
}

/** Why the category matters. Profile's Category explanation says the same. */
export const CATEGORY_WHY =
  'Athletes in different sports have different training needs. Your category determines the balance of volume, intensity, rest periods, and movement types in your program.'

/** Why experience matters. Profile's Experience explanation says the same. */
export const EXPERIENCE_WHY =
  'Your years of training experience determine where you start inside the prescribed ranges. More experienced athletes can handle higher volumes and intensities from the start.'

const SECTIONS: readonly { id: SectionId; label: string }[] = [
  { id: 'numbers', label: 'Understanding your numbers' },
  { id: 'intensity', label: 'Training intensity' },
  { id: 'category', label: 'Your sport category' },
  { id: 'factors', label: 'Your profile factors' },
  { id: 'rest', label: 'Rest periods' },
]

export interface TrainingScienceScreenProps {
  sport: Sport | string
  scheme: Scheme
  /** Marks this phase Current. Null before the athlete has a program. */
  currentPhase?: PhaseWord | null
  /** Basketball’s shipped category. Other sports can pass their own. Null leaves the section off. */
  categoryName?: string | null
  categoryEmphasis?: string
  categoryDescription?: string
  /**
   * Opens this section on arrival (a link from a Profile row) and scrolls it
   * into view. Read on mount: the route remounts the screen on each arrival.
   */
  initialSection?: ScienceLink | null
  onOpenNumbers?: () => void
  onBack?: () => void
  testID?: string
}

function Specs({
  specs,
  testID,
}: {
  specs: readonly { label: string; value: string; note?: string | null }[]
  testID: string
}) {
  // A note takes its own line: inside its column it would squeeze the others
  const noted = specs.filter((spec) => spec.note)
  return (
    <YStack gap="$1" pt="$1">
      <XStack gap="$2">
        {specs.map((spec) => (
          <YStack
            key={spec.label}
            flex={1}
            gap="$1"
            testID={`${testID}-spec-${spec.label.toLowerCase()}`}
          >
            <Caption fontWeight="600">{spec.label}</Caption>
            <Body fontWeight="700" numeric={spec.label === 'Load'}>
              {spec.value}
            </Body>
          </YStack>
        ))}
      </XStack>
      {noted.map((spec) => (
        <Caption
          key={spec.label}
          numeric
          testID={`${testID}-spec-${spec.label.toLowerCase()}-note`}
        >
          {spec.note}
        </Caption>
      ))}
    </YStack>
  )
}

/**
 * Training Science, in the arrangement the app already ships. The three phases
 * are open. The other sections open in place. Phases have no fill. No play.
 */
export function TrainingScienceScreen({
  sport,
  scheme,
  currentPhase = 'Build',
  categoryName = 'Power',
  categoryEmphasis = 'Explosive Movements & Athleticism',
  categoryDescription = 'Your program emphasizes explosive power and vertical athleticism. Balanced strength and plyometric training develops the quick, powerful movements your sport requires.',
  initialSection = null,
  onOpenNumbers,
  onBack,
  testID = 'training-science',
}: TrainingScienceScreenProps) {
  // Understanding your numbers replaces this screen, so a link never opens it here
  const linkedSection = initialSection ? linkSection(initialSection) : null
  const linked =
    linkedSection === 'numbers' || (linkedSection === 'category' && !categoryName)
      ? null
      : initialSection
  const [open, setOpen] = useState<SectionId | null>(linked ? linkSection(linked) : null)
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null)
  // The sections sit under the three phase cards, below the first screen, so
  // the linked explanation is scrolled to once: the anchor's offset in the
  // page plus the target's offset inside the anchor, which reaches past the
  // rows and any explanation above it (Age, above Training experience)
  const anchorRef = useRef<React.ComponentRef<typeof View>>(null)
  const targetRef = useRef<React.ComponentRef<typeof View>>(null)
  const anchorY = useRef<number | null>(null)
  const scrollPending = useRef(linked !== null)
  const scrollToLink = () => {
    const anchor = anchorRef.current
    const target = targetRef.current
    if (!scrollPending.current || anchorY.current === null || !anchor || !target) return
    scrollPending.current = false
    const top = anchorY.current
    target.measureLayout(
      anchor,
      (_x, y) => scrollRef.current?.scrollTo({ y: scrollTarget(top, y), animated: false }),
      () => {}
    )
  }
  const toggle = (id: SectionId) => {
    const opening = open !== id
    setOpen(opening ? id : null)
    if (id === 'numbers' && opening) onOpenNumbers?.()
  }
  const sections = categoryName ? SECTIONS : SECTIONS.filter((section) => section.id !== 'category')

  return (
    <RecordShell
      sport={sport}
      scheme={scheme}
      title="Training Science"
      onBack={onBack}
      scrollRef={scrollRef}
      pinTopRow={linked !== null}
      testID={testID}
    >
      <Body>
        Your training is built on sports science principles, personalized for your sport, age, and
        experience level.
      </Body>

      <YStack gap="$2" testID={`${testID}-phases`}>
        <SectionTitle>The three phases</SectionTitle>
        <Supporting>
          Your program follows a proven periodization model with three distinct training phases,
          each building on the last.
        </Supporting>
        {PHASES.map((phase) => {
          const isCurrent = phase.word === currentPhase
          const phaseId = phase.word.toLowerCase()
          return (
            <SurfaceCard
              key={phase.word}
              sport={sport}
              scheme={scheme}
              testID={`${testID}-phase-${phaseId}`}
            >
              <YStack gap="$2">
                <XStack items="center" justify="space-between" gap="$3">
                  <SectionTitle testID={`${testID}-phase-${phaseId}-title`}>
                    {phase.word}
                  </SectionTitle>
                  {isCurrent ? (
                    <Supporting color="marker" opacity={1} testID={`${testID}-current`}>
                      Current
                    </Supporting>
                  ) : null}
                </XStack>
                <Body>{phase.body}</Body>
                <Specs specs={phase.specs} testID={`${testID}-phase-${phaseId}`} />
              </YStack>
            </SurfaceCard>
          )
        })}
      </YStack>

      <View
        ref={anchorRef}
        collapsable={false}
        onLayout={(event) => {
          anchorY.current = event.nativeEvent.layout.y
          scrollToLink()
        }}
        testID={`${testID}-sections-anchor`}
      >
        <RecordGroup sport={sport} scheme={scheme} testID={`${testID}-sections`}>
          {sections.map((section) => {
            const expanded = open === section.id
            // A section link lands on its row, so the athlete sees the heading
            // the explanation sits under; `experience` lands inside the body
            const target = linked === section.id
            const Wrap = target ? View : React.Fragment
            const wrapProps = target
              ? {
                  ref: targetRef,
                  collapsable: false,
                  onLayout: scrollToLink,
                  testID: `${testID}-link-target`,
                }
              : {}
            return (
              <Wrap key={section.id} {...wrapProps}>
                <RecordRow
                  label={section.label}
                  expanded={expanded}
                  onPress={() => toggle(section.id)}
                  testID={`${testID}-${section.id}-row`}
                />
                {expanded ? (
                  <YStack px="$4" py="$3" gap="$3" testID={`${testID}-${section.id}-body`}>
                    <SectionBody
                      id={section.id}
                      categoryName={categoryName ?? ''}
                      categoryEmphasis={categoryEmphasis}
                      categoryDescription={categoryDescription}
                      experienceRef={linked === 'experience' ? targetRef : undefined}
                      onExperienceLayout={linked === 'experience' ? scrollToLink : undefined}
                      testID={testID}
                    />
                  </YStack>
                ) : null}
              </Wrap>
            )
          })}
        </RecordGroup>
      </View>

      <Supporting testID={`${testID}-footnote`}>
        {APP_NAME} provides general athletic strength and conditioning guidance and is not medical
        advice or physical therapy.
      </Supporting>
    </RecordShell>
  )
}

function SectionBody({
  id,
  categoryName,
  categoryEmphasis,
  categoryDescription,
  experienceRef,
  onExperienceLayout,
  testID,
}: {
  id: SectionId
  categoryName: string
  categoryEmphasis: string
  categoryDescription: string
  /** Set when a link lands on Training experience. */
  experienceRef?: React.Ref<React.ComponentRef<typeof View>>
  onExperienceLayout?: () => void
  testID: string
}) {
  if (id === 'numbers') {
    return (
      <YStack gap="$3">
        <YStack gap="$1">
          <SectionTitle>What is 1RM?</SectionTitle>
          <Body>
            Your One Rep Max (1RM) is the maximum weight you can lift for a single repetition. Even
            if you never test it directly, we estimate it from your workout history.
          </Body>
          <Body>
            Why it matters: all your training weights are calculated as a percentage of your 1RM.
            When you see “75% intensity,” that means 75% of your estimated max.
          </Body>
        </YStack>
        <YStack gap="$1">
          <SectionTitle>Reading your prescription</SectionTitle>
          <Body>Each exercise shows a prescription like this, which means:</Body>
          <Body numeric testID="training-science-numbers-body-prescription">
            4 × 8 @ 135 lb
          </Body>
          <Body>4 is the sets. 8 is the reps. 135 lb is the target weight.</Body>
        </YStack>
        <YStack gap="$1">
          <SectionTitle>Tempo notation (2-1-2)</SectionTitle>
          <Body>Tempo controls how fast you move the weight. The three numbers are seconds:</Body>
          <Body>2 is the lowering. 1 is the pause. 2 is the lift.</Body>
          <Body>Early phases stay controlled. Later phases turn the tempo explosive.</Body>
        </YStack>
      </YStack>
    )
  }

  if (id === 'intensity') {
    return (
      <YStack gap="$3">
        <Body testID="training-science-intensity-weeks">
          Most blocks start with fewer sets and add more each week or two.
        </Body>
        <YStack gap="$1">
          <SectionTitle>Recovery week</SectionTitle>
          <Body testID="training-science-intensity-recovery">
            The last week of each block is your recovery week. You do fewer sets. Weight, reps and
            effort stay the same.
          </Body>
        </YStack>
        <YStack gap="$1">
          <SectionTitle>RPE: Rate of Perceived Exertion</SectionTitle>
          <Body>
            RPE is a 1–10 scale for how hard a set felt. It helps you adjust in real time because
            your strength varies day to day.
          </Body>
          <Body>RPE 5–6: moderate effort, 4–5 reps left.</Body>
          <Body>RPE 7–8: hard effort, 2–3 reps left.</Body>
          <Body>RPE 9–10: maximum effort, 0–1 reps left.</Body>
        </YStack>
      </YStack>
    )
  }

  if (id === 'category') {
    return (
      <YStack gap="$2">
        <SectionTitle testID="training-science-category-name">{categoryName}</SectionTitle>
        <Supporting>{`Emphasis: ${categoryEmphasis}`}</Supporting>
        <Body>{categoryDescription}</Body>
        <Body>{CATEGORY_WHY}</Body>
      </YStack>
    )
  }

  if (id === 'factors') {
    return (
      <YStack gap="$3">
        <Body>Beyond your sport, two factors fine-tune your training prescription.</Body>
        <YStack gap="$1">
          <SectionTitle>Age</SectionTitle>
          <Body>
            Younger athletes have modified intensity caps and rep ranges. As athletes mature, they
            can handle higher intensities and volumes.
          </Body>
        </YStack>
        <View
          ref={experienceRef}
          collapsable={false}
          onLayout={onExperienceLayout}
          testID={experienceRef ? `${testID}-link-target` : `${testID}-factors-experience`}
        >
          <YStack gap="$1">
            <SectionTitle>Training experience</SectionTitle>
            <Body>{EXPERIENCE_WHY}</Body>
          </YStack>
        </View>
      </YStack>
    )
  }

  return (
    <YStack gap="$2">
      <Body>Rest periods target a specific energy system and a specific adaptation.</Body>
      <Body>
        Main barbell lifts, jumps, throws, sprints and Nordic curls rest at least 2 minutes in every
        phase, so each set is done at full quality.
      </Body>
      <Body>
        Everything else rests 30 seconds to 2 minutes, depending on your sport and phase. Shorter
        rest builds work capacity.
      </Body>
    </YStack>
  )
}
