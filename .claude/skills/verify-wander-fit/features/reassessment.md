# Reassessment: the end-of-block check-in

When a block's time runs out, `advanceToNextDay` sets `reassessmentPendingForPhase` and the athlete gets a check-in before the next block. The check-in tells the truth about the block (design audit F04): a block that ended is not the same as a block that was finished, and the athlete chooses what comes next.

## Sub-features

- `reassessment-entry`: Today shows a pressable card, "Your Build phase is over" · "A 3-step check-in unlocks Train" · **Start check-in ›** (the phase as a word: Build, Train or Sharpen), and the next phase's first week locked under the board, while a check-in is pending; Today, Workout detail, and Execute all link to `/(reassessment)/celebration`.
- `reassessment-check-in`: Step 1 (`/(reassessment)/celebration`, `CheckInScreen`, `check-in`) asks "How did Build feel?" with required effort (`check-in-effort-*`) and energy (`check-in-energy-*`) choices and optional notes.
- `reassessment-maxes`: Step 2 (`/(reassessment)/maxes`, `ReassessmentMaxesScreen`, `reassessment-maxes`) shows the three core lifts ("No max yet" when empty); **Continue** saves only changed lifts via `setMultipleMaxes`, **Skip, keep current maxes** saves nothing.
- `reassessment-results`: Step 3 (`/(reassessment)/results`, `ReassessmentScreen`, `reassessment`) states the truthful outcome ("Build complete" only if all planned sessions were completed; otherwise "Your Build phase is over"), states **Move on to Train** (`reassessment-next`, no Repeat choice since 2026-12-02), saves `decision: move_on` via `completeReassessment`, draws the Train leg on `<SportBoard variant="nextLeg" />`, and offers **Go to Today** (`reassessment-done`).

- `reassessment-dated`: in a plan with a date, the check-in shares the weeks left over the phases left (`blockAfterCheckIn` in `convex/peakPlan.ts`), so the next phase can be shorter, or Sharpen straight after Build, and it starts on the athlete's own day. The day after the date the check-in opens whatever was missed, and a full plan with no date starts from Build. When every workout is done before the date, the last step says `Your full plan starts after your date.` Unit tests cover it (`convex/__tests__/peakPlan.test.ts`); the journey's persona has no date.

## How to get to it (user POV)

When a phase ends, tap **Start check-in** on Today's card (or from the end-of-phase finish prompt), answer effort and energy, update or skip 1RM maxes, then confirm **Move on** and tap **Go to Today**.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed, `EXPO_PUBLIC_CONVEX_URL_E2E` is set, and the E2E deployment runs current functions (`node scripts/verify/run.mjs deploy`).

- `node scripts/verify/run.mjs all reassessment` runs `.maestro/web/reassessment.yaml` with a `phase-end` persona (a GPP block that ran its full length with no sessions logged and check-in pending).
- It waits for Today's check-in card (`id: "today-check-in-action|Start check-in"`: web reports the labelled card by its label), checks `Next · Train` is locked under the board, opens Check-in, answers "Just right" and "Moderate", skips maxes, checks "Your Build phase is over" and "0 of …" with no congratulations and no Repeat, confirms Move on to Train, waits for Go to Today, and checks Today: the streak, **Start Workout**, and no check-in card or locked preview.
- After the flow passes, `run.mjs` inspects the account (`assertReassessment`): phase `SPP`, phase-local week 1 day 1, `sppUnlocked: true`, nothing pending, and one GPP check-in saved as `decision: move_on`, `just_right`, maxes not updated.
- Screenshots: `01-today-check-in`, `02-check-in`, `03-result`, `04-next-leg`, `05-today-train`.

## Gotchas

- A finished phase can raise the skill level (`earnedSkillLevel` in `convex/programShape.ts`). Novice moves to Moderate on 75% attendance. Moderate moves to Advanced only with 80%, two earlier check-ins and two years of training (years at sign-up plus time since), because only the Advanced plan holds `advanced` exercises.
- `hooks/useReassessment.ts` gates the `notPending` redirect behind `useIsFocused()` so mounted background stack steps (`celebration`, `maxes`) never hijack navigation away from Step 3 while the next-leg board draws.
- Unit coverage lives in `lib/__tests__/reassessmentFlow.test.ts`, `convex/__tests__/reassessmentDecision.test.ts`, `components/screens/record/__tests__/HistoryReassessment.test.tsx`, and `app/__tests__/reassessment-screens.test.tsx`.
