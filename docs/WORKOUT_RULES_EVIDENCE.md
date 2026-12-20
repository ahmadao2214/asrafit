# Workout rules: what we have evidence for

Covers the five areas in [#284](https://github.com/ahmadao2214/wander-fit-app/issues/284), as of `bd15837d` on 2026-12-20. Areas 1 and 2 were replayed on a real Convex database. Areas 3 to 5 list the tests that already existed and what they leave open; nothing new was modelled there.

## Run it

```bash
bash scripts/progression/run.sh
```

This takes 10 to 25 seconds. It starts a temporary Convex backend on `127.0.0.1`, deploys `convex/` to it, replays everything below with made-up athletes and deletes the database. It uses no shared backend and no credentials. It needs Node 22, installed packages and the pinned backend (see `.claude/skills/verify-workout-progression/SKILL.md`). The `progression` job in CI runs the same command.

The run passes when the backend behaves as described here, **including the three known bugs**. Fixing one makes the run fail, so the fix has to update the model and this page. The same bugs are `it.failing` tests in `convex/__tests__/finishRules.test.ts`.

## Kinds of evidence

| Word | Meaning |
|------|---------|
| Exhaustive | Every order within the stated bounds was replayed |
| Sampled | Some runs out of many possible ones |
| Example | One chosen case |
| Reading | From the source code; not run |

There are no formal proofs here.

## Confirmed bugs

### 1. One lost advance blocks the rest of the plan

Finishing a workout is two requests: `completeSession`, then `advanceToNextDay`. If the second never arrives, the program's position stays one workout behind. At the end of the phase every workout is done but the check-in never opens. Anything the athlete starts then counts as a redo, and a redo doesn't move the program.

- **Trace:** finish all 8 workouts of a phase, losing one advance → no check-in. Redo all 8 → still no check-in, and SPP stays locked.
- **Evidence:** exhaustive over which one of the 8 advances is lost (8 of 8), in a 4-week, two-day GPP phase.
- **Can it happen in the app?** Yes, by reading: `hooks/useWorkoutExecution.ts` ignores a failed advance and never sends it again, so closing the app between the two requests is enough. Not tried on a device.

### 2. A second device's save erases a saved set

`updateProgress` and `completeSession` replace the whole set log.

- **Trace:** A opens → B opens → A saves set 1 → B saves set 2. Set 1 is gone.
- **Evidence:** exhaustive. Two devices each open, save one set, finish and advance; 30 of the 70 orders end without a set the app was told is saved.
- **Can it happen in the app?** Yes, by reading: the workout screen loads the log once per visit and doesn't take in sets saved elsewhere. Not tried on two devices.

### 3. A repeated advance moves the program twice

`advanceToNextDay` doesn't record which workout it already counted.

- **Trace:** open → save → finish → advance → the same advance again. The program moves two days.
- **Evidence:** exhaustive. All 23 of the 37 retry orders that repeat the advance break the rule.
- **Can it happen in the app?** We found no path that does. It matters for bug 1: sending a lost advance again is only safe once repeats are harmless.

## The five areas

### 1. Saving and finishing a workout

Source of truth: `convex/gppWorkoutSessions.ts`, `lib/sessionTiming.ts`.

| Rule | Evidence |
|------|----------|
| One workout moves the program at most once | Two devices: holds in all 70 orders. Repeated advance: **bug 3** |
| A set the app was told is saved is kept | One device with repeats: holds in all 37 orders. Two devices: **bug 2** |
| Only one finish is accepted, and its sets are the ones stored | Exhaustive in the orders above; 20 sampled rounds with both requests sent together |
| Two devices starting the same workout share one session | Same 20 sampled rounds |
| A paused workout blocks starting another, and keeps its sets | Example |
| 15 minutes without a save or heartbeat pauses the workout | Examples at 14 and 16 minutes; more in `pauseAbandonedSession.test.ts` |

Assumptions: each mutation is atomic, and the app sends an advance only after its own finish succeeds. The heartbeat cases move the stored times back instead of waiting.

Not covered: three or more devices, more than one set per device, exercise reordering during a race, discarding a workout during a race, and network behavior of the app's own Convex client.

### 2. Phases, check-ins, schedule changes and redo

Source of truth: `convex/userPrograms.ts`, `convex/blockCompletion.ts`.

| Rule | Evidence |
|------|----------|
| Each finish moves one day; the last of a phase waits for the check-in | Example: 32 workouts through GPP, GPP repeated, SPP and SSP, back to GPP. Seven more GPP cases in `check.mjs` |
| The next phase is locked until the check-in; repeating unlocks nothing | Same example; `reassessmentDecision.test.ts` |
| A redo doesn't move the program, even with a second device | Exhaustive over 8 traces in `check.mjs` |
| Finishing every workout opens the check-in | Holds when every advance arrives. Otherwise **bug 1** |

Not covered: changing training days mid-phase, schedule overrides combined with a race, and other phase lengths in the full walk. The workouts here use one made-up exercise, so this says nothing about the doses decided in #187 and #275.

**Needs a decision:** if an athlete skips a workout and never does it, should the phase still reach its check-in? By reading, the program moves once per finished workout, so today it stays short of the check-in. This page doesn't treat that as a bug.

### 3. Accounts, deletion and leftover records

Source of truth: `convex/authHelpers.ts`, `convex/users.ts`.

| Rule | Evidence |
|------|----------|
| An athlete can't read or change another athlete's data | Examples in `authGuards.test.ts` and `pauseAbandonedSession.test.ts`; not checked for every function |
| Deleting an account removes its records and no one else's | Examples in `accountDeletion.test.ts` |
| E2E cleanup leaves nothing behind | **Open gap:** by reading, `clearProgramRows` in `convex/e2e.ts` still leaves `user_maxes` (#180) |

Not covered: deleting an account while a workout is being saved.

### 4. 1RM and target weights

Source of truth: `convex/intensityScaling.ts`, `convex/doseUnits.ts`.

| Rule | Evidence |
|------|----------|
| Percentages and target weights appear only on the barbell lifts | `prescriptionInvariants.test.ts`, over the generated library |
| Reps at a percentage stay within the rep-max table | Same |
| A higher 1RM never gives a lower target weight | **Unverified** by a test |

Current workouts and the Training Science example round with the same function, `workingLoad` (test 7c in `prescriptionInvariants.test.ts`). Workouts started before dose version 2 keep their older rounding. `calculateTargetWeight` rounds differently, but by reading no app code calls it.

### 5. Intake and Save Plan

Source of truth: `completeIntake` in `convex/userPrograms.ts`.

| Rule | Evidence |
|------|----------|
| A second initial intake keeps the existing program | Examples in `userPrograms.test.ts` |
| A half-saved program is repaired without losing progress | Same |
| Two Save Plan requests at the same moment create one program | **Unverified** |
| With equal timestamps, the intended intake wins | **Unverified** |

## What's left for #284

1. Decide and make the fixes for bugs 1 to 3, starting with bug 1.
2. Try bugs 1 and 2 in the app itself.
3. Replay simultaneous Save Plan requests (area 5).
4. Test that a higher 1RM never lowers the target weight, at the rounding limits.
5. Settle the skipped-workout question above, then model it.
6. Add schedule changes and account deletion to the race schedules.
