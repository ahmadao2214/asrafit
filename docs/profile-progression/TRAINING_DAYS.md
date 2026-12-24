# Change training days from Profile (#266)

Shipped on 2026-12-22 (#443, #455, #460, #468, then #488, which cut the sheet down). These are the rules the code follows.

## Design

One short sheet, on `SystemSheet`. The Training days row on Profile opens it with one tap.

- Seven weekday tiles, Monday first, as in the First Run. Tapping one adds or removes it. At least one stays on.
- One line, once the days are different: "Starts Dec 28".
- Save. It is off until the days are different.
- The row on Profile then says "4 a week from Dec 28", until the change begins.
- Nothing else. No workouts, dates per day, totals, hints or questions. Program shows the workouts.
- A failed save keeps the sheet and the choice: "Not saved. Check your connection." If the sheet was closed, the row says "Not saved".

## Rules

1. New days start with the next program week. The current week keeps its days and count.
2. In a phase's last week they start with the next phase, after the check-in. No date is shown, because the check-in sets it.
3. They carry on through the later phases. The number of weeks in a phase does not change.
4. Workouts follow their order in the week. The first chosen day gets workout 1, so dropping a day drops the last workout, not that day's workout.
5. A week with a paused or open workout is not changed.
6. Save checks the preview again inside the write. If the plan changed, nothing is written. The app sends it once more as it is now, or, when the start date is another one, says so and waits for a second tap.

## Special cases

### Athletes who started mid-week

The app numbers workouts from the first training day on or after the plan's start. A Mon, Wed, Fri athlete who started on a Thursday has workout 1 on Friday and workout 3 on Wednesday.

The sheet has no dates per day, so its tiles stay Monday first.

### Changing days must not move old dates

Each set of days is stored with the week it starts in and that week's start date. Dates count from the latest start, and earlier weeks from their own. One set for the whole phase would put wrong workouts in every past week. Calendar, week rollover, check-in totals, Today and the streak all read this record.

### A workout done on a different day

The training week and later dates do not change when one workout is done early or late.

- **Planned ahead:** the athlete moves it in Program. It shows on the new date only. If that date has a workout, the two trade places.
- **Started on a rest day without moving it:** it counts, and Today shows it as done for the rest of that day.
- **A later workout started on a training day:** it takes today's place and the ones between shift down.

A finished workout shows only on the day it was done.

### Several moved workouts

A moved workout stays on its date, in its own week or any other, whenever its slot survives and the date is free. If the new days have no place for it, or put another workout on its date, it still keeps its date and that week's last other workout makes way. The sheet doesn't ask: the move was the athlete's own choice, and Program can change it.

### Swapped workouts

An athlete can put one workout in another's slot.

A swap stays while its slot exists. If the slot leaves, it is kept as a moved workout is.

### Ahead of or behind the calendar

Weeks advance by finished workouts, dates by the calendar.

The change starts with the first program week that has no finished, paused or open workout and starts after today. A behind athlete keeps the unfinished week as it is. An ahead athlete gets the first untouched week.

### Which dates a workout can move to

The server lets an unfinished workout move to today or any later day, in any week or month. Program still offers only the workout's own Sunday to Saturday week until its new views are built: `docs/training-calendar/SPEC.md`. The streak counts Sunday to Saturday weeks. The picker lists the days Monday to Sunday.

## Not covered

- How a 6 or 7 day week balances training and recovery: #439. The sheet shows whatever the program schedules.
