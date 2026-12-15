/**
 * Type scale for the athlete app (design audit F08), in points.
 * The role components in components/system/Typography.tsx read these values.
 */
export const TYPE_SCALE = {
  display: { size: 28, lineHeight: 34 },
  title: { size: 24, lineHeight: 30 },
  section: { size: 18, lineHeight: 24 },
  body: { size: 16, lineHeight: 24 },
  supporting: { size: 14, lineHeight: 20 },
  caption: { size: 12, lineHeight: 16 },
} as const

/** The smallest text size allowed in the athlete app. */
export const MIN_FONT_SIZE = TYPE_SCALE.caption.size

/**
 * How far each role grows with the phone's text size (`maxFontSizeMultiplier`,
 * DESIGN.md "Text size"). Text follows the athlete's setting up to these
 * multiples and stops there, so a word never has to break mid-word to fit its
 * line on a 375pt phone. Running text grows the most, since it carries the
 * meaning; a heading is already large; a title, an uppercase label and a tab
 * label sit in a fixed row and stop sooner.
 *
 * What that means against iOS's sizes (React Native's multipliers): the
 * standard sizes run to 1.35 (xL 1.12, xxL 1.24, xxxL 1.35) and the
 * accessibility sizes from 1.79 to 3.57. Running text, headings and controls
 * follow every standard size in full. Display and overlines stop just short
 * of the largest standard size, and tab labels at the second largest. No role
 * follows the accessibility sizes: the largest any text gets is 1.5 times
 * (1.6 on the workout's numbers). That is a deliberate limit, not full
 * Dynamic Type support.
 */
export const MAX_FONT_SCALE = {
  /** Body, Supporting, Caption, and text inputs. */
  running: 1.5,
  /** Title and SectionTitle (and a sheet's title). */
  heading: 1.35,
  /** Button and text-action labels: short, in a row of fixed height. */
  control: 1.35,
  /** Display, the one screen title. 28pt already. */
  display: 1.25,
  /** Overline / LabelCaption: uppercase, tracked, often beside a value. */
  overline: 1.25,
  /** Tab bar labels: four across, under an icon. */
  tab: 1.15,
  /**
   * The numbers the athlete reads mid-set (Execute's reps and load) and the
   * Today board's workout name: the one thing on that screen, read at arm's
   * length. The largest scale at which "Bodyweight" and "Conditioning" still
   * fit their line on a 375pt phone.
   */
  instrument: 1.6,
} as const

export type MaxFontScaleRole = keyof typeof MAX_FONT_SCALE
