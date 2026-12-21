# First Run: your first week

Status: approved by Azhar on 2026-12-21 (iPad playtest of TestFlight 84, "Approved design direction" and "Round two").
Sources: `iPad intake findings.md` and the `AsraFit first week.html` prototype in his research folder.
Branch `t3/asrafit-first-run-redesign`, from origin/main 987b6775.
The root `SPEC.md` is the redesign spec and code still points at it, so this lives beside it.

## What changes

1. **Equipment gets its own step, straight after days.** "What can you train with?" with three drawn choices: Full gym, Some equipment, Bodyweight. Some equipment lists the gear to tick. Continue waits until some gear is ticked or another choice is made.
2. **Days keeps the weekday choice** and loses the equipment control.
3. **Six steps in the scorebug:** sport 1, first game 2, days 3, gear 4, about 5, then FINAL. The bar gains a GEAR cell.
4. **The reveal is the first week.** The sport's play draws once, in place, beside "Your first week". Under it, seven real days starting today, with the training days as buttons and the first workout selected. Each selected day names its workout from the program the athlete will get. Then the setup with Edit setup, Change answers, and Save my plan.
5. **The season date stops leading the reveal.** It is one quiet row. No set season reads "No set date".
6. **Motion.** The questions keep short, local feedback. The full play animation belongs to the reveal. Reduce Motion shows everything drawn, with no stagger.

## What stays

- Program and age rules: `programShape`, `completeIntake`, the birth month check, the restriction. Nothing about training calculations changes.
- The saved equipment model (`{ mode, gear }`) and per-workout overrides.
- Existing drafts: one saved at `about` or `reveal` resumes there. A draft with no equipment answer trains at the gym, as before.
- Save plan sheet, sign-in, History and providers. Out of scope here.
- About stays one step (birth month, year, experience). Its wheel and experience presentation are a separate Builder's slice inside `FirstRunAboutScreen`.

## Truth rules for the reveal

- Dates are real: the seven days from today. The first training day on or after today is the first workout, the same rule the calendar uses (`convex/workoutCalendar.ts`).
- Workout names come from `programTemplates.getWeekOverview` for the athlete's category, level and week 1. While they load, or if a day has no template, the day shows without a name. Nothing is invented.
- No lifts, sets, reps or durations are listed.
- "With recovery days in between" is only said when no two training days touch.

## Draft

Two device-only answers join the draft so the equipment step reads back as the athlete left it:

- `equipmentPreset`: `gym`, `home` (some equipment) or `bodyweight`. Some equipment with nothing ticked is otherwise the same as bodyweight.
- `homeGear`: the gear ticked under Some equipment, kept while another choice is selected.

`equipmentSetup` is still what `completeIntake` receives.

## Telemetry

- New step name `equipment`. `step_index`: promise 0, sport 1, season 2, days 3, equipment 4, about 5, reveal 6. About and reveal each move up one, so funnels should key on `step`.
- `first_run_step_advanced` from equipment carries `equipment_preset` (`gym`, `home`, `bodyweight`). No gear list.

## Done when

`node scripts/ci/run-bun-tests.mjs firstRun analytics flows`, `bunx jest first-run FirstRunIntake RevealAuth` and `bun run typecheck` pass, and `git diff --check` is clean. The parent thread runs the simulator, the Maestro journey, the full suite and review.
