# Season: progress in History (#236)

Status: Azhar picked this direction on 2026-12-23. This spec waits for approval. No code yet.

Design (private, sample data): https://claude.ai/artifact/CyhoR8fbP7VMUWKMTieN6J. Pick **Beginner** to see an athlete without the three big lifts.

## What athletes get

History gets a switch: **Calendar | Progress**. Calendar stays first and doesn't change. Progress answers two questions on one time axis:

- **Am I showing up?** One column a week, one cross per finished workout, a dot for each one still short of the weekly target.
- **Am I getting stronger?** Three lifts underneath, on the same weeks.

Between them sits Program's phase ruler: Build, Train, Sharpen. Tapping a phase filters everything to it. That is the phase filter #236 asks for.

## Decisions

| #   | Question                       | Decision                                                                                                                         | Why                                                                                                                                                                                                                                                    |
| --- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Which three lifts?             | **The three weighted exercises the athlete logged in the most weeks**, not always Back Squat, Bench Press and Trap Bar Deadlift. | Most programs don't have all three. Of our 12 programs (4 categories, 3 levels), beginners get none of them in Build, and 3 of the 4 beginner programs never have Bench Press or Trap Bar Deadlift. Fixed lifts would leave their charts mostly empty. |
| 2   | Does the streak show here too? | No, it stays on Calendar, one tap away.                                                                                          | The weekly crosses already show it week by week.                                                                                                                                                                                                       |
| 3   | What else is tracked?          | Nothing. No volume, minutes, calories or estimated 1RM.                                                                          | They add numbers without changing what the athlete does next.                                                                                                                                                                                          |

## Rules

### Weeks

- Sunday to Saturday, with the same finished workouts, days and weekly target as Calendar.
- Starts at the first finished workout's week and runs to the end of the current plan. It opens on this week and scrolls back.
- A week's phase comes from the plan for the current program, and from its finished workouts for older ones. A week with neither keeps the phase before it.
- A locked phase is muted, has a lock, and can't be picked.

### Lifts

- A point is the heaviest logged set of that exercise in one workout. With two equal weights, the one with more reps.
- Only finished workouts count. Skipped sets, warm-ups and sets with no weight don't.
- The three are picked from the latest 12 weeks with logged weights: most weeks first, then the three core lifts, then the most recent. Picking a phase never changes them.
- Assisted Pull-Up is left out, because more weight there means more help.
- An exercise needs two workouts before it gets a line. An athlete with fewer than three such exercises sees fewer lines.
- The number on the right is the latest weight in view. "up 35" compares it with the first in view, and shows only when it went up.
- An exercise that isn't in the picked phase says "None in this phase".

### Tapping

- **A phase:** its weeks stay bright, the heading reads "11 of 12 in Train" with its dates, and its workouts are listed below. Tap it again, or Show all, to clear.
- **A week:** the same for that week.
- **A lift:** opens it large, with the weight, reps and day of any point the finger is on, and that workout below it. Back returns to Season.
- **A workout:** opens its review, as in Calendar.

### Little or nothing to show

- No finished workout yet: History's current empty screen, with no switch.
- No weights logged: the weeks and phases, then one line: "Log the weight on a set and your lifts show here."
- Loading and failed reads use the shared loading and failed screens. If older weeks fail to load, the rest still shows, as in Calendar.

## Screen rules

- Phase colours: `DESIGN.md` allows the three marker strengths on Program only. This adds History's Progress ruler to that list, and nothing else.
- Every phase, week and lift is a button at least 44 pt tall, with a spoken label such as "Nov 15 to 21, 3 of 3 workouts, Train". Week columns are narrower than 44 pt, so the workouts can also be reached through the phase.
- The large chart can be stepped point by point with VoiceOver and TalkBack.
- Large text: the labels wrap above the lines. Reduce Motion: no fades.

## Notes for builders

- **Data:** `getHistoryRange` already reads the full sessions. Add one light field to its rows: for each main exercise with a logged weight, its id, slug, name, and the heaviest set's weight and reps. No new query and no schema change. Installed apps ignore the field.
- Which exercise was done comes from the saved record, so swaps for home equipment count as what was really done.
- **Client:** one pure module in `lib/` turns those rows and the plan into weeks, phases and lifts. The screen draws what it is given. Reuse `crossInk`, the ruler's marks, `weeksOnPlan` and the session rows.
- Weights are pounds, as everywhere in the app.

## Build order

| PR  | What                                                                                      | Needs                |
| --- | ----------------------------------------------------------------------------------------- | -------------------- |
| 1   | **Server.** The field on `getHistoryRange`, with tests.                                   | This spec's approval |
| 2   | **Progress.** The switch, Season, the large lift, a Maestro flow and a feature-map entry. | PR 1 deployed        |

Each has its own tests, recording and independent review, and each deploy and merge waits for Azhar.

## Not in this work

- Choosing your own lifts to follow.
- Editing or adding old workouts.
- Comparing phases side by side (direction 3) and personal records.

## Done when

- [ ] An advanced, a beginner and a home-equipment athlete each see the lifts they really do.
- [ ] Every number matches the workout's own review.
- [ ] Filtering by each phase and week works, and clears.
- [ ] First week, 14 months of history, two weeks off, and no weights logged all look right in light and dark, at large text.
- [ ] It works with VoiceOver and TalkBack.
- [ ] #236 can close.
