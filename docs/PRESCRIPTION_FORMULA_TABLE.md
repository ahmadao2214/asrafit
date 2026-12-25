# Prescription Formula Table

The dose rules the app runs today (dose version 2), for review without reading `convex/intensityScaling.ts`.

## One source

`getExerciseDose` decides every dose an athlete sees for a main exercise. Every screen reads it through `prescribeTemplateExercise`: workout preview, session start (the sets it allocates), the workout screen, Today (including a paused workout), the review and "last time", and the duration estimate on Today, the calendar and the workout card. Templates choose exercises and their order only.

- **Warm-ups** keep the values the template stores. They do not go through the scaler.
- **Exercise choice and load.** Resolve the movement before calculating its dose. New sessions save the selected exercise and its starting max for each main lift. Adding or updating a max affects the next workout. Older sessions without saved prescriptions use the original exercise and current max.
- **Sessions already started** keep their dose. A session records `doseVersion` in its scaling snapshot. One with no version was started under version 1 and is still shown with the old function (`getCategoryExerciseParameters`), which must not change. A session from before the scaling snapshot keeps the old Low/Moderate/High scaling, and its rep parser (`parseRepsString`) reads strings exactly as it always has.
- **Paused and finished workouts** show their own session's dose (`sessionDosedRows` in `convex/doses.ts`) on Today, the workout screen and the History review. Only a fresh start or a redo shows today's preview.
- **Week**: sets follow the week of the slot a workout fills (see Sets by week). Nothing else changes by week.

## Exercise kinds

Each exercise gets one kind. An explicit table (`DOSE_KIND_BY_SLUG`) comes first, because some tags are misleading (a `mobility` tag on a lunge, a `power` tag on a woodchop). Tags decide the rest.

| Kind | Who | Reps shown | Rest | Tempo | Load shown |
|------|-----|------------|------|-------|------------|
| `primary_lift` | The 12 lifts in `PERCENT_1RM_LIFTS` (below) | GPP 10, SPP 8, SSP 6 | at least 120 s | phase tempo; `x.x.x` for push press | A target load when a max is set, RPE when not |
| `loaded_lift` | Any other barbell or trap-bar squat, hinge or press | as `primary_lift` | at least 120 s | phase tempo | RPE |
| `explosive` | Jumps, throws, slams, swings (tags `plyometric`, `explosive`, `reactive`, `power`), and the med-ball throws and jumps drilled in the warm-up | 6 | at least 120 s | `x.x.x` | RPE |
| `sprint` | `sprint`, `shuttle_sprint` | 20 m | at least 120 s | none | RPE |
| `carry` | Tag `carry` | 20 m | the category's short power rest (60 s, 120 s in some SSP) | none | RPE |
| `conditioning` | Sleds, crawls, mountain climbers, burpees | 20 m, 10 m, 30 s or reps, per exercise | short power rest | none | RPE |
| `hold` | Tag `isometric`, planks | 30s (30s each side for side and single-arm holds) | category strength rest | none | RPE |
| `per_side` | Pallof press, plank shoulder taps, dead bug, bird dog, woodchops, kneeling med-ball rotation, side plank hip dip | GPP/SPP 8 each side, SSP 6 each side | category strength rest | phase tempo | RPE |
| `walking` | Walking lunge | 16 steps (12 in SSP) | category strength rest | phase tempo | RPE |
| `unilateral` | Single-leg and single-arm strength work, lateral lunge, Cossack squat | GPP/SPP 8, SSP 6 | category strength rest | phase tempo | RPE |
| `upper_accessory` | Dumbbell and bodyweight push/pull | GPP/SPP 8, SSP 6 | category strength rest | phase tempo | RPE |
| `core` | Leg raises, toes to bar | GPP/SPP 8, SSP 6 | category strength rest | phase tempo | RPE |
| `bodyweight`, `general_strength` | Everything else (goblet squat, assisted squat) | the category matrix; Nordic curls 6 | category strength rest; Nordic curls at least 120 s | phase tempo | RPE ("Bodyweight" for bodyweight work) |
| `mobility` | Stretches, foam rolling, warm-up drills (other than throws and jumps) used as main work | 1 × 30s each side for a drill done one side at a time (`mobilityIsOneSided`); 1 × 30s for one that works both sides at once, such as Cat-Cow | 30 s | none | RPE 2–3 |

Only walking drills count steps.

**Tempo gives way to the instructions.** No tempo is shown where it would contradict the exercise's own instructions, which then stand alone (`instructionsTimeTheMovement`): instructions that time the movement themselves (snap down and drop landing stick the landing for 2 seconds, the Nordic curls and negative pull-up lower for 3–5 seconds, the glute bridge holds 2 seconds at the top), eccentric exercises, and a slow or controlled lowering where the phase tempo would be `x.x.x` (Sharpen's bench press, hamstring curl, woodchops and others).

## %1RM lifts

`back_squat`, `bench_press`, `trap_bar_deadlift`, `front_squat`, `romanian_deadlift`, `conventional_deadlift`, `hip_thrust`, `overhead_press`, `push_press`, `close_grip_bench_press`, `incline_bench_press`, `landmine_press`.

Everything else shows effort (RPE) where these show a %.

## Sets

| Kind | 0–1 years | 2–5 years | 6+ years |
|------|-----------|-----------|----------|
| `primary_lift`, `loaded_lift`, `explosive`, `sprint`, `carry`, `conditioning`, `per_side`, `upper_accessory` | 3 | 4 | 4 |
| `unilateral`, `walking`, `hold`, `core` | 3 | 3 | 3 |
| `bodyweight`, `general_strength` | category matrix, at most 3 | category matrix | category matrix |
| Nordic curl, band-assisted Nordic curl | 3 | 3 | 3 |
| `mobility` | 1 | 1 | 1 |

Novices (0 to 1 year, one year included) never do more than 3 sets of anything (ACSM 2009: 1–3 sets per exercise for novices).

**Years of training** are the athlete's last intake answer plus the years since (`trainingYears`), so a first-year dose ends without a new intake. Intake's "1–2 years" is stored as 1, so it counts as a novice until a year has passed.

**Lighter start at 14–17.** An athlete aged 14–17 with 0 to 1 year of training does at most 2 sets of anything in GPP (`YOUTH_START_MAX_SETS`), with main lifts at 60% (`YOUTH_START_PRIMARY_PERCENT`). By week that is 1 / 2 / 2 / 1. SPP and SSP give them the same dose as any other novice.

**Nordic curls.** 3 × 6 with at least 120 s of rest in every category and phase. They lower the whole body on the hamstrings, so the category matrix's higher reps on short rest could not be done as written.

## Sets by week

The sets above are the peak week's (week 3). Every other week scales them by the table the template generator uses (`WEEK_VOLUME_MULTIPLIERS` in `convex/weekMapping.ts`), rounded to the nearest set, never below 1, never above the peak. The deload always drops at least one set when the peak has two or more. Load (%1RM and target), reps, effort, tempo and rest do not change by week. Warm-ups keep their template values.

| Peak sets | Week 1 Intro (×0.7) | Week 2 Build (×0.85) | Week 3 Peak | Week 4 Deload (×0.6) |
|-----------|---------------------|----------------------|-------------|----------------------|
| 1 | 1 | 1 | 1 | 1 |
| 2 | 1 | 2 | 2 | 1 |
| 3 | 2 | 3 | 3 | 2 |
| 4 | 3 | 3 | 4 | 2 |
| 5 | 4 | 4 | 5 | 3 |
| 6 | 4 | 5 | 6 | 4 |

- **Which week.** The template week of the slot the session fills: its first slot not done yet, in program order, which is the slot completion counts it in. A phase longer than 4 weeks repeats template weeks (8 weeks run 1, 2, 2, 2, 3, 3, 3, 4); a shorter one skips to the deload (2 weeks: 1, 4; 3 weeks: 1, 2, 4). A workout moved or swapped into another week takes that week, and one started ahead of its week takes the week the start cascades it into. A Redo takes the latest slot due by now, even when a later slot holding it is open. Start, the preview and Today read one start plan (`planStart` in `convex/startPlan.ts`), so they show the same sets.
- **Saved.** `startSession` saves the week as `scalingSnapshot.templateWeek`, after any cascade. An open or finished session keeps it whatever the schedule does later. A version 2 session without it keeps the peak sets it started with.
- **Calendar.** A card for a workout not started uses its own slot's week, so one workout in two weeks can show two lengths. An open or finished workout's own card uses its session's dose.
- **Versioned.** The week rounding is part of the dose version. Changing `WEEK_VOLUME_MULTIPLIERS` or `weekSets` needs a new `doseVersion`, so saved sessions keep their sets.
- Example, goblet squat, C1 GPP: novice 2 / 3 / 3 / 2 × 12 (1 / 2 / 2 / 1 at 14–17); 2–5 years 4 / 5 / 6 / 4 × 13, 6+ years 4 / 5 / 6 / 4 × 14; 30 s rest and RPE 6–7 in every week.

## %1RM on primary lifts

| Phase | Categories 1–3 | Category 4 (max strength) | Novices (0–1 years), any category |
|-------|----------------|---------------------------|-----------------------------------|
| GPP | 65% | 65% | 65%; 60% at 14–17 |
| SPP | 70% | 75% | 65% |
| SSP | 75% | 80% | 65% |

14–17 athletes are capped at 85% and 18+ at 90%; neither cap binds at these loads. Every reps × %1RM pair sits inside the NSCA rep-max table (Nuzzo et al. 2024, Table 1); `prescriptionInvariants.test.ts` checks it for every category, phase, age and training age.

Training Science's Load row reads these numbers from the code (`primaryLiftLoadRange`): Build 65%, Train 70–75%, Sharpen 75–80%. Train and Sharpen add "First year: 65%" (`FIRST_YEAR_PRIMARY_PERCENT`), because first-year athletes do not go above 65%. Build adds "First year, ages 14–17: 60%".

## Rest floors

Primary lifts, other barbell lifts, explosive work, sprints and Nordic curls rest at least 120 s in every phase (ACSM 2009: at least 2–3 min for core and power exercises). Carries and conditioning keep the category's short rest on purpose. Everything else uses the category's strength rest (30–120 s by category and phase).

## Session length

`estimateSessionMinutes` adds, for each exercise, its sets × work plus the rest between its sets (one fewer rest than sets: Execute rests nothing after an exercise's last set), then 5 minutes of transitions. Work is 3 s per rep, the seconds of a hold, 1 s per meter or yard and 1.5 s per step, twice for anything each side. It is fed the dose the athlete sees, so the minutes on Today, the calendar, the workout card and the workout screen match.

## Units

`convex/doseUnits.ts` reads every prescription string ("8", "8 each side", "30s each side", "20 m", "20 yards", "16 steps") for the app and the server. Only sets counted in reps feed volume, records and estimated maxes; meters, yards, seconds and steps never do, and the server refuses an estimated max from a carry, sprint, hold, walking drill, mobility drill or timed or distance conditioning (`countsLiftedReps`). A set of "8 each side" counts one side's 8 reps, as it always has. The app's volume and records apply both checks, the unit and the exercise's kind, so a carry an old session wrote as "6" reps moves no weight either. Every number a set is shown or logged at comes from the same parser: "1 min" is 60 seconds, "8-10" is 8.

A finished session from before the scaling snapshot is reviewed at its own old intensity's prescription, so a carry it showed as reps stays in reps in History.

## Loads

A target load is the %1RM of the max rounded down to the nearest 5 lb (`workingLoad`). Training Science's worked example uses the same function, so 65% of 135 lb is 85 lb on both.

That covers the three lifts an athlete can enter a max for. Exercises close to them get a suggested weight, from what the athlete last lifted or from the matching max: [RELATED_LIFT_WEIGHTS.md](./RELATED_LIFT_WEIGHTS.md). Any weighted lift with no load shows its effort (RPE), %1RM lifts included.

## Not decided here

- The 14–17 lighter start (2 sets, 60%) and the Nordic curl dose (3 × 6, 120 s rest) are in the code and wait for the coach to confirm the numbers.
- Goblet squat and hamstring curl still take the category matrix's 5–6 sets of 11–13 for athletes past their first year.
- Distances (20 m carries and sprints) and hold times (30 s) are starting values for the coach to confirm.

## References

- `convex/intensityScaling.ts` (`getExerciseDose`, `prescribeTemplateExercise`, `estimateSessionMinutes`)
- `convex/doses.ts` (how the queries load a profile, exercises and maxes)
- `convex/__tests__/prescriptionInvariants.test.ts`
