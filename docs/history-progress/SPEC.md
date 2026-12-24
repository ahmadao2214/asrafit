# Season: progress in History (#236)

Status: Azhar picked this direction on 2026-12-23. The same day he asked that athletes choose the lifts themselves. This spec waits for approval. No code yet.

Design (private, sample data): https://claude.ai/artifact/CyhoR8fbP7VMUWKMTieN6J. Tap **Choose** to pick the lifts, or pick **Beginner** to see an athlete without the three big ones.

## What athletes get

History gets a switch: **Calendar | Progress**. Calendar stays first and doesn't change. Progress answers two questions on one time axis:

- **Am I showing up?** One column a week, one cross per finished workout, a dot for each one still short of the weekly target.
- **Am I getting stronger?** Their lifts underneath, on the same weeks. The athlete chooses which.

Between them sits Program's phase ruler: Build, Train, Sharpen. Tapping a phase filters everything to it. That is the phase filter #236 asks for.

## Decisions

| #   | Question                       | Decision                                                                                                                         | Why                                                                                                                                                                                                                                                    |
| --- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 | Which lifts? | **The athlete chooses**, as many as they like, from every weighted exercise they have logged. Until they do, it shows the three they log most, already ticked in the list. | A rule nobody can see or change is confusing (Azhar, 2026-12-23). A starting set means the screen is never empty. It can't be the three core lifts for everyone: 3 of the 4 beginner programs never have Bench Press or Trap Bar Deadlift. |
| 2 | Where is the choice kept? | On the athlete's account. | It is the same on their phone and on the web, and survives a new phone. |
| 3   | Does the streak show here too? | No, it stays on Calendar, one tap away.                                                                                          | The weekly crosses already show it week by week.                                                                                                                                                                                                       |
| 4   | What else is tracked?          | Nothing. No volume, minutes, calories or estimated 1RM.                                                                          | They add numbers without changing what the athlete does next.                                                                                                                                                                                          |

## Rules

### Weeks

- Sunday to Saturday, with the same finished workouts, days and weekly target as Calendar.
- Starts at the first finished workout's week and runs to the end of the current plan. It opens on this week and scrolls back.
- A week's phase comes from the plan for the current program, and from its finished workouts for older ones. A week with neither keeps the phase before it.
- A locked phase is muted, has a lock, and can't be picked.

### Lifts

- A point is the heaviest logged set of that exercise in one workout. With two equal weights, the one with more reps.
- Only finished workouts count. Skipped sets, warm-ups and sets with no weight don't.
- Before the athlete chooses, the three come from the latest 12 weeks with logged weights: most weeks first, then the three core lifts, then the most recent. Once they choose, only they change it. Picking a phase never does.
- Assisted Pull-Up is left out of the list too, because more weight there means more help.
- An exercise logged in one workout shows its weight and a dot. The line starts with the second workout.
- The number on the right is the latest weight in view. "up 35" compares it with the first in view, and shows only when it went up.
- An exercise that isn't in the picked phase says "None in this phase".

### Choosing lifts

- **Choose**, beside the Lifts heading, opens a sheet with every weighted exercise the athlete has logged, most weeks first: its name, "Logged in 9 weeks" and a tick box.
- No limit: each lift has its own row, so more lifts only make the screen longer. The first time, one line says "Starts with the three you log most." It stays until the sheet closes, so the list never jumps.
- Each tick saves at once, and Season updates behind the sheet. If a save fails, the tick goes back and the sheet says so.
- They show in the order they were picked. None ticked is allowed: the weeks and phases stay, and so does Choose.
- The choice only changes what this screen shows, never the program.

### Tapping

- **A phase:** its weeks stay bright, the heading reads "11 of 12 in Train" with its dates, and its workouts are listed below. Tap it again, or Show all, to clear.
- **A week:** the same for that week.
- **A lift:** opens it large, with the weight, reps and day of any point the finger is on, and that workout below it. Back returns to Season.
- **A workout:** opens its review, as in Calendar.

### Little or nothing to show

- No finished workout yet: History's current empty screen, with no switch.
- No weights logged: the weeks and phases, then one line: "Log the weight on a set and your lifts show here." There is no Choose yet.
- Loading and failed reads use the shared loading and failed screens. If older weeks fail to load, the rest still shows, as in Calendar.

## Screen rules

- Phase colours: `DESIGN.md` allows the three marker strengths on Program only. This adds History's Progress ruler to that list, and nothing else.
- Every phase, week and lift is a button at least 44 pt tall, with a spoken label such as "Nov 15 to 21, 3 of 3 workouts, Train". Week columns are narrower than 44 pt, so the workouts can also be reached through the phase.
- The large chart can be stepped point by point with VoiceOver and TalkBack.
- Large text: the labels wrap above the lines. Reduce Motion: no fades.

## Notes for builders

- **Data:** `getHistoryRange` already reads the full sessions. Add one light field to its rows: for each main exercise with a logged weight, its id, slug, name, and the heaviest set's weight and reps. No new query. Installed apps ignore the field.
- **The choice:** one optional list of exercise ids on `users`, and a mutation that saves it for the signed-in athlete, without repeats or exercises that don't exist. Missing means never chosen; empty means none ticked. It is a new optional field, so nothing existing has to be migrated.
- The sheet is built on `SystemSheet`.
- Which exercise was done comes from the saved record, so swaps for home equipment count as what was really done.
- **Client:** one pure module in `lib/` turns those rows and the plan into weeks, phases and lifts. The screen draws what it is given. Reuse `crossInk`, the ruler's marks, `weeksOnPlan` and the session rows.
- Weights are pounds, as everywhere in the app.

## Build order

| PR  | What                                                                                      | Needs                |
| --- | ----------------------------------------------------------------------------------------- | -------------------- |
| 1   | **Server.** The field on `getHistoryRange` and the saved choice, with tests.                                   | This spec's approval |
| 2   | **Progress.** The switch, Season, Choose lifts, the large lift, a Maestro flow and a feature-map entry. | PR 1 deployed        |

Each has its own tests, recording and independent review, and each deploy and merge waits for Azhar.

## Not in this work

- Editing or adding old workouts.
- Comparing phases side by side (direction 3) and personal records.

## Done when

- [ ] An advanced, a beginner and a home-equipment athlete each start with the lifts they really do.
- [ ] A chosen set shows after closing the app and on another device, and never changes by itself.
- [ ] Every number matches the workout's own review.
- [ ] Filtering by each phase and week works, and clears.
- [ ] First week, 14 months of history, two weeks off, ten lifts chosen, and no weights logged all look right in light and dark, at large text.
- [ ] It works with VoiceOver and TalkBack.
- [ ] #236 can close.
