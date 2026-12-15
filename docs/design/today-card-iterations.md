# Today card: three ways to preview the workout

2026-11-29. Design iterations only. Nothing here is built. `TodayScreen.tsx` is unchanged.

## The problem

The founder said the workout preview on Today feels disjointed. The card shows two lifts in Body with their prescription, then one Caption line with the rest, then "+3 more".

What the card does today (`components/screens/training/TodayScreen.tsx`, `WorkoutCard`):

```
Upper Body A - Foundation                    >
Week 1 of 4
▬ ▭ ▭ ▭
28        5
min       exercises
───────────────────────────────────────────────
Push-Up                               2 × 12-14
Elevated Inverted Row                 2 × 12-14
+3 more · Dumbbell Shoulder Press, Plank, Hip Flexor Stretch
[            Start Workout            ]
```

Why it reads as two parts:

1. Two type sizes for things of equal standing. Push-Up is in Body (16) and Dumbbell Shoulder Press is in Caption (12), but the program does not rank them. `PREVIEW_LIFTS = 2` is a fixed cut, not a judgement about importance.
2. Two shapes. The first two lifts are a column with a number on the right. The rest are a sentence with no numbers.
3. The count appears twice. "5 exercises" in the stats and "+3 more" under the list say the same thing in two places.
4. `LiftLine.shortName` is `name` (`lib/trainingScreens.ts:391`), so the Caption line is full names at 12pt. It wraps, and the smallest type on the card is also the longest line.

### What a real day contains

These are from `generateTemplate` in `convex/generateTemplates.ts`, counting the lines Today lists (everything except warm-up). Across the 252 generated week-1 days:

| Lines on the card | Days |
|---|---|
| 4 | 12 |
| 5 | 96 |
| 6 | 24 |
| 7 | 100 |
| 8 | 20 |

So the current card almost always says "+2 more" to "+6 more". The generator never makes a day with fewer than 4 lines. A 2-lift day can only come from a custom or future short template. It is drawn below because the brief asks for it, and because a design should not break when it happens.

The days used in the mock-ups:

- **5 lines, the founder's day.** Upper Body A - Foundation (GPP, Novice, week 1), 28 min: Push-Up 2 × 12-14, Elevated Inverted Row 2 × 12-14, Dumbbell Shoulder Press 2 × 12-14, Plank 2 × 30s, Hip Flexor Stretch 1 × 30s each side.
- **8 lines, the longest real day.** Upper Body A - Peak (GPP, Advanced, week 3), 52 min: Dumbbell Bench Press 5 × 8-10, Feet-Elevated Inverted Row 4 × 8-10, Overhead Press 5 × 8-10, Weighted Pull-Up 4 × 8-10, Incline Dumbbell Press 4 × 8-10, Pallof Press March 4 × 10, Hanging Leg Raise 4 × 10, Hip Flexor Stretch 1 × 30s each side.
- **2 lines, hypothetical.** Push-Up 2 × 12-14, Elevated Inverted Row 2 × 12-14. No minutes are invented for it.

### Rules every option keeps (DESIGN.md)

- Lift names and numbers are the words colour. Prescriptions are tabular (`numeric`).
- `marker` is not used on the card. No lift, phase, or status gets a colour. Done stays the word Done.
- No phase fill. The week segments stay decorative, as now.
- One filled button: Start Workout (View Workout when done). Anything else is text in the words, or the existing row chevron.
- Type is from `TYPE_SCALE` only. Caption is never below 12.

Heights below are estimates from `TYPE_SCALE` leading and the card's current `$3` gaps. They are not measured on a device.

---

## Option A: The Whole List

Every lift gets the same row. No cut, no "+N more", no second size.

### What the card shows

The title row, the week, the segments, the minutes, then one column: every lift in Body, its prescription on the right in Body `numeric`. Then Start Workout.

### What it removes

- The Caption line and "+N more".
- `PREVIEW_LIFTS`.
- The "exercises" stat. The list counts itself. Minutes stay.

### 2-lift day

```
Upper Body A - Foundation                    >
Week 1 of 4
▬ ▭ ▭ ▭
───────────────────────────────────────────────
Push-Up                               2 × 12-14
Elevated Inverted Row                 2 × 12-14
[            Start Workout            ]
```

(No minutes are shown here because none exist for this hypothetical day. A real day would show "28 min" above the divider.)

### 8-lift day

```
Upper Body A - Peak                          >
Week 3 of 4
▬ ▬ ▬ ▭
52
min
───────────────────────────────────────────────
Dumbbell Bench Press                   5 × 8-10
Feet-Elevated Inverted Row             4 × 8-10
Overhead Press                         5 × 8-10
Weighted Pull-Up                       4 × 8-10
Incline Dumbbell Press                 4 × 8-10
Pallof Press March                       4 × 10
Hanging Leg Raise                        4 × 10
Hip Flexor Stretch               1 × 30s each side
[            Start Workout            ]
```

The list is about 230pt on its own. The card grows to about 460pt.

### The failure

A long day on a small phone. On an iPhone SE (667pt, tab bar included) the header and an 8-line card put Start Workout below the fold, so the one action on the screen needs a scroll. Up next is pushed off the screen on every phone. Today also starts to repeat the workout screen line for line. Large Dynamic Type makes both worse: "Feet-Elevated Inverted Row" and "1 × 30s each side" no longer fit on one row.

Choose A only if athletes read Today as their plan for the session and phones are mostly large.

---

## Option B: The Run of Names

Every lift, one size, no numbers. The names run as one wrapped line, separated by " · ". The prescriptions live one tap away, in the workout.

### What the card shows

The title row, the week, the segments, the stats as now (minutes and exercises). Under the divider, one block of Body text: every lift name in order. Then Start Workout.

A name never breaks across lines. In code that would be each name as its own `Text` in a wrapping `XStack`, with the " · " kept with the name before it. Screen readers get one sentence: "Push-Up, Elevated Inverted Row, Dumbbell Shoulder Press, Plank, Hip Flexor Stretch."

### What it removes

- The prescription column on Today.
- The Caption line, "+N more", and `PREVIEW_LIFTS`.
- The second shape. There is no column above a sentence. There is only the sentence.

The "exercises" stat stays, because a run of eight names is hard to count at a glance.

### 2-lift day

```
Upper Body A - Foundation                    >
Week 1 of 4
▬ ▭ ▭ ▭
2
exercises
───────────────────────────────────────────────
Push-Up · Elevated Inverted Row
[            Start Workout            ]
```

### 8-lift day

```
Upper Body A - Peak                          >
Week 3 of 4
▬ ▬ ▬ ▭
52        8
min       exercises
───────────────────────────────────────────────
Dumbbell Bench Press · Feet-Elevated Inverted
Row · Overhead Press · Weighted Pull-Up ·
Incline Dumbbell Press · Pallof Press March ·
Hanging Leg Raise · Hip Flexor Stretch
[            Start Workout            ]
```

(Drawn as plain text wraps. Built, "Feet-Elevated Inverted Row" stays whole and moves to the next line.)

About 4 to 5 lines of Body, about 110pt. The card stays under about 340pt, and Start Workout stays above the fold on an iPhone SE.

### The failure

The athlete who needs the numbers before they start. On a heavy day (Advanced, Overhead Press 5 × 8-10) the sets decide how long they hold the rack and which plates to load. Option B makes them open the workout to see that. Two more weaker cases: at the largest Dynamic Type sizes the run becomes a paragraph that is slower to scan than a column, and a lift in the middle of the run is harder to find than a lift in a list.

Choose B if Today's job is "what kind of day is this, and go", and the workout screen is where the athlete reads the numbers.

---

## Option C: No List

The card stops previewing lifts. It names the workout, says how long and how many, and offers the one button. The lifts are one tap away on the row that already opens the workout.

### What the card shows

The title row with its chevron, the week, the segments, the minutes and exercises stats, and Start Workout. Nothing else.

### What it removes

- The divider, the lift rows, the Caption line, "+N more", and `PREVIEW_LIFTS`.
- Every lift name on Today.

### 2-lift day

```
Upper Body A - Foundation                    >
Week 1 of 4
▬ ▭ ▭ ▭
2
exercises
[            Start Workout            ]
```

### 8-lift day

```
Upper Body A - Peak                          >
Week 3 of 4
▬ ▬ ▬ ▭
52        8
min       exercises
[            Start Workout            ]
```

The two days are the same height. Only the numbers change. The card is about 220pt, and Up next is always on the first screen.

### The failure

A workout name that does not say what the session is. "Upper Body A - Foundation" and "Upper Body B - Foundation" are different sessions (push emphasis and pull emphasis in `DAY_TYPES`), but on this card they look the same. An athlete who wants to know "is it squats today?" has to tap in, every day. C also gives up something Today does well now: the athlete sees a familiar lift and feels ready before they start.

Choose C only if the workout names become self-describing, or if the athletes open the workout before starting anyway.

---

## Also considered

**Tiers with labels.** Keep the main lifts in Body with prescriptions, then name the extras by what they are: "Core: Plank · Cooldown: Hip Flexor Stretch". This would explain the two sizes instead of removing them. It was set aside because it is still the two-part card the founder objected to. It also needs data Today does not have: `LiftLine` carries no section, and the generator marks core and cooldown lines as `section: 'main'`.

## Recommendation

**Option B, The Run of Names.**

It fixes what the founder named: one size, one shape, and every lift is there. It looks right at 2 lines and at 8. It keeps Start Workout above the fold on the smallest phone. It does not need new data, a new colour, or a new type size. Today answers "what am I doing", and the workout answers "how much".

**The fact that would change it:** whether athletes look at sets and reps on Today before they press Start. If they do (for example, the workout is opened from the card's row more often than Start Workout is pressed, or testers say they check the numbers on Today), the numbers belong on Today, and Option A is the answer, with a fix for its long-day fold. If almost nobody reads past the workout name, Option C is cleaner still.

## If B is picked: what changes

For whoever builds it. Not done in this pass.

- `components/screens/training/TodayScreen.tsx`: remove `PREVIEW_LIFTS`, the preview and rest slices, and the Caption line. Render the names as one wrapping run.
- `LiftLine.shortName` (`lib/trainingScreens.ts`) is no longer used by Today. Remove it, or keep it only if another screen uses it.
- `components/screens/training/__tests__/TodayProgram.test.tsx:269` asserts the text "+3 more · Single-Leg RDL, Walking Lunge, Plank". Replace it with a test that every lift name renders at the same role, for a 2-line day and an 8-line day.
- No Maestro flow or feature-map entry depends on the `today-more` testID (checked `.maestro/` and `.claude/skills/verify-wander-fit/`).
- Before handoff: run an emil-ui-review pass on the rendered web and simulator screens, at default and large text.
