# Phase 3C: Page 02 Core Training Loop log

**Date:** 2026-11-28
**Branch:** `t3/page-02-training-screens` (worktree base `e4e0dd8e`)
**Figma:** `gK252qSTkr3F7wLEyHXFZ6`, page "02 · Core Training Loop" (Chalkboard section `72:7264`) and page "04 · Multi-Sport Boards (Soccer & Track)" (`72:7271`). Read only.

## What was built

The 13 Page 02 screens live in `components/screens/training/`. Each one is built from `components/system` and `components/board/SportBoard`, and wraps itself in `SystemThemeProvider` the way the Page 01 screens do.

| Screen | Component | Class / ground | Filled button |
|---|---|---|---|
| Today | `TodayScreen` | Instrument | Start Workout |
| Today paused | `TodayPausedScreen` | Instrument | Resume Workout (Discard workout is text) |
| Program | `ProgramScreen` | Board, `SportBoard variant="program"` | none (View week schedule is text) |
| Program week schedule | `ProgramWeekScheduleScreen` | Instrument | none (Move is text) |
| Program month view | `ProgramMonthScreen` | Instrument | none (Reschedule is text) |
| Workout detail | `WorkoutDetailScreen` | Instrument | Start Workout |
| Workout detail, completed review | `WorkoutReviewScreen` | Instrument | none (Do workout again is text) |
| Exercise detail | `ExerciseDetailScreen` | Instrument | Start Back Squat |
| Execute | `ExecuteScreen` | Instrument | Log Set |
| Execute, exercise queue drawer | `ExecuteQueueScreen` | Instrument + scrim + drawer | Log Set beneath the scrim; the drawer has none |
| Execute, pause and exit dialog | `ExecutePauseScreen` | Instrument + scrim + dialog | Pause and exit (Keep going is text) |
| Set edit | `SetEditScreen` | `SystemSheet` on Execute | Save |
| Finish strip | `FinishStripScreen` | Instrument summary, `SportBoard variant="finishStrip"` | Done |

Shared pieces: `TrainingParts.tsx` (screen frame, scrim, list card, segmented control, Done word, 44pt icon control) and `trainingSample.ts` (sample copy). `index.ts` re-exports the screens. There is no `components/screens/index.ts`.

Tests: `components/screens/training/__tests__/TodayProgram.test.tsx` and `WorkoutExecute.test.tsx`, 20 tests.

## Story ids

`stories/workbench/Page02Core.stories.tsx`, title `Page 02 · Core/Training Loop`:

- `page-02-·-core-training-loop--today`
- `page-02-·-core-training-loop--today-paused`
- `page-02-·-core-training-loop--program`
- `page-02-·-core-training-loop--program-week-schedule`
- `page-02-·-core-training-loop--program-month-view`
- `page-02-·-core-training-loop--workout-detail`
- `page-02-·-core-training-loop--workout-detail-completed-review`
- `page-02-·-core-training-loop--exercise-detail`
- `page-02-·-core-training-loop--execute`
- `page-02-·-core-training-loop--execute-exercise-queue-drawer`
- `page-02-·-core-training-loop--execute-pause-and-exit-dialog`
- `page-02-·-core-training-loop--set-edit`
- `page-02-·-core-training-loop--finish-strip`

`stories/workbench/Page04MultiSport.stories.tsx`, title `Page 04 · Multi-sport/Boards`:

- `page-04-·-multi-sport-boards--soccer-reveal`
- `page-04-·-multi-sport-boards--soccer-program`
- `page-04-·-multi-sport-boards--track-reveal`
- `page-04-·-multi-sport-boards--track-program`

The reveal stories render the existing `FirstRunRevealScreen` unchanged. It already takes a `sport` prop, so no fork and no skip. Track is `track-sprints-jumps`. Whiteboard comes from the scheme toolbar; no story is duplicated for it.

Every `play()` checks the visible sample copy, runs `assertNoForbiddenCopy`, and checks that the filled button's background is `theme.button`, not `theme.marker`, and not `rgb(37, 99, 235)`. On screens with no filled button, it checks that no button has the `theme.button` face.

## Command result

The brief's command is `bunx tsc --noEmit -p .storybook && bun test components/screens/training && bun run proto:check -- --filter page-02 && bun run proto:check -- --filter page-04`.

`bun test` is Bun's own test runner, not Jest. It cannot load React Native (`error: Unexpected typeof` in `node_modules/react-native/index.js`), and it fails the same way on the existing `components/screens/onboarding` tests (0 pass, 3 fail). The repo's runner is Jest (`bun run test`, per AGENTS.md). The chain was run with `bun run test components/screens/training` in that step:

```
tsc -p .storybook: exit 0
PASS react-native components/screens/training/__tests__/TodayProgram.test.tsx
PASS react-native components/screens/training/__tests__/WorkoutExecute.test.tsx
Test Suites: 2 passed, 2 total
Tests:       20 passed, 20 total
26/26 passed (page-02, basketball, chalkboard + whiteboard)
8/8 passed (page-04, chalkboard + whiteboard)
```

Also run: `bun run typecheck` exit 0, and `bun run test:ci` with 139 suites and 2953 tests passing.

## Figma details not matched, and why

- **Caps titles.** Figma sets the Display titles in caps (TODAY, PROGRAM, BACK SQUAT). `lib/__tests__/typography.test.ts` forbids forced caps outside Scorebug and Typography, so titles are sentence case.
- **Big metric numbers.** Figma draws 45 / 5 / 6 / 135 in Barlow Condensed at about 48pt. DESIGN.md allows the headline face only for the one Display and the scorebug week, and caps sizes at `TYPE_SCALE`. They use Title (Plus Jakarta Sans Bold, 24/30) with tabular figures.
- **Marker fills dropped.** These Figma marks would paint `marker` as a fill or accent, which DESIGN.md does not allow: the marker left edge on the Today and paused cards, the Execute top progress line, the "Today" chip on the week schedule, the queue's marker edge, and the marker "Move" and "Reschedule" links. Today and the chosen item use a `marker` stroke or `marker` label instead. Move and Reschedule are words-colour `TextAction`s.
- **Week schedule drag.** This is a static story. The lifted Wednesday row has a `marker` stroke but no lift offset or shadow. The Thursday drop hint is a dashed words-colour hairline, not a dashed `marker` box.
- **Month cells.** "Push/Pull" and "Power" show as 12pt captions with no chip fill. Figma's labels are smaller, but 12pt is the floor. Days 29 and 30 are not dimmed below 0.72.
- **Icon controls.** Figma's 48pt bordered back box, the "X Exit" icon, and the bordered "Queue" pill are plain `TextAction`s (Back / Program board, Exit, Queue). A second action has no stroke.
- **Exercise detail demo.** The filled play circle would be a second filled control, so it became a "Watch form demo" text action on a card with "Form demo · 0:24" and "Side view".
- **Set edit.** The Figma sheet has "Set 2" over "Back Squat". `SystemSheet` takes one title, so it reads "Set 2 · Back Squat". Skip set is removed, per the brief.
- **Today "4 weeks on plan" row.** Left out. The brief's Today list doesn't include it, and the streak lives on History only.
- **Workout detail reordering.** Figma shows Trap Bar Deadlift lifted. Here every row rests; the grip glyph and "Hold grip to reorder" stay.
- **Program board crop.** Figma shows a 370×360 crop of the stage-3 board. `variant="program"` draws the whole board, letterboxed at 296pt tall, so Week 4 stays above the tab bar.
- **Finish strip label.** At this crop, `SportBoard`'s finishStrip puts the DONE label's halo against the X. That rendering is in `components/board` and `lib/sportBoards`, which are out of scope, so it was left as is.
- **Execute queue pull tab.** Figma's right-edge pull tab is decorative and was left out; "Queue" opens the drawer. *Superseded 2026-11-30:* the right-edge tab is back and is now the only way into the exercise drawer; Execute's header holds Exit and the workout clock.
- **Status bar and home indicator.** Not drawn. StoryFrame's safe-area insets stand in for them.

## Notes for review

- On web, `role="button"` renders as a `<button>`, and the browser's default `text-align: center` centred every row inside a pressable. `ROW_PRESS` in `TrainingParts.tsx` resets it to left.
- Tamagui `flex={1}` sized month cells by their content, so the last week drifted. Cells are now a fixed seventh of the width.
- Overlays (queue drawer, pause dialog) hide Execute from assistive tech (`aria-hidden`, `no-hide-descendants`). The open set edit sheet does the same.
- `node_modules` was missing from this worktree. It was installed with `bun install --frozen-lockfile`, and `bun.lock` did not change.
