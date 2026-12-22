# Change training days from Profile (#266): build spec

Status: design and spec approved by Azhar on 2026-12-21.

It replaces the #266 section of the profile and progression draft (`t3/profile-progression-design-spec`, `345c410a`). That draft's shared rules still hold. Code facts were read on `origin/main` at `1898b4e2`.

## Design

One sheet from the open Training days row on Profile, on `SystemSheet`.

- Seven weekday buttons in a fixed order. Tapping one adds or removes it. At least one stays on.
- Each chosen day shows its workout and its date in the first new week. The list updates on every tap.
- A changed row says how: "Jan 1, was Wed" or "Jan 2, added to your week". There is no "New" label.
- The line under the title says what the list is: "First week: Dec 28 to Jan 3. This week stays as is."
- A line under the list says: "Later weeks use the same days. You can still move a workout in Program."
- A workout that leaves the week is named and struck through: "Leaves every week from Dec 28."
- Two totals sit above Save: workouts each week, and workouts in the whole phase with the date it ends.
- With large text or on a short phone, one sentence replaces the totals and stays above Save. It names what leaves.
- Save names the days ("Save Mon, Fri"). Afterwards Profile repeats the start date and every exception.
- A failed save keeps the sheet and the choice, and says the days were not changed.

## Rules

1. New days start with the next program week. The current week keeps its days and count.
2. In a phase's last week they start with the next phase, after the check-in. No date is shown, because the check-in sets it.
3. They carry on through the later phases. The number of weeks in a phase does not change.
4. Workouts follow their order in the week. The first chosen day gets workout 1, so dropping a day drops the last workout, not that day's workout.
5. A week with a paused or open workout is not changed.
6. Save checks the preview again inside the write. If anything moved, nothing is written and the new preview is shown.

## What the prototype does not cover

Azhar approved these recommendations with the spec.

### Athletes who started mid-week

The app numbers workouts from the first training day on or after the plan's start (`findFirstTrainingDate` in `convex/workoutCalendar.ts`). A Mon, Wed, Fri athlete who started on a Thursday has workout 1 on Friday and workout 3 on Wednesday.

**Recommendation:** the sheet starts its list on the weekday the first new week starts, so dates always run downward. An athlete whose week starts on Friday sees Fri first and Thu last.

### Changing days must not move old dates

Dates are counted from the start of the phase using one set of days. Swapping that set would add a second, wrong set of finished workouts to every past week.

**Recommendation:** store each set of days with the week it starts in and that week's start date. Count dates from the latest start, and earlier weeks from their own. Calendar, week rollover, check-in totals, Today and the streak all read this record.

### A workout done on a different day

The training week and later dates do not change when one workout is done early or late.

- **Planned ahead:** the athlete moves it in Program. It shows on the new date only. If that date has a workout, the two trade places.
- **Started on a rest day without moving it:** it counts, and Today offers the next one. The calendar then shows it as done twice, on its planned date and on the day it was done. That is how the app works today, with or without this feature.
- **A later workout started on a training day:** it takes today's place and the ones between shift down.

**Recommendation:** a finished workout shows only on the day it was done. Fix this first, as its own small PR. It is also why a naive change of days would show five finished workouts in a past week that had three.

### Several moved workouts

**Recommendation:** a moved workout stays on its date whenever its slot survives and the date is free. If any week has a conflict, ask once per week, soonest first, at most one question on screen. Save stays off until all are answered.

### Swapped workouts

An athlete can put one workout in another's slot.

**Recommendation:** a swap stays while its slot exists. The list shows the swapped workout, not the default. If the slot leaves, ask as for a moved workout.

### Ahead of or behind the calendar

Weeks advance by finished workouts, dates by the calendar.

**Recommendation:** the change starts with the first program week that has no finished, paused or open workout and starts after today. A behind athlete keeps the unfinished week as it is. An ahead athlete gets the first untouched week.

### Which dates a workout can move to

Program only moves a workout within its Sunday to Saturday week, and the streak counts the same weeks since #456. The picker lists the days Monday to Sunday. This spec does not change that. The Program hint promises only that a workout can be moved.

## Not in this work

- How a 6 or 7 day week balances training and recovery: #439. The sheet shows whatever the program schedules.
- Correcting experience (#385).
- Any live migration or deploy. Each needs separate approval.

## Done when

- [ ] Convex tests: all 127 day choices give the right workouts, dates and totals for a Monday start and a mid-week start.
- [ ] Convex tests: past weeks, the current week, sessions, maxes and phase length are unchanged after a save.
- [ ] Convex tests: a workout done early or late shows once, on the day it was done, and later dates do not move.
- [ ] Convex tests: each rule and recommendation above, including a workout started between preview and save, a repeat save, an empty choice and another athlete's program.
- [ ] Convex tests: a phase that mixes 3 and 4 workout weeks reaches its check-in at the right total.
- [ ] Component tests: labels, first-week line, conflict question, failed save, Cancel, last day, large text.
- [ ] A Maestro flow, "change days from Profile", with a feature-map entry. Today, Program and the calendar show the new days.
- [ ] `bun run test:ci` and `bun run typecheck` pass, a recording is in the PR, and Astra has reviewed the diff.

## Build order

1. A finished workout shows only on the day it was done.
2. The dated record of days and everything that reads it, with no visible change.
3. Preview and save on the server.
4. The sheet, the flow and the recording.

Each is its own PR.
