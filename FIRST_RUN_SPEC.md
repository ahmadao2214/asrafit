# First Run: one intake, start to finish

What Azhar agreed on December 21 and 22, 2026. It replaces the first-week reveal planned earlier. See `SPEC.md` for the wider redesign.

## The stage

The question gets the screen. One overlay stays up through steps 1–5 (`components/screens/onboarding/FirstRunStage.tsx`): the scorebug, with Back in its step tile (`‹ 2/6`). Nothing else sits above the question: no Back row, no court, no logo and no sport mark. The AF logo is on the opening screen.

| Step  | Question                                                                              |
| ----- | ------------------------------------------------------------------------------------- |
| 1     | Sport                                                                                 |
| 2     | The date they train for                                                               |
| 3–5   | Days, equipment, then years of training, birth month and year, and an optional gender |
| FINAL | Your plan. No stage: one athlete performs the three phases                            |

- On a 390 × 844 phone at standard text, steps 2–5 fit without scrolling and step 1 shows all eight popular sports and the search.

## The scorebug

- An answered cell is a button that opens its question. The current step and unanswered cells are not. A screen reader hears "Sport, Basketball. Edit".
- Opening an earlier question loses nothing: later answers stay in the bar and stay tappable, and Continue goes on from there. When the question was opened from the finish, Done goes back to the finish.
- The step tile is Back: one step, or to the finish when the question was opened from there. On step 1 it goes to the opening screen. A screen reader hears "Back", then the whole bar in one line.
- Each cell has a fixed share of the bar, wide enough for its longest answer, so no answer moves another.
- It grows with the athlete's text size, and puts the answers on two rows where one line can't hold them.

## The questions

- **Sport**: a tap draws that sport's icon on in the marker, its lines first and then solid, while the last one fades back to its outline. With Reduce Motion both change at once. While a phone's keyboard is up, the search field stays at the top and its matches show above the keyboard.
- **Date** asks "What date are you training for?". The line under it is "Your next competition, a tryout or another big day", in the sport's own word for an event; General Fitness has no line. Nothing comes picked, and Continue waits for an answer. A picked date is circled in marker, like the answers on step 5. "No date yet" is an answer too, and gives the 12-week plan.
- **Equipment** is Bodyweight, Some equipment, Full gym, in that order. Bodyweight and Full gym take one tap. A line under the title says it can change for any workout. Some equipment opens the gear list; saving it shows a count and Edit. The page never grows, so Continue stays put. Only Bodyweight moves, with the app's own exercise figure doing a push-up. A device that can't draw the figure shows a still of it.
- **Birth month and year** are two fields. Each opens a sheet: twelve months, or the years from this one back 120. A pick closes the sheet. Neither starts on an answer, and nothing says why they are asked. They stay in memory, never in the draft, logs, network or session replays; only the age group is kept.
- **Gender** is one row under the title "Gender", and Continue never waits for it. Screen readers hear "You can skip this".
- **Experience** is two questions with three answers each: under 1, 1–2, 3+. A marker circles the answer. A new sport clears the sport answer and keeps the strength one.
- **Days** is only the days and where the week's workouts land. A line under the title says the order is an example and that workouts can move later. The plan's length waits for the finish.
- **Your plan** says "12 weeks to March 20" (the athlete's date, with no year) only when the last workout lands before that day; otherwise, and with no date yet, "12-week plan". The three phases carry no dates there. Preview Week 1 lists them under "Your phases" with weeks and dates ("Wks 1–4 · Dec 23–Jan 19"): Build and Train in whole weeks from the first training day, Sharpen ending on the final workout. No session totals. Edit answers shows sport, target date, days, equipment and about you. Each row opens its question, and Done comes straight back.

## What the answers do

- Years in the sport set the level and dose, as before.
- The strength answer is only stored. It changes no level, plan or dose. `saveStrengthTrainingExperience` records it on the intake after `completeIntake` succeeds. If that fails, the plan is still saved.
- `equipmentSetup` is what the program gets. The draft also keeps `equipmentPreset` and `homeGear`, on the device only, so the step reads back as it was left.
- A draft from an earlier version resumes where it was. With no equipment answer it goes to that question. With no strength answer it can still be saved from the finish.

## Rollout

The app always sends `expectedClerkId`, and an older backend refuses it, so [don't roll Convex back past it](docs/BUILDS.md#how-far-back-convex-can-go).

## Telemetry

- Step `equipment` has index 4; `about` is 5 and `reveal` is 6. Key funnels on `step`.
- `first_run_step_advanced` from equipment carries `equipment_preset`, never the gear.
- Changing an answer from the finish sends no step events. The strength answer is never sent.

## Verification

`bun run test:ci`, `bun run typecheck`, and the `first-run` journey. Check the keyboard on iPad with `.maestro/native/save-plan-keyboard.yaml`. Use a test account for every sign-up.
