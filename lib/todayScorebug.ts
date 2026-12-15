// The phase is words, and the third scorebug cell follows the season.

export type PhaseName = 'Build' | 'Train' | 'Sharpen'

export type TodaySeason =
  | { kind: 'dated'; daysToGame: number }
  | { kind: 'open'; done: number; total: number }
  | { kind: 'in-season' }
