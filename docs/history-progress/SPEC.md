# History: progress on one screen (#236)

Status: approved by Azhar on 2026-12-23. Being built in the order below.

Design (private, sample data): https://claude.ai/artifact/CyhoR8fbP7VMUWKMTieN6J. Tap a week, **Choose**, or **Program** and then a cross.

## What athletes get

**History** is one screen, with no calendar and no switch:

1. One line: "1 of 3 this week". No streak, total or average.
2. One column a week, one cross per finished workout. Months run along the top; Program's phase ruler (Build, Train, Sharpen) runs underneath.
3. The chosen week's workouts. Its column is in the accent.
4. The lifts the athlete chooses, on the same weeks.

**Program's month** stays the one calendar in the app. It already crosses off finished workouts. Tapping one lists it below the calendar, with **See in History**.

## Decisions

| # | Question | Decision | Why |
| --- | --- | --- | --- |
| 1 | Does History keep its calendar? | No. | Program's month is the same calendar with the same crosses. History shows progress, Program shows days. |
| 2 | What does a tap on a cross do? | It picks the whole week: the column turns to the accent and its workouts are listed. | Simpler than one cross at a time, and a column is easier to hit. |
| 3 | Where does the streak go? | Not here. The "weeks on plan" line leaves History, and how AsraFit treats streaks is designed as its own piece of work. | A line of text at the top is the weakest form of a streak, and it made the top of the screen wordy. |
| 4 | Which lifts? | The athlete chooses, as many as they like, from every weighted exercise they have logged. Until they do, it shows the three they log most, already ticked in the list. | A rule nobody can see or change is confusing. It can't be the three core lifts for everyone: 3 of the 4 beginner programs never have Bench Press or Trap Bar Deadlift. |
| 5 | Where is that choice kept? | On the athlete's account. | The same on their phone and on the web, and it survives a new phone. |
| 6 | What does tapping a cross in Program do? | It stays in Program and lists that workout below the calendar, as any other day does. **See in History** is the way over. | Jumping to another tab on a tap is jarring. |
| 7 | How does Program's month show workouts ahead? | Their word on a soft tile, where the cross will land. | A bare word looked like a caption, not a workout. |
| 8 | What else is tracked? | Nothing. No volume, minutes, calories or estimated 1RM. | They add numbers without changing what the athlete does next. |

## Rules

### Weeks

- Sunday to Saturday, with the same finished workouts, days and weekly target as today's History.
- Starts at the first finished workout's week, from any program the athlete has had, and runs to the end of the current plan. It opens on this week and scrolls back.
- A cross is a finished workout, one stroke is one started and not finished, and a dot is one still short of the weekly target. A stroke never counts toward the week.
- A week's phase comes from the plan for the current program, and from its finished workouts for older ones. A week with neither keeps the phase before it.
- A locked phase is muted, has a lock, and can't be picked.
- The first time an athlete sees a workout they finished today, its cross draws itself, as it does on the calendar now.

### The chosen week

- It starts on the latest week with a workout.
- The title is "This week" or its dates. The newest workout is first, each with its name, day and length. The ruler already says the phase. One that isn't finished says "Not finished" in place of the length.
- A finished workout opens its review. One not finished opens the workout, to pick it back up. Back returns to the same week, at the same place.
- A week with no workouts can't be picked.

### Phases

- Tapping a phase keeps its weeks bright and dims the rest. The heading reads "11 of 12 in Train", the chosen week is its latest, and the lifts show that phase.
- Tap it again, or Show all, to clear. Picking a week outside the phase clears it too.

### Lifts

- A point is the heaviest logged set of that exercise in one workout. With two equal weights, the one with more reps.
- Only finished workouts count. Skipped sets, warm-ups and sets with no weight don't.
- Before the athlete chooses, the three come from the latest 12 weeks with logged weights: most weeks first, then the three core lifts, then the most recent. Once they choose, only they change it. Picking a phase never does.
- Assisted Pull-Up is left out of the list too, because more weight there means more help.
- An exercise logged in one workout shows its weight and a dot. The line starts with the second workout.
- The number on the right is the latest weight in view. "up 35" compares it with the first in view, and shows only when it went up.
- An exercise that isn't in the picked phase says "None in this phase".
- Tapping a lift opens it large, with the weight, reps and day of any point the finger is on, and that workout below it.

### Choosing lifts

- **Choose**, beside the Lifts heading, opens a sheet with every weighted exercise the athlete has logged, most weeks first: its name, "Logged in 9 weeks" and a tick box.
- No limit: each lift has its own row, so more lifts only make the screen longer. The first time, one line says "Starts with the three you log most." It stays until the sheet closes, so the list never jumps.
- Each tick saves at once, and History updates behind the sheet. If a save fails, the tick goes back and the sheet says so.
- They show in the order they were picked. None ticked is allowed: the rest of the screen stays, and so does Choose.
- The choice only changes what this screen shows, never the program.

### Program's month

- Tapping a day with a finished workout lists it below the calendar: its name and length. Tapping the workout opens its review, and Back returns to the same month and day.
- **See in History**, below it, opens the History tab with that week chosen and scrolled into view. The Program tab stays on the month and day it was on.
- The month also gets the single stroke, on the day an unfinished workout was started, and lists it the same way with "Not finished". The workout Today offers to resume keeps its word, as now.
- Workouts ahead show their word on a soft tile, in the place the cross will take. Tapping one lists it below, to open or move, as now. Moving, locked and other-month days keep their current states on the tile.
- While a workout is being moved, a tap still means the move.

### Little or nothing to show

- No finished workout yet: History's current empty screen.
- No weights logged: everything but the lifts, then one line: "Log the weight on a set and your lifts show here." There is no Choose yet.
- Loading uses a skeleton of the new screen. If older weeks fail to load, the rest still shows, with a way to try again, as now.

## Screen rules

- Phase colours: `DESIGN.md` allows the three marker strengths on Program only. This adds History's ruler. The History and Program schedule rows there change with it.
- Every phase, week and lift is a button at least 44 pt tall, with a spoken label such as "Nov 15 to 21, 3 of 3 workouts, Train". Week columns are narrower than 44 pt; the same workouts can be reached from Program's month.
- The large chart can be stepped point by point with VoiceOver and TalkBack.
- Large text: the labels wrap above the lines. Reduce Motion: no fades, and today's cross doesn't draw itself.

## Notes for builders

- **Data:** `getHistoryRange` already reads the full sessions. Add one light field to its rows: for each main exercise with a logged weight, its id, slug, name, and the heaviest set's weight and reps. No new query. Installed apps ignore the field.
- **The choice:** one optional list of exercise ids on `users`, and a mutation that saves it for the signed-in athlete, without repeats or exercises that don't exist. Missing means never chosen; empty means none ticked. It is a new optional field, so nothing existing has to be migrated.
- Which exercise was done comes from the saved record, so swaps for home equipment count as what was really done.
- **Client:** one pure module in `lib/` turns those rows and the plan into weeks, phases and lifts. The screen draws what it is given. Reuse `crossInk`, the ruler's marks, `useCrossOff` and the session rows. The sheet is built on `SystemSheet`.
- `MonthCalendar` stays, for Program. Remove only what History alone used. Keep `lib/weeksOnPlan.ts` and its tests: the streak work starts from it.
- Weights are pounds, as everywhere in the app.

## Build order

| PR | What | Needs |
| --- | --- | --- |
| 1 | **Server.** The field on `getHistoryRange`, the saved choice, and what Program's month needs for the stroke, with tests. | #448, which is on main |
| 2 | **History.** The new screen, Choose lifts, the large lift, the Maestro flow and the feature-map entry. The calendar leaves History here. | PR 1 deployed |
| 3 | **Program.** A finished or unfinished day lists its workout with See in History, and workouts ahead get their tile. | PR 2 |

Each has its own tests, recording and independent review, and each deploy and merge waits for Azhar.

## Not in this work

- Editing or adding old workouts.
- The streak, comparing phases side by side, and personal records.

## Done when

- [ ] An advanced, a beginner and a home-equipment athlete each start with the lifts they really do.
- [ ] A chosen set shows after closing the app and on another device, and never changes by itself.
- [ ] Every number matches the workout's own review.
- [ ] Every workout the old calendar showed can be reached, also those from before the athlete started over.
- [ ] Tapping a cross in Program never leaves Program, and See in History opens the right week, also one across two months.
- [ ] Picking each week and phase works, and phases clear.
- [ ] First week, 14 months of history, two weeks off, five a week, ten lifts chosen, and no weights logged all look right in light and dark, at large text.
- [ ] It works with VoiceOver and TalkBack.
- [ ] #236 can close.
