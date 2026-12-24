# Repeated week

In a GPP block longer than four weeks, some template weeks run twice (`convex/weekMapping.ts`): in a 5-week phase user weeks 2 and 3 both run the week-2 workouts. A workout done in week 2 is done in week 2 only. When the athlete reaches week 3, Today offers that workout again to start. Regression for PR #145: completion used to be matched by workout, so Today, the calendar and the detail screen showed week 3's repeat as done.

## Sub-features

- `repeated-week-exact-copy`: week 2's second workout was missed, so its week-3 copy and its week-2 copy are both open. Opened from Program's week 3, the workout reads `Build · Week 3`; started and finished, it is `Done` in week 3 while week 2's stays to do. Each copy has its own status and review. The app names the copy with `slot` (`lib/workoutSlot.ts`) in the route and in every call, only to a backend whose answer carries one. `convex/__tests__/exactWorkoutSlot.test.ts` covers both orders, redo, refusals, a paused other copy and installed builds, which send no slot. A link whose slot the workout has left (after a swap) reads `This workout has moved. Open it again from Program.` with no start button, even while another week's copy is paused.
- `repeated-week-drop`: every earlier set was logged at 5 lb. The flow logs one set of week 3's copy at 10 lb, so the workout ends in the Drop: a loaded bar breaks the floor, and the line reads `<lift> · 10 lb, up from 5`. `convex/workoutFinish.ts` (`getBeforeFinish`, asked once as the workout opens) tells the app what was true before the workout; `lib/finish/choose.ts` picks the picture. `convex/__tests__/workoutFinish.test.ts` covers assisted lifts, pairs of dumbbells, Redo and other athletes.
- `repeated-week-pour`: week 2's own copy is the last workout open in week 2, so finishing it ends in the Pour: a cooler goes over, and the line reads `Week 2 complete · 7 workouts`.
- `repeated-week-today-offers-repeat`: at GPP W3 D1 with weeks 1-2 done, Today's heading reads week 3, the board reads `Pre-game` (not `Final`), and the one button is **Start Workout** (not **View Workout**, which a done workout shows).
- Sets by week (#275): a workout's sets follow the template week of the slot it fills (intro 0.7, build 0.85, peak 1.0, deload 0.6 of the peak sets; `weekSets` in `convex/weekMapping.ts`), saved as `scalingSnapshot.templateWeek` when it starts. Week 3 of this persona runs template week 2 (build). For a novice, build rounds to the peak sets (3 stays 3, 2 stays 2), so this flow's board looks the same as before the change and asserts no dose. Weeks 1 and 4 show fewer sets; `convex/__tests__/weeklySetsSchedule.test.ts` covers every week of an 8-week phase across preview, start, the workout screen, Today, the calendar and review.
- Redo (doing a finished workout again) is logged but doesn't move the program or fill the next repeat. That is covered by `convex/__tests__/longPhaseAndRedo.test.ts`, not this flow.

## How to get to it (user POV)

- Have a season more than 15 weeks out (5+ weeks per phase), finish weeks 1 and 2 except one workout, and open Today in week 3. Then open that workout from Program's week 3.

## Driving it with Maestro

Preconditions:

- `node scripts/verify/run.mjs doctor` passed; the e2e URL is set.
- The persona is `--state repeated-week`: a 15-week program (5 weeks a phase), started two weeks ago, at GPP week 3 day 1, with one completed session for each GPP Novice template of weeks 1 and 2 except week 2 day 2, every main set logged at 5 lb. `run.mjs all` creates it.

- **Whole journey.** Run `node scripts/verify/run.mjs all repeated-week`. It exits `0` with `- repeated-week: passed`, and the persona and its sessions are deleted.
- **Sign in.** The journey runs `.maestro/subflows/_open-sign-in.yaml` and `.maestro/subflows/_sign-in.yaml` and waits for `id: today-workout-card`.
- **Week 3 card.** It waits for the text `(?i)(.*, )?week 3` (native reads the heading label `<date>, week 3`; web shows `Week 3`), asserts the status tag's words `(?i)pre-game` (never the bare `today-status` id, which PREVIEW or OFF DAY would also carry), asserts no done marker by text or id (`<name>, Done. Open workout.` on the title, `N of M exercises done` on the readout; a FINAL board has no tag), then `Start Workout` and not `View Workout` (`01-today-week-3`).
- **Week 3's copy.** It opens Program and taps tomorrow's row (rows are labelled `<DAY> <date>, <name>, <meta>[, Done]`; tomorrow is on next week's page on a Saturday), asserts `Build · Week 3`, then starts the workout, raises set 1's load by two taps, and finishes in the Drop (`04-complete`). Today's row in Program is then `Done`; the row six days ago, week 2's copy, on last week's page unless today is Saturday, isn't.
- **Week 2's copy.** It opens that row, asserts `Build · Week 2`, finishes the workout and waits for `Week 2 complete · 7 workouts` (`07-week-2-complete`). The runner's `persona inspect` check (`assertRepeatedWeek`) fails unless the last two sessions are completed, in a week-3 slot and then a week-2 one, and neither is a redo.
- **Proof.** `e2e-artifacts/repeated-week/web/` holds `01-today-week-3.png` to `07-week-2-complete.png` and `startRecording/recording.mp4`; `all` adds `e2e-artifacts/repeated-week/web/result.json` with `"status": "passed"`.

## Gotchas

- Starting week 3's second workout on week 3's first day moves it to today ("Start = Swap"), so its session's slot is `GPP-3-1`, not `GPP-3-2`.
- The heading's week is the plan's week (`week 3`), not the template's week (`W2`). The redesign has no `GPP W3 D1` position line.
- A `Final` status or a **View Workout** button on the week-3 board for this persona is the #145 bug, not drift.
