# One calendar for History and the schedule (#236, #260): build spec

Status: design and spec approved by Azhar on 2026-12-21, with the four decisions below.

Prototype: https://claude.ai/artifact/JE39KmdXwssAJm3DZkVbqY (private, sample data). Code facts were read on `origin/main` at `84b63296`, and on PR #443 at `5d885df0`.

## What changes for athletes

1. **History is a calendar.** Finished workouts are crossed off by hand on a month. Any past month is reachable.
2. **Any unfinished workout can move to any day**, from Week or Month. Dropping it on another workout swaps the two.
3. **Today follows the calendar.** A workout moved to January is not offered until January.
4. **The streak counts Sunday to Saturday**, like the schedule and History already do.

## Decisions

Azhar approved these with the spec.

| #   | Question                                                          | Decision                                                                                                             | Why                                                                                                              |
| --- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | What does Today show on a day with no workout?                    | The Rest day board from `DESIGN.md`, naming the next workout. Tapping it opens the workout, where Start still works. | Today currently shows the next workout with Start Workout on rest days too, so it can't agree with the calendar. |
| 2   | Which comes first, a missed workout or the one planned for today? | The missed one, as now, until the athlete does it or moves it.                                                       | Loads build in order. Skipping ahead after two weeks off would jump to heavier weeks.                            |
| 3   | Can a workout go on a day that shows a locked phase's workout?    | Yes. The locked phase then starts later. The prototype refused this.                                                 | The next phase can't open until this one is finished, so its dates were only a forecast.                         |
| 4   | Does moving a workout out of a week protect the streak?           | No. A week still needs the usual number of finished workouts.                                                        | Otherwise emptying a week would keep the streak alive.                                                           |

## Rules

### Moving and swapping

Week and Month use the same rules, and the server enforces them.

- A workout can move to today or any later day, in any week or month.
- On a day with another unfinished workout, the two trade places.
- These stay put: finished workouts, the workout in progress or paused, and workouts in a locked phase.
- A day with a finished workout takes nothing more. #443 adds this.
- A missed workout can move to a free day but can't swap. A swap would put the other workout on a day that has passed. The server allows that today within a week, so it needs a new check.
- Swaps stay within one phase, as now.
- If a workout lands on or after a locked phase's first day, that phase is drawn from the next training day after it. Later phases follow. This is worked out when the calendar is read and nothing is stored. The check-in still sets the real dates.

### What Today shows

The first match wins.

1. The workout in progress or paused.
2. A workout already picked for today (older app versions save this).
3. An unfinished workout the athlete moved onto today.
4. The workout finished today, shown as done, with Up next below.
5. The oldest unfinished workout planned for today or earlier, by its calendar date.
6. The Rest day board with the next workout.

Two exceptions:

- **New athletes.** Until the first workout is finished, Today offers it right away even if its day is later, unless the athlete moved it. Signing up on a rest day should not end in "Rest day".
- **Phase finished.** When every workout in the phase is done, Today works as it does now, with the check-in card.

Today looks across the whole current phase, not only the current plan week. The week number still counts finished workouts, as now.

### The exact workout

Phases longer than four weeks repeat workouts. In a five-week phase, weeks 2 and 3 use the same ones. Start only knows which workout it is, not which week's copy, so it fills the earliest open copy. Once copies can be moved past each other, it could finish the January one instead of today's, or record new work as a repeat.

Today, Program and the calendar therefore pass the slot (phase, week, day) to the workout screen and to Start. The server checks that the slot holds that workout and is still open. Without a slot, as from an installed older app, it behaves as now.

### Program's week card

- A plan week keeps its own seven dates when one of its workouts moves away. Today the range would stretch to the new date.
- The moved workout stays listed in its plan week with its new date, and the month when it falls outside the range.
- "Modify your schedule" opens on the first unfinished workout inside the card's dates, or on the card's first date.
- "Week N of M" on the Week view uses workouts originally planned for that week, not ones moved in.

### Streak

- Weeks run Sunday to Saturday in the athlete's local time. Every other rule in `lib/weeksOnPlan.ts` stays.
- Streaks are recalculated, not stored, so the change applies on deploy. A Sunday workout now counts toward the week it starts, so totals change only for athletes who train on Sundays. A short week also ends the streak on Sunday, a day earlier than now.

## Screens

### History

- **Heading:** "2 of 3 this week". Under it, "3 weeks on plan" from two weeks up, then "43 workouts, 2.5 a week over the last 4 full weeks". The average leaves out this week and the first week.
- **Calendar:** Sunday first. A cross for a finished workout, one stroke for an unfinished one, a ring on today. Two in a day sit side by side. No streak line.
- **Getting around:** swipe or use the arrows, tap the month name to pick any month, "This week" to come back.
- **List below:** this week's workouts, the tapped day's, or the shown month's. A finished one opens its review and an unfinished one opens its workout, as now.
- **Celebration (#260):** the first time History opens after a workout finished that day, its cross draws itself once, in under a second. Reopening, syncing or going back never replays it. Reduce Motion shows it already drawn.
- **After a missed week** the streak line is simply absent. Nothing says "lost".
- With no workouts yet, the current empty screen stays.

### Modify your schedule

- **Week stays the first view**, with Month beside it.
- **Drag:** hold a workout first on a phone; the grip in Week lifts it at once. Resting at the side of the month turns the page.
- **Move:** tap Move, go to any week or month, tap a day. Cancel is always visible. Switching between Week and Month keeps the workout picked up.
- Days that can take it are outlined and read out as "Move to Thu, Jan 14" or "Swap with Upper Push/Pull, Fri, Jan 15".
- The move shows at once. If saving fails, it goes back and says why.
- Month uses the same calendar as History. Planned days show the workout's first word.
- The old limits and their wording go: "Tap a free day this week", "Use the Week view", "A workout moves only within its own week".

Both screens use the app's current colours. One accent for every sport is a separate change.

## Build order

Five PRs, each with its own tests, recording and Astra review. #443 merges before PR 3.

| PR  | What                                                                                                                    | Needs                      |
| --- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| 1   | **History.** The calendar component, month data, Sunday streak, celebration.                                            | Backend deploy, then merge |
| 2   | **The exact workout.** Pass the slot to the workout screen and Start.                                                   | Backend deploy, then merge |
| 3   | **Moves and Today, server only.** New move rules, Today's order, locked-phase dates, original dates for moved workouts. | #443 and PR 2              |
| 4   | **Today in the app.** The done state and the Rest day board from the server's answer.                                   | PR 3 deployed              |
| 5   | **Modify your schedule.** Week and Month with drag, move and swap.                                                      | PRs 1 and 3                |

PRs 1 and 2 don't touch each other and can be built in parallel.

- **Each production backend deploy and each merge waits for Azhar.** Backend first: a new app on the old backend would have its moves refused.
- **Deploying PR 3 changes Today for installed apps at once**, because they already show the Rest day board when the server returns no workout.
- **PR 1 adds two database indexes** on workout sessions (by athlete and finish time, by athlete and start time). They change no stored data.
- **Training days (#266):** PR 3 should land before that feature's step 2, since both change the same calendar code. PR 3 also updates `TRAINING_DAYS.md`, which still says moves stay within a week, so its "moved workout" rule covers other weeks.

## Notes for builders

- **History data:** a query that takes a stretch of time, twelve weeks at most, and returns light rows: finished sessions by `completedAt`, the rest by `startedAt`. History loads every stretch since the first workout and counts the month totals, this week, the average and the streak on the device, where each workout's own day is known. `getHistory` stops at 20 sessions; leave it for installed apps.
- **Moves:** `moveWorkoutToDate` in `convex/workoutCalendar.ts`. Remove `isSameWeek` and the last-week exception. Reject dates that aren't real.
- **Today:** `todayWorkoutFor` in `convex/scheduleOverrides.ts`. Return the slot and whether it is done. Use one shared helper for a slot's date, so Today and the calendar can't disagree.
- **Locked phases:** reuse `anchorsAfterCheckIn` in `convex/blockCompletion.ts`.
- **Client rules:** `scheduleTargets`, `moveRefusal`, `fixedReason`, `monthScheduleFrom`, `weekOffsetFor` and `seasonFrom` in `lib/trainingScreens.ts`. Hold the picked-up workout by slot, not by its row in the shown week.
- **Program's welcome line** reads `getTodayWorkout`. It needs the next workout from the calendar on a rest day.
- **Chat connector:** `readToday` in `convex/chatHands.ts` shares Today's logic. A rest day, or a workout already finished today, reads as no workout to do.
- **Start's reshuffle** (`cascadeFor` in `convex/startPlan.ts`) already refuses to run across a moved workout. Keep that.
- **Test data:** the `with-history` persona in `convex/e2e.ts` seeds Monday weeks. Change it with the streak.

## Not in this work

- Filtering History by phase, and charts. #236 stays open for both.
- A personal best streak, or a celebration on Today. The finish screen already has its own.
- Changing training days (#266).
- PR #66 stays unmerged. Its streak counter was replaced by the current calculation.

## Done when

**History**

- [ ] An athlete with more than 20 workouts can open one from over two months ago, and totals match the full record.
- [ ] A workout finished near midnight, one finished on a later day than it started, and two in one day land on the right dates.
- [ ] Streak tests cover Sunday workouts, a short first week, a pause, 2-day and 7-day plans, and a clock change.
- [ ] The celebration plays once per workout, and not at all with Reduce Motion.

**Moves**

- [ ] From both views: move and swap within a week, to another week and to another month.
- [ ] Refused with a clear reason: finished, in progress, locked, past day, a day with a finished workout, and a missed workout onto a busy day.
- [ ] Moving a Build workout past Train's first day pushes Train later, and the check-in still sets Train's real dates.
- [ ] A phase still reaches its check-in when its workouts are finished out of order.

**Today**

- [ ] One test per rule above, both exceptions, and an athlete two weeks behind.
- [ ] Moving Monday's workout two weeks out: Today shows the next planned one, then the moved one on its new day.
- [ ] Today, Program, the calendar and the chat connector name the same workout.
- [ ] In a five-week phase, starting either copy of a repeated workout finishes that copy.
- [ ] An older app that sends no slot still starts workouts as before.

**Every PR**

- [ ] `bun run test:ci` and `bun run typecheck` pass.
- [ ] Maestro flows and feature-map entries updated: `history` in PR 1, `repeated-week` in PR 2, `today-program` in PRs 4 and 5.
- [ ] Checked with VoiceOver, large text, a small phone, and dark and light.
- [ ] Drag checked on a simulator, since Maestro can't drag on the web.
- [ ] A recording in the PR and Astra's review attached.
