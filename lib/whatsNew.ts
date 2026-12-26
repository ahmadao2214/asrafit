export interface WhatsNewEntry {
  /** Never changes, and never leaves the list: devices remember the newest one they opened. */
  id: string
  /** The day it reached athletes, as YYYY-MM-DD. */
  date: string
  title: string
  /** One line, in words an athlete would use. */
  line: string
}

/**
 * What an athlete would notice, newest first (#265). It ships in the app, so it
 * works offline and never names something this version doesn't have. Add an
 * entry in the pull request that makes the change (AGENTS.md, "What's new").
 */
export const WHATS_NEW: readonly WhatsNewEntry[] = [
  {
    id: 'reps-go-up',
    date: '2026-12-25',
    title: 'Keep going with the weights you have',
    line: 'At home, reps go up when your dumbbells can’t. After that you get a harder exercise.',
  },
  {
    id: 'weights-fit',
    date: '2026-12-25',
    title: 'Workouts that fit your weights',
    line: 'At home, exercises and reps now change to suit the dumbbells you have. Swap brings the original back.',
  },
  {
    id: 'home-weights',
    date: '2026-12-25',
    title: 'Your own dumbbells and kettlebells',
    line: 'Train at home? Pick the weights you have in Profile, under Training equipment. Your workouts suggest those.',
  },
  {
    id: 'change-a-started-workout',
    date: '2026-12-25',
    title: 'Change a workout as you go',
    line: 'Swap, add or remove exercises after you start. Open the exercise list and tap Edit.',
  },
  {
    id: 'make-a-workout-yours',
    date: '2026-12-25',
    title: 'Make a workout yours',
    line: 'Pick your minutes, and swap, add, remove or move exercises before you start.',
  },
  {
    id: 'exercise-pictures',
    date: '2026-12-25',
    title: 'See every exercise',
    line: 'Your warm-up and workout now show a picture beside each exercise.',
  },
  {
    id: 'steady-weights',
    date: '2026-12-25',
    title: 'Suggested weights hold steady',
    line: 'Do the sets as shown and a new phase no longer makes lifts like dumbbell bench and goblet squats lighter each time around.',
  },
  {
    id: 'history-toys',
    date: '2026-12-25',
    title: 'History waits with something to play with',
    line: 'Until your first finished workout, there’s a small scene for your sport. Pull it, tap it, see what happens.',
  },
  {
    id: 'free-weight-demos',
    date: '2026-12-25',
    title: 'Better demos for six more lifts',
    line: 'Push presses use a barbell and both arms. Kroc rows show the dumbbell, overhead carries the plate, and Nordic curls what holds your feet. Toes to bar now gets there.',
  },
  {
    id: 'band-and-pull-up-demos',
    date: '2026-12-25',
    title: 'See where the band goes',
    line: 'Demos for band rows, assisted pull-ups, band bird dogs and band-assisted Nordic curls now show how to set up the band. Weighted pull-ups show the dumbbell.',
  },
  {
    id: 'cable-band-demos',
    date: '2026-12-25',
    title: 'Real cables and bands in the demos',
    line: 'Woodchops, cable rows, face pulls and straight-arm pulldowns now show the machine and your grip.',
  },
  {
    id: 'streak-spark',
    date: '2026-12-24',
    title: 'Your first workout strikes a spark',
    line: 'Today’s move ends in one. Keep your first week and it becomes a fire.',
  },
  {
    id: 'pickles-and-sofa',
    date: '2026-12-24',
    title: 'General Fitness has its own moves',
    line: 'Workouts end with a stuck pickle jar. Your streak is a sofa that gets a seat every week.',
  },
  {
    id: 'coach-checked-weights',
    date: '2026-12-24',
    title: 'Better starting weights',
    line: 'A coach checked them: most presses start heavier, lunges lighter.',
  },
  {
    id: 'sled-demo-steps',
    date: '2026-12-24',
    title: 'A real sled in the sled demos',
    line: 'Push the poles and drive forward, or hold the strap and walk backward. The tank has wheels.',
  },
  {
    id: 'trap-bar-demo',
    date: '2026-12-24',
    title: 'A real trap bar in the demo',
    line: 'Trap Bar Deadlift now shows you inside the bar, hands at your sides, knees bent.',
  },
  {
    id: 'streak-hold',
    date: '2026-12-24',
    title: 'Hurt or away? Keep your streak',
    line: 'Turn on Hurt or away in Profile, and nothing is lost until you’re back.',
  },
  {
    id: 'train-your-position',
    date: '2026-12-24',
    title: 'Train for what you play',
    line: 'If your sport has positions, pick yours in Profile. Your workouts follow.',
  },
  {
    id: 'finish-drop-pour',
    date: '2026-12-24',
    title: 'New endings for big days',
    line: 'Lift more than ever or finish your week, and your workout ends bigger.',
  },
  {
    id: 'streak',
    date: '2026-12-24',
    title: 'Your streak is on fire',
    line: 'Train half your planned days and the week counts. Watch the fire grow on Today.',
  },
  {
    id: 'program-opens-on-week',
    date: '2026-12-24',
    title: 'Program opens on your week',
    line: 'See this week’s workouts at once, or switch to Month.',
  },
  {
    id: 'finish-fist-bump',
    date: '2026-12-23',
    title: 'Finish with a fist bump',
    line: 'Your last set now ends with a bump and a cloud of chalk.',
  },
  {
    id: 'suggested-weights',
    date: '2026-12-23',
    title: 'A starting weight for more lifts',
    line: 'Your maxes now suggest weights for lifts like dumbbell bench and lunges.',
  },
  {
    id: 'program-month-done',
    date: '2026-12-23',
    title: 'Tap a day you crossed off',
    line: 'Program’s month shows the workout you did, and opens it.',
  },
  {
    id: 'history-progress',
    date: '2026-12-23',
    title: 'See your lifts climb',
    line: 'History shows every week you trained and the lifts you choose.',
  },
  {
    id: 'muscle-glow',
    date: '2026-12-23',
    title: 'See when each muscle works',
    line: 'In the demos, muscles glow as they work and fade as they rest.',
  },
  {
    id: 'send-feedback-flag',
    date: '2026-12-23',
    title: 'Send feedback from any workout',
    line: 'Tap the flag at the top to report a bug or share an idea.',
  },
  {
    id: 'move-any-workout',
    date: '2026-12-23',
    title: 'Move a workout to any day',
    line: 'In Program, hold it, then drag it to its new day.',
  },
  {
    id: 'training-days',
    date: '2026-12-22',
    title: 'Change your training days',
    line: 'Pick the days that suit you. Your workouts move to fit.',
  },
  {
    id: 'experience-level',
    date: '2026-12-22',
    title: 'Fix your experience level',
    line: 'Picked the wrong one at the start? Change it from Profile.',
  },
  {
    id: 'appearance',
    date: '2026-12-22',
    title: 'Whiteboard or Chalkboard',
    line: 'Keep the app light or dark from App settings.',
  },
  {
    id: 'history-calendar',
    date: '2026-12-21',
    title: 'History is a calendar',
    line: 'See the days you trained, crossed off.',
  },
  {
    id: 'female-athlete',
    date: '2026-12-19',
    title: 'A female athlete in your demos',
    line: 'Choose Female in Profile to see her do your exercises.',
  },
  {
    id: 'equipment-choice',
    date: '2026-12-18',
    title: 'Train with what you have',
    line: 'Choose Gym, Home or Bodyweight before you start a workout.',
  },
]

export interface WhatsNewDay {
  date: string
  label: string
  entries: WhatsNewEntry[]
}

/** `Dec 22`, with the year once it isn't this one. */
function dayLabel(date: string, today: Date): string {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(year === today.getFullYear() ? null : { year: 'numeric' }),
  })
}

/** The list by day, in the order it is written. */
export function whatsNewDays(
  today: Date,
  entries: readonly WhatsNewEntry[] = WHATS_NEW
): WhatsNewDay[] {
  const days: WhatsNewDay[] = []
  for (const entry of entries) {
    const last = days.at(-1)
    if (last?.date === entry.date) last.entries.push(entry)
    else days.push({ date: entry.date, label: dayLabel(entry.date, today), entries: [entry] })
  }
  return days
}

export const WHATS_NEW_KEY = 'whats-new'

/** Synchronous, so the row never draws a dot and then takes it away. */
export interface WhatsNewStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/**
 * Whether the newest change is one this device hasn't opened. A device with
 * nothing stored is a new athlete, or one whose app just gained the list: it
 * starts from the newest, with no dot. An id that isn't in the list is from a
 * later version that was rolled back: no dot, and it stays stored for when that
 * version returns. Storage that fails costs only the dot: none when it can't be
 * read, and one that may come back when it can't be written.
 */
export function createWhatsNewStore(
  storage: WhatsNewStorage,
  ids: readonly string[] = WHATS_NEW.map(({ id }) => id)
) {
  const [newest] = ids
  const keep = () => {
    try {
      storage.setItem(WHATS_NEW_KEY, newest)
    } catch {
      // The dot may come back
    }
  }
  const load = (): boolean => {
    try {
      const opened = storage.getItem(WHATS_NEW_KEY)
      if (opened !== null) return ids.indexOf(opened) > 0
    } catch {
      return false
    }
    keep()
    return false
  }
  let unopened = load()
  const listeners = new Set<() => void>()

  return {
    hasNew: (): boolean => unopened,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    open(): void {
      if (!unopened) return
      unopened = false
      keep()
      for (const listener of listeners) listener()
    },
  }
}
