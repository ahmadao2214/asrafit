// Today lab: three directions for the Today screen, behind a dev-only picker
// (app/(athlete)/today-lab.tsx). Design exploration; the shipping Today does
// not import this folder. Decision write-up: docs/design/today-directions.md.
export { LAB_FIXTURES, LAB_LONG_NAME, LAB_NOW } from './fixtures'
export { PlayToday } from './PlayToday'
export { PosterToday } from './PosterToday'
export { ScoreboardToday } from './ScoreboardToday'
export { TODAY_DIRECTIONS, TodayDirectionView, TodayLab, type TodayDirection, type TodayLabProps } from './TodayLab'
export type { TodayDirectionProps, TodayLabActions } from './parts'
