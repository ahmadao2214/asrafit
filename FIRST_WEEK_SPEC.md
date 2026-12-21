# First Run: your first week

Azhar approved this direction after testing build 84 on iPad. The design references are the first-week prototype and iPad intake findings. See `SPEC.md` for the wider redesign.

## What changes

1. **Equipment gets its own step, straight after days.** "What can you train with?" with three drawn choices: Full gym, Some equipment, Bodyweight. Some equipment lists the gear to tick. Continue waits until some gear is ticked or another choice is made.
2. **Days keeps the weekday choice** and loses the equipment control.
3. **Six steps in the scorebug:** sport 1, first game 2, days 3, gear 4, about 5, then FINAL. The bar gains a GEAR cell.
4. **The reveal is the first week.** The sport's play draws once, in place, beside "Your first week". Under it, seven real days starting today, with the training days as buttons and the first workout selected. Each selected day names its workout from the program the athlete will get. Then the setup with Edit setup, Change answers, and Save my plan.
5. **The season date stops leading the reveal.** It is one quiet row. No set season reads "No set date".
6. **Motion.** The questions keep short, local feedback. The full play animation belongs to the reveal. Reduce Motion shows everything drawn, with no stagger.

7. **About** uses a birth month wheel, a numeric year and three experience choices with plain-language descriptions. The birth date stays on the device.
8. **Save your plan** keeps its inputs reachable with iOS keyboard insets. One accessible field supports paste and AutoFill while displaying six digit boxes.
9. **Empty History** shows the current Monday through Sunday from the athlete’s calendar. The workout link opens the specific workout shown. Rest and locked days link to Program. Without a plan the athlete can return to Today. Saved sessions keep their existing list.

## What stays

- Program and age rules: `programShape`, `completeIntake`, the birth month check, the restriction. Nothing about training calculations changes.
- The saved equipment model (`{ mode, gear }`) and per-workout overrides.
- Existing drafts: one saved at `about` or `reveal` resumes there. A draft with no equipment answer trains at the gym, as before.
- Account providers, verification email branding, beta invitations and tour timing.

## Truth rules for the reveal

- Dates are real: the seven days from today. The first training day on or after today is the first workout, the same rule the calendar uses (`convex/workoutCalendar.ts`).
- Workout names come from `programTemplates.getWeekOverview` for the athlete's category, level and week 1. While they load, or if a day has no template, the day shows without a name. Nothing is invented.
- No lifts, sets, reps or durations are listed.
- "With recovery days in between" is only said when no two training days touch.

## Draft

Two device-only answers join the draft so the equipment step reads back as the athlete left it:

- `equipmentPreset`: `gym`, `home` (some equipment) or `bodyweight`. A home selection with no gear sends the athlete back to Equipment before saving.
- `homeGear`: the gear ticked under Some equipment, kept while another choice is selected.

`equipmentSetup` is still what `completeIntake` receives.

## Telemetry

- New step name `equipment`. `step_index`: promise 0, sport 1, season 2, days 3, equipment 4, about 5, reveal 6. About and reveal each move up one, so funnels should key on `step`.
- `first_run_step_advanced` from equipment carries `equipment_preset` (`gym`, `home`, `bodyweight`). No gear list.

## Verification

Run `bun run test:ci`, `bun run typecheck` and the first-run, app-tour and history journeys. Check the keyboard on iPad using `.maestro/native/save-plan-keyboard.yaml`. Use a test account for all sign-up checks.
