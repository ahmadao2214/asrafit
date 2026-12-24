import React, { useState } from 'react'
import { Pressable, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ChevronDown } from '@tamagui/lucide-icons'
import { XStack } from 'tamagui'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { ReplayExcludedSurface } from '../../ReplayExcludedSurface'
import {
  Body,
  MUTED_OPACITY,
  SystemSheet,
  TextAction,
  hexWithAlpha,
  useFontScale,
  useSystemRoles,
} from '../../system'
import { ChoicePressable, PRESSED_OPACITY } from './FirstRunChoice'

const MONTHS = Array.from({ length: 12 }, (_, m) => ({
  value: String(m + 1),
  label: new Date(2024, m, 1).toLocaleDateString('en-US', { month: 'long' }),
}))

/** Years offered, back from this one. No age is left out, so the list hints at none. */
export const BIRTH_YEAR_SPAN = 120

const OPTION_HEIGHT = 52
const GAP = 8
/** A sheet's handle and title row. */
const SHEET_TOP = 80

export interface BirthFieldsProps {
  sport: Sport | string
  scheme: Scheme
  /** '1'–'12', or '' before a pick. */
  month: string
  /** Four digits, or ''. */
  year: string
  onChangeMonth: (month: string) => void
  onChangeYear: (year: string) => void
}

/**
 * Birth month and year, each picked from its own sheet. Neither starts on an
 * answer. The sheets draw outside the First Run's own replay cover, so their
 * lists carry one.
 */
export function BirthFields({
  sport,
  scheme,
  month,
  year,
  onChangeMonth,
  onChangeYear,
}: BirthFieldsProps) {
  const roles = useSystemRoles()
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const [open, setOpen] = useState<'month' | 'year' | null>(null)
  // "September" needs this much room, three across.
  const columns = width / useFontScale() < 330 ? 2 : 3
  const rows = Math.ceil(MONTHS.length / columns)
  const monthSheet = SHEET_TOP + rows * (OPTION_HEIGHT + GAP) + insets.bottom + 16
  const muted = String(hexWithAlpha(roles.words, MUTED_OPACITY))
  const pen = String(roles.marker)
  const thisYear = new Date().getFullYear()

  const sheet = (which: 'month' | 'year') => ({
    open: open === which,
    onOpenChange: (next: boolean) => setOpen(next ? which : null),
    sport,
    scheme,
    title: `Birth ${which}`,
    testID: `birth-${which}-sheet`,
    headerAction: (
      <TextAction
        label="Cancel"
        onPress={() => setOpen(null)}
        sport={sport}
        scheme={scheme}
        testID={`birth-${which}-cancel`}
      />
    ),
  })
  const pick = (onChange: (value: string) => void, value: string) => () => {
    setOpen(null)
    onChange(value)
  }

  const field = (which: 'month' | 'year', label: string, value: string | undefined) => (
    <ChoicePressable
      testID={`birth-${which}-field`}
      role="button"
      accessibilityRole="button"
      accessibilityLabel={`Birth ${which}, ${value ?? 'not answered'}`}
      onPress={() => setOpen(which)}
      style={{
        flex: 1,
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        borderWidth: 1,
        borderColor: muted,
        borderRadius: RADIUS_ROLES.control,
        backgroundColor: String(roles.instrumentBackground),
      }}
    >
      <Body
        numeric
        fontWeight="600"
        shrink={1}
        opacity={value ? 1 : MUTED_OPACITY}
        numberOfLines={1}
        adjustsFontSizeToFit
        testID={`birth-${which}-value`}
      >
        {value ?? label}
      </Body>
      <ChevronDown size={20} color={roles.words} opacity={MUTED_OPACITY} />
    </ChoicePressable>
  )

  return (
    <>
      <XStack gap="$3">
        {field('month', 'Month', MONTHS.find(({ value }) => value === month)?.label)}
        {field('year', 'Year', year || undefined)}
      </XStack>

      <SystemSheet
        {...sheet('month')}
        snapPoints={[Math.min(90, Math.ceil((monthSheet / height) * 100))]}
      >
        <ReplayExcludedSurface style={{ width: '100%' }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
            {MONTHS.map(({ value, label }) => {
              const selected = value === month
              return (
                <ChoicePressable
                  key={value}
                  testID={`birth-month-${value}`}
                  role="button"
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ selected }}
                  aria-pressed={selected}
                  onPress={pick(onChangeMonth, value)}
                  style={{
                    flexGrow: 1,
                    flexBasis: columns === 3 ? '30%' : '45%',
                    minHeight: OPTION_HEIGHT,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: RADIUS_ROLES.control,
                    borderWidth: selected ? 2 : 1,
                    borderColor: selected ? pen : muted,
                  }}
                >
                  <Body
                    fontWeight={selected ? '700' : '500'}
                    color={selected ? 'marker' : 'words'}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {label}
                  </Body>
                </ChoicePressable>
              )
            })}
          </View>
        </ReplayExcludedSurface>
      </SystemSheet>

      <SystemSheet {...sheet('year')} snapPoints={[80]}>
        <ReplayExcludedSurface style={{ width: '100%' }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
            {Array.from({ length: BIRTH_YEAR_SPAN + 1 }, (_, i) => String(thisYear - i)).map(
              (value) => {
                const selected = value === year
                return (
                  // A plain press: a hundred animated ones would slow the sheet down.
                  <Pressable
                    key={value}
                    testID={`birth-year-${value}`}
                    role="button"
                    accessibilityRole="button"
                    accessibilityLabel={value}
                    accessibilityState={{ selected }}
                    aria-pressed={selected}
                    onPress={pick(onChangeYear, value)}
                    style={({ pressed }) => ({
                      flexGrow: 1,
                      flexBasis: columns === 3 ? '22%' : '30%',
                      minHeight: OPTION_HEIGHT,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: RADIUS_ROLES.control,
                      borderWidth: selected ? 2 : 1,
                      borderColor: selected ? pen : muted,
                      opacity: pressed ? PRESSED_OPACITY : 1,
                    })}
                  >
                    <Body
                      numeric
                      fontWeight={selected ? '700' : '500'}
                      color={selected ? 'marker' : 'words'}
                    >
                      {value}
                    </Body>
                  </Pressable>
                )
              }
            )}
          </View>
        </ReplayExcludedSurface>
      </SystemSheet>
    </>
  )
}
