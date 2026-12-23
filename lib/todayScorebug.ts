// The phase words, and the season readout `todaySeason` builds (lib/sportScreen.ts).

export type PhaseName = 'Build' | 'Train' | 'Sharpen'

export type TodaySeason =
  | { kind: 'dated'; daysToGame: number }
  | { kind: 'open'; done: number; total: number }
  | { kind: 'in-season' }
