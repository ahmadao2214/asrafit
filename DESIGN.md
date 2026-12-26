# Design

The rules the code can't show. Colours, sizes and durations live in the files named below; where this page and those files differ, the files are right.

Colour comes from `sportTheme(sport, scheme)` in `lib/sportTokens.ts`, which returns the same colours for every sport: one accent, Ember, on a neutral `chalkboard` or `whiteboard`. The sport changes the court, the sport mark, the equipment mark and the words, never the colour, and there is no setting for it. A raw hex in a screen is a bug.

The phase words are Build, Train and Sharpen, in that order (GPP, SPP and SSP in the code). A phase has no fill.

Season length, price, and what comes after the first game are undecided. Do not write them into a screen.

The Figma file `gK252qSTkr3F7wLEyHXFZ6` holds the design intent for three sports and is frozen. It still shows the old colour per sport.

## Colour roles

`sportTheme` returns these six roles and no others. Each role is a colour (`Token`: OKLCH plus `hex`).

- `marker` — the pen, in the accent: `#fb5d35` on a chalkboard, `#a92f0d` on a whiteboard. Use it for the route, the athlete dot, the chosen item (a selected day, a selected radio, the active tab), Program’s Back to this week, the dot on App settings’ What’s new row, and on History the chosen week, this week’s dot, the lifts’ lines and ticks, and its text actions (Show all, Choose, Done, ‹ History), Program’s See in History, on Program’s month the phase the athlete is in, the box to agree on Save your plan with its line, the picked part of the position field, and one or two things in the scene on History empty. Those last two are the only places it fills an area. Use it nowhere else.
- `boardSurface` — the board surface, the ground of a board screen, and the ground of a play still. It is neutral and carries no accent: `#181512` on a chalkboard, `#f4f1ee` on a whiteboard.
- `ink` — neutral dark. Words on a whiteboard. The filled-button label on a chalkboard.
- `chalk` — neutral light. Words on a chalkboard. The filled-button label on a whiteboard.
- `button` — the neutral button, the one filled button’s face. On a chalkboard the face is `chalk`. On a whiteboard the face is `ink`.
- `instrumentBackground` — the ground of an instrument screen, and the fill of a sheet.

One allowance, where a phase is drawn: `phaseMarker(sport, scheme, phase)` in `lib/sportTokens.ts` gives the accent three strengths, one each for Build, Train, and Sharpen (never a phase fill, ≥ 4.5:1 against `boardSurface`). Train is `marker` itself. On a chalkboard the three are `#e74416`, `#fb5d35` and `#fca48d`; on a whiteboard, `#c53911`, `#a92f0d` and `#6e1c05`. `lib/__tests__/sportTokens.test.ts` checks them. `sportTheme` keeps its six roles; `phaseMarker` is not a seventh. Two places use it: the strip under History’s weeks and each phase’s line on Your plan. A locked phase is in the words at 0.72 instead.

Words on a screen are `chalk` when `scheme` is `chalkboard` and `ink` when `scheme` is `whiteboard`. Call that pair “the words.” The filled button’s label is the other neutral: `ink` on a chalkboard, `chalk` on a whiteboard.

## Type roles

Two faces: Barlow Condensed (`$display`) for the Display title and the big numbers (Today's readouts, the seal, a load being edited, a lift’s weight in History), and Plus Jakarta Sans (`$body`) for everything else. Do not add another, and don't use `$heading`: it is Bebas Neue, the old face. The First Run's opening may draw a word or two by hand as the board is drawn; that drawing is not a typeface. Sizes are `TYPE_SCALE` in `lib/typeScale.ts`.

| Role       | Face                       | When to use                                                   |
| ---------- | -------------------------- | ------------------------------------------------------------- |
| Display    | Barlow Condensed           | The one screen title                                          |
| Title      | Plus Jakarta Sans Bold     | A person’s name, or a detail screen’s heading under the title |
| Section    | Plus Jakarta Sans SemiBold | A group of content on a screen                                |
| Body       | Plus Jakarta Sans          | Values, rows, and controls                                    |
| Supporting | Plus Jakarta Sans          | A secondary line under a row or value                         |
| Caption    | Plus Jakarta Sans          | A nonessential note. Never below 12                           |

Numbers the athlete counts (a week, a load, reps, a set index) use tabular figures.

## Text size

Text follows the phone's text size, up to a cap per role: `MAX_FONT_SCALE` in `lib/typeScale.ts`, which also says why each cap is where it is. Every system type component carries its cap by default. A caller passes its own `maxFontSizeMultiplier` only with a reason in a comment.

At the capped size, no word breaks mid-word. A layout that can't hold its words changes shape instead of shrinking or clipping them:

- A label and its value that no longer fit on one line put the value under the label (`RecordRow`). Profile's three max tiles become one row per lift.
- A value and its unit, and “+ Add max”, never split.
- Only a tab label and a filled button's label may shrink to fit. They stay on one line. Android has no floor for that shrinking, so keep them short.
- A single token longer than its line (an address, a very long name) wraps inside its container.
- Truncate only where the whole string can still be read (the email row: tap to see all of it).

To preview system type at a larger text size, wrap it in `TextScalePreview` (`components/system/textScale.tsx`).

## Which screen

A board screen answers yes to “is the athlete looking at the play?” Its ground is `boardSurface`. `SportBoard` (`components/board/SportBoard.tsx` and `lib/sportBoards/`) draws it. The stroke is `marker`. The athlete’s mark is a plain dot filled with `marker` and no number.

An instrument screen’s ground is `instrumentBackground`. One neutral button uses `button`. It has no `svg`, no route, and no court.

**Board screens**

- **First Run.** The question gets the screen. Only the scorebug sits above it, with Back in its step tile: no court, no logo, no sport mark. An answered scorebug cell opens its question.
- **Sport.** The sport question. A tapped sport is drawn on in `marker`, then makes its sport's own move once and stops: a football spirals, a golf ball is hit off its tee (`lib/sportIconMoves.ts`). Whatever flies off leaves by the tile's edge.
- **Position.** Only for a sport that asks, right after it. The sport's own field, drawn in the words, with a name on each part. A tap picks the part it lands in: `marker` spreads from the finger to fill it, and the sport's ball travels to its name with that position's own move, such as a set for a setter or a slap shot in ice hockey (`lib/positionMoves.ts`). Its finer words show under it. A sport with no field, and any sport at a text size too large for the field, lists the names in capitals, and the sport's icon travels between them. “Not sure yet” sits under both and is an answer. A new tap takes the ball from wherever it is. Under Reduce Motion, and for a pick by key or screen reader, the fill and the ball are just there.
- **Date.** “What date are you training for?”, with the sport's own word for an event in the line under it (General Fitness has no line). A calendar, with no week-count chips. No date comes picked: Continue waits for a day, circled in `marker`, or “No date yet”.
- **Days.** The days question and the week's workouts. No plan total.
- **Equipment.** Bodyweight, Some equipment, Full gym. Gear is picked on a sheet.
- **About.** Years in the sport and years of strength training, each circled with the marker, then Month and Year fields that each open a sheet. Gender comes last, in one row, and can be skipped.
- **History empty.** Before the first finished workout. One small 3D scene for the sport (in martial arts, for the athlete’s style: striking, grappling or mixed; in track, for a jumper: the high jump), on the board’s own ground, that answers a finger: a drag or a tap plays its joke, and it puts itself back. It is lit in flat paper colours with a chalk outline, and `marker` is its one accent. Under it, centred: “No workouts yet” (Display), the scene’s one dry line, and Go to today’s workout at the bottom. When the joke lands, the line changes to its second one, with one buzz. Nothing explains how to play it, and it makes no sound. What moves by itself slows to a stop when nobody has touched it for about a minute, and a touch starts it again. Under Reduce Motion nothing moves by itself. Where nothing can draw it, the sport’s mark stands there still, over “Finish a workout to see your sets, reps and time here.” A sport the app doesn’t know gets General Fitness. No court. `lib/historyToys/words.ts` holds the words, `lib/historyToys/scenes` one file for each scene. A position gets its own only where the sport’s scene isn’t theirs.

**Instrument screens**, none of which draws a play unless its line says so

- **Splash.** Start on plain Basketball Chalkboard. Draw the AF outline in chalk, then use Daybreak + Handoff into Today.
- **Your plan.** One athlete performs the three phases, about half the screen tall, with no court. Under it: the position alone, or category and level without one, the plan's length, one line that follows the move, and a line for each phase that fills with it, over its name. Save stays at the bottom, over Preview Week 1 and Edit answers, each a sheet. The phases' dates are on Preview Week 1 only.
- **Today.** The Today scoreboard, or the streak once the day is done or on a rest day (both below). No play and no court. The date is the heading, in Overline. No plan week (Program has it), no phase word on the board or the heading, no week bars. The only lines that name a phase are the check-in card (“Your Build phase is over”, “A 3-step check-in unlocks Train”, “Start check-in ›”: one bordered card, pressable end to end, the action in `marker` text, never a fill) and the locked line (“Unlocks after your Train check-in.”), because there the phase is the news. The tab bar opens Program.
- **Program.** The Program tab: two views of one schedule, Week first, with the Week | Month switch at the top left and the feedback flag at the top right. Every visit opens on this week. Week is its dates between two arrows, then where it is in the plan (“Sharpen · Week 2 of 4”; a week that holds the end of one plan week and the start of the next names both, “Build · Weeks 1–2 of 4” or “Build week 4, then Train week 1”), then seven rows, Sunday to Saturday, each workout with a grip and Move. On another week, “Back to this week” in `marker` takes a row that is always there, so nothing moves; right after the First Run saves, the same row says what is up next. A locked phase’s week says when it opens, and its workouts are muted but still open. Month is a wall calendar the athlete crosses off: a hand-drawn cross for a finished workout, one stroke for one not finished, a drawn ring on today, and the workouts ahead, each its first word on a soft tile where its cross will land, fainter when it can’t move. Where a phase starts, its name sits on a thin line over that week, with a lock while it is locked. The phase the athlete is in is the one in `marker`: its name, its line and its tiles. Every other phase is in the words, and so are the crosses and the ring. Under the month, the tapped day: its date, then each workout. A finished or unfinished one is History’s row, without the date, and opens as it does there; under them, one See in History in `marker`. A workout being moved: its own day and the one under the finger take a 2pt `marker` outline, days that take it a dashed hairline (the outline stands in for the tile), and the rest of the month fades to 0.4. One line docked over the tab bar says “Pick a day for …” with Cancel, or why a move didn’t happen.
- **Workout.** One list, one clock, one button. Before Start all of it can be changed: a tap opens an exercise in place, a held grip moves it, and the clock under the list sets the time, which the exercises follow. The clock is a strip that opens to a full one. Its drum is dark steel on both boards. What the app adds to fill a longer time has its sets on `marker`, and so do the time, the drum’s marks and the OVERTIME sign from 90 minutes: in overtime, `marker` is the overtime colour. What the athlete set has a thin outline in the words colour instead. Once started, or while locked, the same rows are only read. Each exercise stands beside a 46 pt picture of the exercise: the app’s own figure, still, in the athlete’s skin tone (`ExercisePicture`). The review and the warm-up lists use the same pictures. The name says it, so the picture is never read aloud, and an exercise without one keeps the empty tile.
- **A workout with their own weights.** At home, once they saved what they own, a row draws its weight after the rest: a flat dumbbell or kettlebell, Ember on its faces, drawn to one scale, then “25 lb × 2”. Where theirs is lighter than the lift wants, a thin outline of a bigger one stands behind it. That outline is the only mark, and no sentence explains it. The sets and reps then hold a range, “4 × 8–20”. An open row has their shelf: all they own end-on in gray, the one to take in colour with its weight under it, and a dashed outline with “Plan 40 lb × 2” where it is too light. At the gym the row is words alone. An exercise the app changed for their weights carries no label: Swap has the one it replaced first. Read aloud: “25 pounds, two of them, the plan wants 40”.
- **Exercise detail.** One lift.
- **Execute.** The lift, the set, the reps, the load. No court.
- **Set edit.** A sheet on Execute. No court.
- **Finish.** One picture across the whole `instrumentBackground`, chosen once as the screen opens (`lib/finish` works them out, `components/finish` draws them). An ordinary day is the **Bump**: the athlete's fist, in their skin tone and an Ember wrap, meets the coach's in an Ember burst and flying chalk. In General Fitness an ordinary day is the **Jar** instead (`lib/liveMoves`): the app's athlete, whole and in their skin tone, wrestles a stuck pickle jar until the lid pops, with their fire behind them, then holds the next jar, a size bigger. Where the phone can't draw the athlete, it is the Bump. More weight on an exercise than ever logged on it is the **Drop**: a loaded bar falls, breaks the floor and settles in its chalk. The last planned workout of a week is the **Pour**: a striped cooler goes over and the drink rises under the words with ice in it. The Pour wins when both happened; when it isn't known in time, it is an ordinary day. It never counts a first time, the same weight for more reps, an assisted lift, or a suggested weight nobody logged. Chalk stays chalk on the whiteboard: dark marker splatter read as blood. Each plays once in about two seconds, the Jar in about three, with one haptic on the hit, then rests. Under it: the workout's name, one line and Done, which is neutral and works from the first frame. The line says what the picture is for: “45 min · 16 sets · 185 lb top set”, “Back Squat · 155 lb, up from 145” (the heaviest, when several went up), “Week 3 complete · 4 workouts” or “Week 3 complete · Back Squat 155 lb, up from 145”. On the drink, the words and Done take the other board's colors. A tap bumps, drops or tries the lid again, a finger wipes the chalk, turns the lid, pulls the bar up and lets go, or sloshes the drink; nothing on screen says so. Under Reduce Motion the finished picture is simply there. No stats boxes, list of lifts, seal or confetti: History has the full workout. Not its own route.
- **History.** Progress on one screen. One Display line on top: this week (“1 of 3 this week”), or a picked phase (“11 of 12 in Train”, with Show all). Under it a column a week, scrolling sideways: a hand-drawn cross for a finished workout, from the bottom up, one stroke for one not finished, a dot for one still short of the week, and a `marker` dot under this week. All in the words colour (chalk with skips on a chalkboard, clean ink on a whiteboard), and the chosen week in `marker`. A strip of the phases runs under the weeks, and picking a phase fades the rest. Then the chosen week’s workouts, by day and length, and the athlete’s lifts: each name with its latest weight and gain over a hand-drawn `marker` line on the same weeks. The one motion is today’s cross drawing itself the first time it is seen; still under Reduce Motion. No streak, total or average, no colour for a missed week, no play.
- **Lift, from History.** One lift’s line, large, over History, with ‹ History to go back. The weight on the chosen workout at 48/52, what it took and how far it is up, then the line between three round weights with a dot on that workout, the same ruler, and that workout’s row. Tap or slide along the line to read another.
- **Choose lifts.** A sheet on History: every lift with a weight logged, most weeks first, each with a drawn tick in `marker`. A tick saves at once.
- **Reassessment.** The result in words. When the athlete moves on from a new phase, the next leg draws on this same screen. That moment is not a second route.
- **Understanding your numbers.** The expanded section. Not its own route.
- **Training Science.** Phases are the words Build, Train, Sharpen.
- **What’s new.** Words only: days, then a title and one line each. Nothing to press but Back.
- **Max sheet.** A sheet on Profile.
- **Training days sheet.** A short sheet on Profile, opened by the Training days row. The First Run's seven day tiles, Monday first, a chosen one outlined in `marker`; one line once they change, “Starts Dec 29”; Save. No workouts, totals or explanations: Program shows those.
- **Training equipment sheet.** A sheet on Profile. Gym, Home or Bodyweight, and at Home the gear. Dumbbells and Kettlebells each get a row once picked, with what the athlete owns (“5–50 lb”) or “Add weights”.
- **Rack.** A page of that sheet for each kind (`components/equipment/`). Every weight has its place on a shelf: faint until it is theirs, then the drawn dumbbell or kettlebell, put down with a puff of chalk. A tap takes or returns one, a slide across takes a run, and a pair stands one behind the other. Above the shelves, what was last touched and Pair | One. A fourth shelf comes once they own the heaviest on the third. The lowest shelf holds the adjustable dumbbell, which opens its own page with one line and two ends, and Other weight. Kettlebells switch between lb and kg. The rack's steel is the app's own blue in both looks, with `marker` only on the row and the range.
- **Position sheet.** A sheet on Profile the height of the screen, opened by the Position, Event or Style row under Category. The First Run's field again, one line that says what a change does, in room kept for it, and a button named for the result: Switch my plan, Save, or Keep my plan.
- **Settings.** Appearance is Use device, Whiteboard or Chalkboard.
- **Paywall.** A still of the athlete’s play, on the instrument ground. The still’s own ground is `boardSurface`.
- **Save your plan.** A sheet over the finish, as tall as what it holds. Its title is in Display, like the questions before it. Google and Apple keep their own white buttons on both grounds (`components/brandColors.ts`, the only place those hexes appear), and email is an outline; none is ever greyed out. Under them, one box and one sentence, with its three documents linked. The box, its check and the line “Check this box to continue”, which shows when a button is tapped first, are in `marker`. Email, name and code are steps of their own, each with one filled button.
- **Sign in, Check-in, Profile.** Nothing beyond the instrument rules.

The First Run draws no play, and changing an answer never adds a screen. Execute and Set edit never get a court. No empty state draws a court.

## The Today scoreboard

Today is one board on the instrument ground that follows the day like a broadcast graphic. The component is `Scoreboard` in `components/screens/training/TodayScoreboard.tsx`, used by `TodayScreen` and `TodayPausedScreen`.

The board's face is `boardSurface` with one 1px hairline in the words at 0.72. It draws no court and no play. Its rows, top to bottom, each split by the same hairline:

1. **Status strip**: before a workout, the streak (below). While a session runs or is paused, in a locked phase and with no program, one tag, uppercase Overline, as an outline in the words, except LIVE (below).
2. **Title row**: the workout's name, the screen's one Display. It wraps by word and is never cut or shrunk. While a workout is there it is a button into the workout detail, with a chevron.
3. **Readouts**: one or two numbers side by side, an Overline label over each. Tabular, each digit in a fixed cell, both at one size set by the wider. A clock past an hour steps down on its own to stay inside its cell. They don't grow with Dynamic Type (they are already the largest type on the screen). Labels and every other line do.
4. **Ticker**: one Overline key and one line of Body, SemiBold.
5. **Warm-up row** (a workout to do only): “Warm-up” and its summary, opening the warm-up sheet over Today.

| State           | Tag                     | Title                                                  | Readouts                       | Ticker                                                                                  | Under the board                                                                                                               |
| --------------- | ----------------------- | ------------------------------------------------------ | ------------------------------ | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Workout to do   | none: the streak, small | the workout                                            | Exercises · Minutes            | the sport's start word and the first lift (“Tip-off · Back Squat first”), or “First up” | Start Workout, then Up next (two sessions)                                                                                    |
| Session running | LIVE (filled)           | the workout                                            | Clock (ticking) · Exercise 3/5 | Now · the next lift                                                                     | Resume Workout, Discard workout (asks first)                                                                                  |
| Session paused  | PAUSED                  | the workout                                            | Clock (still) · Exercise 3/5   | Next · the next lift                                                                    | Resume Workout, Discard workout (asks first)                                                                                  |
| Done today      | none: no status strip   | the workout; no Done word, the title's label says Done | Time · Exercises 5/5           | none                                                                                    | View Workout, then Up next. While a check-in waits: NEXT · the next phase's first week, dimmed, “Unlocks after your check-in” |
| Rest day        | none: no status strip   | Rest day                                               | Next · FRI 27 · Exercises      | Next · the next session's name and minutes; the ticker is a button that opens it        | After that: the session after it. The next session is on the board, so the list doesn't repeat it.                            |
| Locked phase    | PREVIEW                 | the workout                                            | Exercises · Minutes            | Locked · the reason                                                                     | View Workout, then Start check-in as text                                                                                     |
| No program      | NO PLAN YET             | Complete your setup                                    | none                           | none (one line under the title)                                                         | Get Started                                                                                                                   |

Done and Rest day are boards only while there is no streak to show. With one they are the streak on Today. A workout to do with no streak has no status strip either: Start Workout already says it hasn't started.

Done and Rest day are the server's answer (`getTodayWorkout`: `done`, or no workout), never worked out from the session. Up next lists the unfinished workouts in date order, a missed one first, then one still due today (“· Today” after its size), then later ones. It leaves out only the exact workout on the board. A date a week or more away names its month too; on the Rest day board the month takes the weekday's place (“Next · DEC 7”).

Running or paused is read from the session: `pausedAt` set means the athlete paused it. A session left running (the app was closed mid-workout) reads LIVE.

The sport's word for starting (Tip-off, Kickoff, First pitch) lives in the ticker only. The button always says Start Workout.

Two allowances, on Today's board only:

- **Readout numerals above the Display size**, sized to fit their cell at the phone's width. The title stays Display.
- **The filled LIVE tag.** `marker` fill, with its label and dot in the filled-button label colour, only while a session is running. Every other tag is an outline. Nothing else on Today is filled with `marker`.

The date is the screen's one heading; the board's title is read as text. The readouts read aloud as words (“Exercise 3 of 5”, “Clock, 18 minutes 42 seconds”). A running clock's label holds minutes only, so it changes once a minute.

The board rises in once, all inside 600 ms, and again for the parts that change with the state. The button is there from the first frame. Nothing moves at rest except a running clock's digits. Reduce Motion shows the final state.

## The streak on Today

The rule and the order it ships in: `docs/streak/SPEC.md`. The component is `components/screens/training/TodayStreak.tsx`; the picture is `StreakPicture` (`components/streak`, `lib/streakPicture`).

- **Before a workout**: the picture at 104×68 at the top of the board, then “6 weeks” in Display. The strip is 76pt tall. Today waits for the streak before it shows the board, so nothing moves. With no streak and no day trained this week there is no strip.
- **Workout done**: no board and no button. The picture runs edge to edge, 220 to 340pt tall by the phone's height. Under it the number at 56 with “weeks” in Display, a row with a tick and the workout's name that opens it, and the next workout.
- **Rest day**: the same, still, over “Rest day · Up next” and that workout. With no streak and no day trained this week it is the Rest day board.
- **On hold** (hurt or away, a switch in Profile): only this, whatever the day. The athlete sits by a small campfire, with the sport's ball beside them. Under it the number, “On hold” in Supporting, and the one button, “I’m back”.
- **Asked once** when the fire went out: “Were you hurt or away?”, with Yes and No as text beside it, over the board.
- **Words.** Before the first week there are none. The athlete or the ball stands alone: nothing burns, and nothing is drawn where the fire will be. A move that ends strikes one small spark there, or one on each side where both sides end the move, gone in under half a second. It is flint to the first week's fire, and it never grows. After a short week, in `marker`: “Train or it goes out”, or “One more keeps it” once the athlete has trained that week. After two: “Light it again”.
- **Motion.** The picture plays its move once per finished workout, in a few seconds, then holds still. It waits until Today is in front, and a check-in comes first. The rating request waits for the next visit. Reduce Motion shows the final picture.
- **Play.** Once its move is over, the big picture answers a finger. The ball: a tap bats it up, a drag carries it, and let go it flies and bounces off the edges of the screen, the chalk line and the number, then goes back to its place. The athlete: a tap does the move again, holding winds them up, and letting go does it with all of that, a kick or a lift pulled back by hand, laps off one side of the screen and in at the other, a tuck that goes higher and turns more. The ball flies in front of the words; the athlete's fire rises behind them. The longer it is held, the bigger and whiter the fire. Before a fire burns, and after it went out, what it throws up is chalk, and nothing trails it. Before the first week a play also ends in the one small spark; under quick taps it waits until they stop. Nothing on screen says so. Off on hold and under Reduce Motion. The code is `lib/streakPicture/toy`.
- **General Fitness carries a sofa**: two of the app's athletes, a seat for every week, ten at most, each with their fire behind them. After a workout they heave it over their heads, and a kept week drops in another seat. With the fire out they sit on it. Before the first week nothing is behind them, and their move and every play end in the one small spark, at their heels. The big one answers a finger (tap, hold, drag, flick) once it is still. Nothing on screen says so, it never changes the streak, and Reduce Motion turns it off. On hold it is the campfire, like every sport.
- The fire trails what moves and never covers the athlete. It is always the app's own figure, never another drawing of a person. Without WebGPU the fire and the number are there without the athlete.
- The number is the one allowance above the Display size here. The picture and its words read as one line: “Streak: 6 weeks. Train or it goes out”.

## Button

One filled button is the one action on the screen. A second action is text in the words colour: no fill, no stroke.

The face is `theme.button`. The label is `theme.ink` on a chalkboard and `theme.chalk` on a whiteboard. Height is 48. Radius is 14. A control is at least 44pt tall.

While it waits, the button keeps its size and its label, and a 4pt line in the marker runs along its foot, once every 1.5 seconds. Under Reduce Motion it shows words instead, such as “Saving…”. The app has no spinners.

```tsx
const theme = sportTheme('basketball', 'chalkboard')

<button type="button" style={{ background: theme.button.hex, color: theme.ink.hex }}>Log Set</button>
```

```tsx
const theme = sportTheme('basketball', 'chalkboard')

<button style={{ background: theme.marker.hex }}>Log Set</button>
<button style={{ background: '#2563EB' }}>Log Set</button>
```

The second block is wrong: `marker` is the pen, and `#2563EB` is a raw hex.

A chosen item uses `marker` as a stroke or as the label colour. It does not get a second filled button.

## Not colour roles

Muted text, dividers, the sheet ground, and the tab bar are not tokens. Use the words, or a ground that already exists.

- Muted text is the words at opacity 0.72. Use it for Supporting lines, section labels, and the key in a fact pair. The headline, the filled button’s label, and a number the athlete lifts to stay at full opacity. On both schemes it stays above 4.5:1 on `boardSurface` and on `instrumentBackground`. This opacity and the others here are constants in `components/system/tokens.ts`.
- A divider is a 1px line in the words at opacity 0.72. Same line weight on a board and on an instrument. It is not a gray.
- The sheet ground is `instrumentBackground`. Radius is 16 (`RADIUS_ROLES.sheet` in `lib/spaceScale.ts`). The scrim behind the sheet is not a token: on a chalkboard it is `instrumentBackground` at opacity 0.72, and on a whiteboard it is `ink` at opacity 0.72. The grab is the words at opacity 0.4.
- The tab bar is not a token. It has no fill of its own. It sits on the screen’s ground. The four tabs are Today, Program, History, and Profile, and only those screens carry them. The active label is `marker`. An inactive label is the words at opacity 0.72.

Status is not a colour role. The one exception is Today's LIVE tag (see The Today scoreboard). On the drawing, done is an X in the words colour. On a set row that already carries a check, the check alone marks Done visually (VoiceOver still hears "Done" from the row label); where a row has no check, Done is the word Done in the words colour. Do not paint a status green, and do not invent an amber or a red. Due and missed stay words until a founder nod adds a role to `sportTheme`.

**One control per action, one signal per state.** Never put two affordances inside one tappable container (e.g., no pencil icon beside an "Add load" cue on the same set row), never repeat a secondary action in two places on one screen, and never pair a redundant status word with a glyph that already communicates that state.

Chalk texture stays at 5% or less. A label that crosses a line gets an opaque halo of `boardSurface`.

## Motion

Durations live on `MOTION` in `lib/motion.ts`.

- Draw-on is 480 ms, ease `cubic-bezier(0.45, 0, 0.25, 1)`, for one leg. The next leg starts after 442 ms. Three legs take 1364 ms.
- A control already on screen is 180 ms, ease `cubic-bezier(0.65, 0, 0.35, 1)`. Repeated feedback stays under 300 ms.
- Reduced motion is 0 ms. The board is already drawn, fades included. `button.press` animation is `none`.
- Bounce is 0.

One quiet move per action. The First Run finish, the first-game payoff and the end of a workout are the only moments that may run longer than a single leg.

## Loading

A wait shows one thing, and nothing at all for its first 450 ms (`LOADING_MARK_DELAY_MS`), so a fast load never flashes.

- **Skeleton**: Today, Program, History and Profile, whose layout is known before the data. Built from `components/loading/Skeleton.tsx`, on the screen's own frame, ground and spacing, so the content lands where its shape was. Shapes are the words colour at 0.12, outlines at 0.18; no accent and no shimmer sweep. They breathe between full and half strength, and stand still under Reduce Motion.
- **Loading mark**: every other full-screen wait (`LoadingScreen`). One pen draws the athlete's sport mark, or the AF when no sport is known: the outline as three lines side by side, the details as the pen passes them. Deep Ember, chalk and Ember follow each other, then the board is rubbed clean, every 2.5 seconds. Chalk on the chalkboard, a chisel-tip marker on the whiteboard. Under Reduce Motion the finished mark stands still.
- A screen that already has its content keeps it while it refreshes.
- A screen reader hears one line ("Loading your history…"), never the shapes.
- Change a tab's layout and you change its skeleton in the same pull request.

## A screen that didn't load

`FailedScreen` (`components/failed/`) is every screen that fails in the app: a tab, a workout, the First Run, a reassessment.

- **The picture is the athlete's own kit, broken**: a flat ball beside its pump, a snapped stick, a sunken lane rope. Every sport has one (`lib/brokenKit/`), drawn with the loading mark's chalk or chisel tip, Ember for the kit and the words colour for what is around it. A kettlebell on its side stands in while the sport is unknown. No faces, no warning signs, no bug.
- It breaks once as the screen opens, then rests. **"Try again" mends it**, in 1.6 seconds, and only then asks again. Under Reduce Motion the broken kit stands still and "Try again" asks at once.
- Under it, in order: what didn't load, one line about what is safe, "Try again" as the only filled button, the way out where there is no tab bar, then "Report a bug" as plain text.
- A screen reader hears the words, never the picture.
- A new sport needs its kit: the typecheck fails until it has one. Preview all of them at `/dev/loading-mark?view=failed&sport=tennis`.

## Instrument screen

Execute is the instrument. Copy these roles. Add no court.

```tsx
const theme = sportTheme('basketball', 'chalkboard')

<main style={{ background: theme.instrumentBackground.hex, color: theme.chalk.hex }}>
  <h2>Execute</h2>
  <p>Back squat</p>
  <p>Set 2 of 4</p>
  <p>6 reps</p>
  <p>135 lb</p>
  <button type="button" style={{ background: theme.button.hex, color: theme.ink.hex }}>Log Set</button>
</main>
```

## Slots

A drawing uses `SLOT_TABLE` in `lib/drawingSlots.ts`: surface, marker, finish and the athlete dot, plus a ball where the sport has one. Every seeded sport has its own playing surface. A sport that scores finishes by scoring (hoop, goal, endzone, home plate, net). Any other finishes on a line (track, pool, mat) or a flag (running, golf), and carries no ball (except golf).

The ball and the sport mark are the sport's own drawing, in one colour: the ball is filled with the words, with its seams cut out in `boardSurface`. A sport mark moves only in the First Run's sport step and the position picker, once for each pick. Everywhere else it is still.

## Read aloud

Each board reads aloud as one plain sentence. The drawing is hidden from the screen reader. A marker move is announced once. No answer or status is shown by the drawing alone. Nothing on the drawing is tappable by itself.

## App icon and launch

Use the filled AF on the board `#1b1511` for the icon. Its F is the app’s accent, Ember. The icon and the launch art are part of the installed app, so changing them needs a native build. The launch uses the same contours and F on the darker instrument ground. Keep the native background plain until the first stroke. The drawing can begin while the screen fonts load. Keep the interiors open. Reduce Motion uses the finished still outline.

On a cold signed-out launch, finish the drawing across the redirect and settle it onto the welcome screen’s mark over 180 ms. Keep the ASRAFIT wordmark and the landing page headline still. Set “Earn your spot.” in the same colour as the F and “Keep getting better.” in muted text. Both use the regular 14/20 supporting style.

If Today arrives before the 660 ms drawing ends, show it immediately. Otherwise the upper arm lifts and the lower arm lands on the visible Start Workout button over 180 ms. Keep the button live and visible from the first transition frame. Use Daybreak alone without a visible target. Skip the exit for sign-out, resumed intake steps and paused workouts. Deep links and warm returns bypass the sequence. Sport and appearance choices in the app stay independent.
