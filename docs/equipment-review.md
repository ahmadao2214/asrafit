# Greg’s equipment review · #276

**Live on a best guess since December 17, 2026, at Azhar’s request. Not yet reviewed by Greg.** The pairs are `HOME_SWAPS` in [the catalog](../convex/equipmentCatalog.ts); run `bun scripts/equipment-audit.ts` for the full ordered list with slot counts. Where this sheet and the catalog differ, the catalog is what athletes get. On power days with a conditioning block, `POWER_DAY_SWAPS` in the same file overrides six of the pairs. Slot counts below are from December 23, 2026.

How it works: Gym keeps the plan. Home assumes bodyweight, floor and wall. Athletes can add dumbbells (DB), kettlebells (KB), a resistance band, a bench, a pull-up bar, a box (step-ups and jumps), a medicine ball and suspension straps (rings or TRX). A lift or warm-up that needs something else is replaced by the first movement on its list the athlete has the gear for and the workout doesn’t already use. The replaced row offers one control, “Use <original>”, and the restored original offers “Use <replacement>”. The replacement takes its own sets, reps and load from the usual dose rules.

Rules the catalog’s tests hold: no replacement is advanced or harder than its source, every list ends in a movement that needs no gear, and every generated lift and warm-up that needs gear has a list. With nothing checked, over 99% of gear-dependent rows are replaced across every generated workout, age group and training age. The exception is a workout with three pulls: the library has two no-gear stand-ins, so the third (a face pull, row or pull-up) stays visible with its missing gear and a Skip. With all eight options checked nothing is left over.

**Weakest guesses, review these first:** rows and pull-ups with no band, bar or straps fall back to reverse plank, then reverse bear crawl, because the library has no bodyweight pull. Deadlifts with no weights fall back to glute bridges. Medicine ball throws fall back to push-ups, squat thrusts and skater jumps. The tables below are the original questions; a “gap” there may now have a live best guess.

Greg, please start with the three max lifts, trunk work and warm-ups. Reply once per direction, including separate replies for each fallback you would allow. Use **approve**, **reject** or **revise**. Please specify any limits on the level, age, phase or equipment. If the right answer is to skip, say so.

| From → to, in preference order | Decision, date | Same training goal and acceptable effort? | Gear, setup, age and safety limits | Sets × count, unit, side, load or RPE, rest and tempo | Demo checked with this equipment? |
|---|---|---|---|---|---|
| | | | | | |

Review the actual movement and both demos. A shared motion can hide a different grip, load or anchor. A yes to one direction grants no reverse pairing. Editing this sheet changes nothing; a decision becomes real when the catalog changes.

## First decisions

Main counts are slots across 1,008 generated templates, before athlete-specific progressions. They help order the review and do not measure athlete usage. Each target is a question. Unless gear appears beside a target it uses the Home baseline.

| Source · slots | Needs | Candidate in order, or gap | Decision for Greg |
|---|---|---|---|
| Back squat `back_squat` · 304 | Barbell + rack | `goblet_squat` (DB or KB), then `bodyweight_squat` | Can either reach the intended leg effort without the back load? Reject for phases requiring heavy strength. |
| Bench press `bench_press` · 112 | Barbell + rack + bench | `db_bench_press` (DB + bench), then `push_up` | Check available load, shoulder range and ability to complete full push-ups. How should effort be capped? |
| Trap bar deadlift `trap_bar_deadlift` · 128 | Trap bar | **Gap.** Discuss `romanian_deadlift` (DB) only if a hip hinge alone is acceptable. | Losing the knee drive and changing the start height changes the lift. A glute bridge loses the loaded pull. |
| `pallof_press_march` · 288 | Band or cable | `plank_shoulder_taps` | Keep reps per side. Does shifting weight on the hands preserve enough anti-rotation during single-limb support? Check wrists. |
| `pallof_press` · 128 | Band or cable | `bird_dog` | Check loss of lateral resistance and whether a longer reach is enough. Keep reps per side. |
| `toes_to_bar` · 128 | Pull-up bar | `lying_leg_raise` | Grip and suspension disappear. Is trunk flexion alone acceptable for this advanced slot? |
| `hanging_leg_raise` · 96 | Pull-up bar | `lying_leg_raise` | Keep reps. Check pelvic control and the loss of hanging effort. |
| `low_high_woodchop` · 76 | Cable | **Gap.** | `band_woodchop` goes high to low, from a shoulder-high anchor. Confirm anchor height and direction before suggesting a band version. |
| `cable_woodchop` · 36 | Cable | `band_woodchop` (band) | Check secure anchor, resistance curve and reps per side. Both go down across the body, the cable from overhead and the band from shoulder height. |
| `band_woodchop` · 16 | Band | **Gap.** | An unloaded reach loses resisted rotation. |
| `kneeling_med_ball_rotation` · 0 | Medicine ball | **Gap.** | Preserve controlled kneeling rotation. A throw changes intent. |

**Example of why the dose needs a decision.** With the current [dose rules](PRESCRIPTION_FORMULA_TABLE.md), a category 4 adult aged 18–35 with three years of training in GPP week 3 gets 4 × 10 at 65% of that lift’s max with 120 seconds of rest on each of the three main lifts. DB bench and push-up each give 4 × 8 at RPE 7 with 30 seconds of rest. Goblet and bodyweight squats each give 5 × 11 at RPE 7 with 30 seconds of rest. Would those differences preserve the goal? Never transfer the original max or weight to the substitute. Check the target’s own load guidance, including when no max exists.

## Warm-ups

Keep the phase, dose and rest. Check that the replacement is absent elsewhere in that workout. Do not use a main-work dose for a primer. All five gear-dependent warm-ups have a mapped demo, as do the candidates.

| Source · slots | Phase and current dose | Needs | Candidate or gap and decision |
|---|---|---|---|
| `med_ball_chest_pass_warmup` · 432 | Power primer, 3 × 3–5, 15 s rest | Medicine ball + throwing wall | `explosive_pushup_warmup` only if safe for wrists, shoulders and strength. **Gap on Upper A** where it already appears. Check landing force even on Upper B and Full Body. |
| `shoulder_pass_through` · 288 | Mobility, 1 × 8 each side | Band or dowel | `arm_circles` for shoulder mobility? Confirm direction and whether “each side” fits. |
| `tall_kneeling_pallof_hold` · 288 | Core isometric, 1 × 20 s | Anchored band | `bear_crawl_hold` keeps the hold time. Check the loss of anti-rotation, kneeling position and wrist tolerance. |
| `med_ball_overhead_throw_warmup` · 144 | Power primer, 3 × 3–5, 15 s rest | Medicine ball | **Gap.** The cue describes a downward slam. Confirm overhead intent and a safe surface. |
| `box_jump_warmup` · 144 | Power primer, 3 × 3–5, 15 s rest | Plyometric box | `vertical_jump_warmup`? Check floor landing impact versus stepping down. Lower B already includes a broad jump. |

The remaining **31 generated warm-ups** need no extra item. Check space for the 20-yard walking and movement drills. The [warm-up pools](../convex/warmupSequences.ts) include 17 more movements outside these generated rows. Eight optional foam rolls still require a roller, and `med_ball_rotational_pass` needs a ball and suitable wall. All nine are **gaps**. The other eight need no extra item.

## Remaining main work

A plus means both items are required. A bench here is flat. It does not imply an incline setting, a jump surface or a step. Review each source separately even when several share a row.

### Lower body

| Source | Needs | Candidate or gap and decision |
|---|---|---|
| `front_squat` | Barbell + rack | `goblet_squat` (DB or KB). Can anterior loading still challenge an advanced athlete? |
| `goblet_squat` | DB or KB | `bodyweight_squat`. Check whether unloaded reps meet the goal. |
| `bulgarian_split_squat` | DB + bench | `reverse_lunge`. Check balance, range and dose per leg without the elevated rear foot. |
| `assisted_pistol_squat` | TRX straps or support stick | `single_leg_squat_box` (bench). Check safe seat height, control and loss of hand support. |
| `deficit_reverse_lunge` | DB + box | `reverse_lunge`. Does shorter range defeat the purpose? |
| `step_up`, `lateral_step_up` | Box + DB | **Gap.** A bench is not a rated step. Preserve vertical drive and the lateral plane where prescribed. |
| `conventional_deadlift` | Barbell | **Gap.** A floor pull differs from a top-down hinge. |
| `romanian_deadlift` | Barbell or DB | **Gap without weights.** Resolve the barbell instructions and load guidance for the DB version below. |
| `single_leg_deadlift`, `single_leg_rdl`, `kickstand_rdl` | DB or KB | **Gap.** No loaded unilateral hinge remains. A walking warm-up reach changes both load and units. |
| `hip_thrust` | Barbell + bench | `glute_bridge`. Check range, peak tension and the two-second hold. |
| `single_leg_hip_thrust` | Bench | `single_leg_glute_bridge`. Check reduced range and dose per leg. |
| `nordic_curl` | Secure ankle anchor or partner | **Gap.** Band assistance still requires secured ankles and an overhead anchor. Preserve eccentric control and 3 × 6 peak dose. |

### Upper body

| Source | Needs | Candidate or gap and decision |
|---|---|---|
| `db_bench_press` | DB + bench | `push_up`. Check full-body demand and safe range. |
| `incline_db_press` | DB + incline bench | **Gap.** Flat pressing changes the angle. |
| `sa_db_bench_press` | DB + bench | `sa_db_floor_press` (DB). Keep unilateral control. Confirm shorter range and shoulder comfort. |
| `sa_rotational_bench_press` | DB + bench | **Gap.** Floor press loses rotation. |
| `overhead_press`, `push_press` | Barbell or DB | **Gap without weights.** Review strict pressing separately from explosive leg drive. |
| `pull_up` | Pull-up bar | **Gap.** A row loses vertical pulling. |
| `assisted_pull_up` | Pull-up bar + band | **Gap.** Removing assistance can exceed the athlete’s strength. |
| `weighted_pull_up` | Pull-up bar + DB | `pull_up` (bar). Check adequate effort without the load. The shared demo omits the distinction. **Gap without bar.** |
| `lat_pulldown` | Cable | `assisted_pull_up` (bar + band). Check assistance, bar mounting and ability to move bodyweight. |
| `db_row` | DB + bench | `band_row` (band). Check loss of unilateral work and trunk support. |
| `kroc_row` | DB | **Gap.** Band rows lose heavy single-arm loading. |
| `chest_supported_row` | DB + incline bench | **Gap.** Confirm whether removing trunk support is acceptable. |
| `inverted_row`, `elevated_inverted_row` | Rings or barbell + rack for the first, barbell + rack for the second | `band_row` (band). Can tension replicate the planned body angle and pulling effort? |
| `feet_elevated_inverted_row` | Barbell + rack + box | **Gap.** Preserve the harder pulling angle. |
| `face_pull` | Band or cable | **Gap.** A standard row loses the shoulder rotation. |

### Carries, conditioning and power

| Source | Needs | Candidate or gap and decision |
|---|---|---|
| `rower`, `ski_erg` | The machine | Live guess: `mountain_climbers`, then `high_knees`. Keep the timed intervals and check the impact. |
| `air_bike` | The machine | Live guess: `high_knees`, then `mountain_climbers`. Keep the timed intervals and check the impact. |
| `trap_bar_carry` | Trap bar | `farmers_carry` (DB or KB pair). Keep 20 m and verify load and grip. |
| `front_rack_carry` | KB or barbell | `goblet_carry` (DB). Confirm anterior effort and 20 m distance. |
| `zercher_carry` | Barbell | **Gap.** Cradled loading differs from hand-held loading. |
| `goblet_carry`, `farmers_carry`, `suitcase_carry` | DB or KB | **Gap.** Preserve front, bilateral or unilateral load respectively. A timed hold loses distance. |
| `sled_push`, `sled_pull` | Sled | **Gap.** Crawls change the resistance, posture and distance from 20 m to 10 m. |
| `kettlebell_swing` | KB | **Gap.** A slow hinge loses ballistic intent. |
| `box_jump` | Plyometric box | **Gap.** A floor landing adds impact. Check landing ability and the total jump count. |
| `drop_landing`, `depth_jump`, `drop_jump` | Plyometric box | **Gap.** Keep sticking a landing separate from rebounding. Never advance difficulty to fill the slot. |
| `med_ball_chest_pass` | Medicine ball | **Gap.** Explosive push-ups can be harder and add hand impact. |
| `med_ball_slam`, `rotational_med_ball_slam`, `med_ball_rotational_throw` | Medicine ball, plus a throwing wall for the throw | **Gap.** Keep direction, release, safe impact surface and rotation. |

No generated workout uses `trap_bar_carry`, `zercher_carry`, `goblet_carry`, `farmers_carry`, `suitcase_carry` or `sled_pull` today. The goblet and farmers carries are still used as replacements.

The remaining **29 generated main movements** need no extra item. They include recovery and cooldown rows. Reverse, walking and lateral lunges and Cossack squats can use bodyweight. Walking lunges keep steps. Confirm safe space for sprints and jumps even with no missing gear.

## Equipment and coaching checks before approval

- **Options on the same exercise.** The catalog treats DB and KB as alternatives where listed together. It also accepts DB on Romanian deadlift, overhead press and push press. These three have percentage-based loads, and the Romanian deadlift cue specifies a barbell. Check the demo, total versus per-hand weight and whether a max for a different implement is usable. A gear match alone cannot establish this. A band for face pulls or Pallof work assumes a suitable band and secure anchor. A mini band alone may be inadequate.
- **Variants after selection.** Incline and decline push-ups still need a bench. A banded bird dog still needs a band. A supported squat requires sturdy support. Check the actual selected movement even if its template source is available. Avoid duplicate exercises. Reject advanced choices for Novice and Moderate, retain the training-age and youth caps, and review weekly push/pull and knee/hip balance.
- **Demos.** The [motion registry](../lib/exerciseFigure/clips.ts) covers every seed entry but `air_bike`. All named Home candidates have mappings. Check actual props and technique before approval, especially shared clips for Nordic curls, pull-ups, woodchops and jumps. The [renderer notes](exercise-figure/README.md) explain the box jump recording. No visual sign-off is implied.
- **Provenance.** [Greg’s programming audit](https://github.com/ahmadao2214/asrafit/issues/187) and [its follow-ups](https://github.com/ahmadao2214/asrafit/pull/274) address difficulty, progression, dose and balance. [The old matcher at 8772bc16](https://github.com/ahmadao2214/asrafit/blob/8772bc16/docs/exercise-equipment-audit.md) guessed from tags, treated bodyweight as overriding support gear and excluded warm-ups. Neither source grants equipment approval under [#276](https://github.com/ahmadao2214/asrafit/issues/276). Bench press → push-up, back squat → bodyweight squat and the Pallof hold → bear crawl hold are test fixtures only.

## Separate Power Day follow-up

These five [#56 proposals](https://github.com/ahmadao2214/asrafit/blob/8772bc16/docs/EQUIPMENT_TOGGLE_PLAN.md) require programming review outside the Home substitutions. Gym keeps the current workout. Sled push, the assault bike (`air_bike`) and the ski erg are in the seed; the air bike has no demo yet.

| Proposed change | Programming question |
|---|---|
| Box jump → sled push | Does loaded horizontal drive over meters belong in place of landing and vertical power reps? |
| Broad jump → assault bike sprint | Define interval duration, effort and recovery. What keeps horizontal power in the week? |
| Jump squat → trap bar jump squat | Define prerequisites, load, landing safety and supervision for a loaded jump. |
| Lateral bound → ski erg sprint | Which lateral drill was intended? Where would frontal-plane control stay in the plan? |
| Med ball slam → battle rope slams | Define repetitions versus time, arm cadence, fatigue limit and rest. |

## Refresh the list

Run `bun scripts/equipment-audit.ts` locally and paste its tab-separated output into a spreadsheet. The report reads the local seeds and templates and lists all 201 movements, slot counts, warm-up pool membership, dose kind for main work, missing items with no options and with every Home option, demo clip and approved targets. Filter for nonzero main or warm-up slots and a nonempty missing item. On December 23, 2026, 56 of 85 distinct main movements and 5 of 36 distinct warm-ups needed extra equipment. With all eight options selected, 18 main movements and no warm-ups still need other gear (a barbell, rack, trap bar, cable machine, sled, conditioning machine, ankle anchor or incline bench). Templates and current production assignments may differ.
