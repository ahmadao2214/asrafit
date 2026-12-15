# Today: three directions

## Decision (2026-11-30)

**Scoreboard.** The owner tried all three directions on the simulator, and the
Poster's tuning tool (one dial per bent rule, presets, hold-to-compare), then
chose: "I think scoreboard is the best." The Scoreboard is now the Today screen
in every state, and the system's Today pattern: DESIGN.md, "The Today
scoreboard". My earlier recommendation (Play) and his first reaction to stills
(the Poster) both lost to what he chose after using them.

What shipped (`components/screens/training/TodayScoreboard.tsx`, used by
`TodayScreen` and `TodayPausedScreen`, fed by the real `useTodayScreen` model):

- PRE-GAME, LIVE (filled, clock ticking), PAUSED (clock still), FINAL, OFF DAY,
  PREVIEW (locked phase) and NO PLAN YET, on one board under the date row.
- LIVE versus PAUSED is read from the session's `pausedAt`, so a session left
  running when the app closed now reads LIVE (the old card said "Paused").
  Server behaviour is unchanged; the auto-pause question is still open.
- The sport's start word stays in the ticker ("Tip-off · Back Squat first");
  the button says Start Workout.
- The title is the screen's Display in its own case (the lab's uppercase
  title broke the sentence-case rule), and a logged workout carries the word
  Done beside it, as every done thing in the app does.
- Two written allowances, Today's board only: readout numerals above 28pt (to
  88pt), and the filled LIVE tag while a session runs.

Kept from the lab: the board, the readouts over unlit 8s, the ticker, the
schedule rows (the next two sessions), the entrance (under 600 ms, nothing
moving at rest but a running clock).

Dropped: the phase word on the board's strip (BUILD), the Poster and the Play
(the court and the route stay off Today), the week ruler, the tuning tool, the
paused card's lift list and progress bars, the "See the exercises" link (the
title row opens the workout), and the button's fade-in (the one action is there
from the first frame). The lab itself (route, picker, Tune panel, stories) was
removed; what follows is the record of the exploration.


**This test decides which hero idea carries Today.** The winner becomes the
Today screen in every state (a workout day, a session under way, done for the
day, a rest day). Good parts of the other two can be folded in. Each direction
answers the same four states on the same data, with the same one action per
state, so only the hero differs.

The owner's prompt (2026-11-30): today's Today "looks kind of weird or
disjointed or empty", "should we even have a 'Today's Workout'? What should
this screen represent?", and "we're not being ambitious enough … creativity,
expressiveness, or boldness". The reference is the AHEAD app's home screen.
What we took from it: the screen is a poster for one fact, not a list of cards;
the day's state changes the light of the whole screen; type is the art; one
obvious action; the date is an instrument; a rest day is designed, not empty.
We did not copy its look.

## Tuning tool (Poster)

The owner loved the Poster and asked whether it matches the design system.
The lab is now a tool to settle that by feel: **how far the Poster bends each
rule, what it shows mid-workout, and what the hero says.** The settings he
lands on are what ships: the Poster takes them as props (`PosterSettings` in
`lib/todayLab.ts`), so shipping is deleting the panel and keeping the values.

**Open it:** long-press the date on Today (dev build). The lab opens on the
Poster with the Tune panel up. **Fold** shrinks the panel to its header so the
whole poster shows; **×** closes it (the pill's **Tune** brings it back).
Direction, State, Sport and Scheme are at the top of the dials.

**Read it:** the orange line under the title lists the rules the current
settings break, in plain words, live ("Breaks no rules: this is Today by the
book." at zero). **Hold to compare with Strict** shows the by-the-book version
while held. **Copy settings** puts every dial in one line on the clipboard (web)
or the share sheet (iOS/Android), e.g. `Poster · court Faint · type dimmed lines
(lines 40%) · headline 84 / big word 132 · accent Wash 45% by state · hero both
· date ruler · mid-workout route+clock · below Up next · entrance on`, then the
rules line. The last settings are kept across reloads (SecureStore on
iOS/Android, localStorage on web; AsyncStorage isn't a dependency).

**Presets:** *Strict rules* (every dial at what DESIGN.md allows today; built to
look its best, not sandbagged), *As built* (the Poster as first shown), *Boldest*.
Moving any dial after a preset shows *Custom*.

| Dial | Options | DESIGN.md rule it relates to | What it maps to in code |
|---|---|---|---|
| Court on the ground | Off · Faint · Full | Today has no court (Off) | `BoardField` under the poster at 0 / 28% / 60% line strength; Off is the instrument ground |
| Type on court lines | No backing · Dimmed lines · Solid backing | An opaque `boardSurface` halo where type crosses a line (Solid) | Solid: an opaque backing hugging each text block. Dimmed: a feathered band of the ground over the lines behind the type, at the line-strength slider. Only matters with the court on |
| Line strength under the type | 0–100% (Dimmed only) | Same | The band's strength: 100% leaves the lines as they are |
| Headline size | 28–96pt | The one Display is 28pt | The workout name's largest size; it steps down so the longest word always fits whole. The stats, schedule day names and the live clock scale with it (Title size at 28) |
| Big word size | 28–132pt | Same | REST DAY, DONE and the giant numeral |
| Accent light | None · Outline & labels · Wash | Marker marks chosen items and labels only, never a fill (Outline) | Wash: the sport colour as a gradient over the poster, strongest at the top; it also fills the LIVE tag. None removes the marker from the poster |
| Wash strength | 0–100% (Wash only) | Same | The workout-day wash; mid-workout runs warmer (×1.4) |
| Light changes with the state | By state · Always the same | none | By state: warmest mid-workout, out when done, the instrument ground on a rest day |
| Hero | Name huge · Giant numeral · Both | none (sizes are the headline dials) | Numeral: exercises or minutes at the big-word size, the name under it at 28pt |
| Date | Week ruler · Date row | One row: date left, week right (Date row) | The seven-day ruler vs the shipping Today's heading row |
| Mid-workout | Poster only · Play's route · Scoreboard's clock · Route + clock | No play on Today (route) | Route: Play's route drawn on the court behind the type, pen up to where you are. Clock: the LIVE tag, the active-time clock and "exercise 3 of 5" (then it replaces the stats) |
| Below the button | Nothing · Up next · Next two days | none | On a rest day, Up next grows into the next two days (the day's news), and those rows replace the "Preview Friday's workout" link |
| Motion | Entrance on/off · Slow 0.25× · Replay | Reduced motion shows the final state | Slow motion stretches every duration and delay ×4, curves unchanged; Replay re-mounts the screen |

Stories: `TuneStrict{Ready,Live,Rest}`, `TuneAsBuilt{Ready,Live,Rest}`,
`TuneBoldest{Ready,Live,Rest}`, and `TunePanelOpen` (the lab as the owner sees
it), both schemes through proto:check.

## How to open it

- **Dev build, on the simulator:** on Today, long-press the date heading
  ("Wednesday, Nov 25 … Week 4") for about half a second. That opens
  `/(athlete)/today-lab`. In a dev build the link `wanderfit://today-lab`
  opens it too (untested on device).
- **The lab opens on the Poster with the Tune panel** (see "Tuning tool"
  above). Direction (Poster, Scoreboard, Play), State (Real, Ready, Live, Done,
  Rest, Locked, No plan), Sport (Mine, Basketball, Soccer, Track) and Scheme
  (App, Chalk, White) sit at the top of its dials. With the panel closed, the
  dark pill above the tab bar has **Tune** (or **Poster**, from the other
  directions), **↻** to replay, **More** for the same switches, and **×** to
  hide it (a small "Lab" pill brings it back).
- **Real** is the athlete's own data and its buttons work (Start, Resume, open
  the workout). Discard is off in the lab: it would throw away a real session
  with no dialog to ask first. The forced states use fixtures, and their
  buttons do nothing, so a lab tap never starts a real workout.
- **Production:** the route redirects to Today and nothing links to it
  (`__DEV__` gates both the long-press and the route).
- **Storybook:** `Workbench/Today lab`, one story per direction × state, both
  schemes through the toolbar. `bun run proto:check -- --filter today-lab`
  screenshots all of them into `dist/proto-check/basketball-{chalkboard,whiteboard}/`.

## Evidence

No users yet, so the choices are tied to what athletes aged 14–17, 18–35 and
36+ already use. AppLlama MCP, 6 of the 12 allowed credits:

| Looked at | What we saw | What it means for Today |
|---|---|---|
| Stronger, "Today Home" (gym planner) | Title "Today" + date, a bordered card ("Suggested workout for today", name, "5 exercises · ~45 min", exercise thumbnails, an orange Start button), then a second outlined "Start a workout" button, then a week strip | This is almost exactly today's Today. It's the category default (Hevy, Befit and Fitness App return the same card stack). Matching it is how Today ended up "disjointed or empty". |
| Befit, "Workouts Home" | Rows of photo cards, a neon "Unlock all workouts" bar over them | Photo-card catalogues are the generic-fitness look; we have no photos and shouldn't want them. |
| Nike Run Club, "Plan Overview" | Plain type, then saturated colour blocks with huge type set sideways ("RECOVERY", "SPEED") as the plan's run types | The audience's own premium sport brand uses colour fields and type as the art. Supports A and the AHEAD principle. |
| Athlytic, "Today Overview" (recovery) | A grid of dark tiles with a big percentage, rings and bars, many cards | The 18–35 / 36+ wearable crowd reads numbers at a glance, but a tile grid is the "many cards" problem again. Supports B's one readout, not a dashboard. |
| Searches for live-score / team apps (ESPN, GameChanger style) | Nothing in the library: it's revenue-ranked fitness and lifestyle apps | We reason from the broadcast "score bug" every 14–17 athlete watches (TV, YouTube highlights, the NBA and ESPN apps) and from WanderFit's own Scorebug. |

The read: training apps converge on a card stack; sport culture (broadcast
graphics, a coach's whiteboard, Nike's posters) is where this audience's eye
is trained. All three directions borrow from sport, not from fitness apps.

## The three directions

### A · Poster (game-day poster) — type is the hero

The top of the screen is the sport's board, edge to edge, lit by the sport's
colour, and on it the day's one fact set huge in Barlow Condensed: the workout
name, then its two numbers (exercises, minutes). The week is a seven-day ruler
(today's tick in the pen, done days crossed) instead of a date label. The
light follows the state: the colour comes up on a workout day, is warmest
while a session is under way, goes out when it's done ("DONE" huge, with the
totals), and the rest day is its own poster ("REST DAY", then Friday and
Saturday set large).

Stories: `PosterReady`, `PosterLive`, `PosterDone`, `PosterRest`,
`PosterLocked`, `PosterNoPlan`, `PosterLongestName`.

### B · Scoreboard — a broadcast graphic that follows the game

Today is a scoreboard: a status bug (PRE-GAME, LIVE · PAUSED as a filled tag,
FINAL, OFF DAY), the workout name, two giant tabular readouts over their own
unlit "88" segments, and a lower-third ticker. Pre-game shows exercises and
minutes with the sport's word for starting ("TIP-OFF · Back Squat first";
"First up" for sports without one). Live shows the active-time clock (it ticks
while a session runs, stands still while paused) and the exercise you're on.
Final shows the time it took and 5/5. Off day shows the next session's date
and size, then the schedule.

Stories: `ScoreboardReady`, `ScoreboardLive`, `ScoreboardDone`,
`ScoreboardRest`, `ScoreboardLocked`, `ScoreboardNoPlan`,
`ScoreboardLongestName`.

### C · Play — the session drawn as a coach's play

The hero is a drawing on the sport's board: each exercise is a numbered stop
on a route that draws itself in when the screen opens, with the lift's name
beside it. Under way, the pen (marker) has drawn up to where you are, done
stops are crossed, and the athlete stands on the next one. Done, the whole
play is drawn and every stop crossed. A rest day shows the board at rest
("REST DAY" and the week ruler on the court) with the week's plays ahead as
small plays. The athlete's spot is a slot (`athlete` prop): today the marker
dot, later the animated figure from `t3/runtime-figure`.

Stories: `PlayReady`, `PlayLive`, `PlayDone`, `PlayRest`, `PlayLocked`,
`PlayNoPlan`, `PlayLongestName`.

### The two sketched states, in each structure

- **Locked (check-in due).** The workout still shows, the one button is View
  Workout and Check in is the text action. Poster: the colour is nearly out and
  the kicker says "Not open yet", the reason under the name. Scoreboard: the bug
  reads NOT OPEN YET and the ticker's "Why" line carries the reason. Play: the
  route stays in the words colour at low strength, the stops dim, the reason
  sits under the board.
- **No program.** Poster: "YOUR PLAN STARTS HERE" on the board with Get
  Started. Scoreboard: NO SCHEDULE, "Your season starts here", the ticker says
  what to do. Play: the empty court, "Your plan starts here", "your first play is
  drawn here", Get Started.

## Motion

All three: the entrance is staggered opacity + a short rise (6–16pt), strong
ease-out `cubic-bezier(0.23, 1, 0.32, 1)`, 360ms per item and 60ms apart, done
inside 600ms; it re-runs for the parts that change when the state changes, and
Reanimated retargets from wherever it is, so it's interruptible. Transform and
opacity only. Reduce Motion (or not knowing yet) shows the final state with no
movement. Nothing loops at rest.

- A: the ground's light (board, colour, court) eases between states in 320ms
  ease-in-out, three stacked opacities.
- B: each digit rises into place (14pt, 280ms, 30ms apart), so a changed
  number reads as the board flipping.
- C: the route draws on with the pen's own curve (`MOTION.drawOnMs` 480ms,
  `cubic-bezier(0.45, 0, 0.25, 1)`), each stop arriving when the line reaches
  it; the pen redraws from where it was to the new stop when the state changes.

## DESIGN.md rules bent on purpose (exploration only)

| Rule | Bent by | Why |
|---|---|---|
| Today is an Instrument: "No play", ground `instrumentBackground` | A (board ground at the top), C (board ground, and the play itself) | The owner asked what the screen should represent; the board is WanderFit's strongest asset. |
| One Display per screen at 28/34 | A (name up to 96pt, "DONE"/"REST DAY" at 132pt), B (34pt title, readouts up to 96pt), C (44pt name, 112pt rest) | Type is the art. |
| "Marker is never a fill" / one sport colour in set places | A (marker as a gradient wash over the board, up to 62% at the top), B (the LIVE tag is a marker fill with the button-label colour on it) | The day's light is the sport's colour; a live bug needs to be filled to read as live. |
| "Today has no scorebug" (owner, 2026-11-30) | B (the whole hero is a scoreboard) | It's the direction under test. B keeps the scorebug's own rules: week as words, tabular figures. |
| Phase shows only on Program | B (the phase word, e.g. BUILD, on the board's top strip) | A scoreboard shows the period; drop it if B wins. |
| Text over lines gets an opaque `boardSurface` halo | A (the poster type sits on the court lines with no halo) | The lines are dimmed to ~50% under the type instead; a halo box would break the poster. Play keeps halos on its labels. |
| "A raw hex in a screen is a bug" | The lab picker only (PICKER.md's fixed dark pill) | Harness chrome must never take the product's colours. It is not part of any direction. |

Not bent: no season length, no price, no week countdown; the one filled button
uses `button`; done is an X or the word Done in the words colour; Barlow
Condensed + Plus Jakarta Sans only; numbers the athlete counts are tabular.

## Recommendation

**C, The play, with B's live readout folded in.**

- It's the only direction that answers "what should this screen represent?"
  with something only WanderFit can show: *today's play on your sport's board*.
  A is a fine poster but its idea (huge type on a colour field) is the
  reference's idea in our colours; B is a strong graphic but a scoreboard
  belongs to every sports app, and it repeats the Scorebug the owner just took
  off Today.
- It joins Today to the rest of the product: First Run draws the season as a
  play, Program shows the season on the board, History empty is the board. Today
  as today's play makes the board the app's one picture, from the first minute.
- It carries every state without a new layout: the same drawing is empty,
  partly drawn, complete, or at rest. The paused card's progress bars aren't
  needed; the pen shows how far you got.
- It has a place for the animated athlete figure (the slot is already there),
  which is the boldest thing the team is building.
- Fold in from B: the LIVE bug and the ticking active-time clock above the
  board while a session is under way. Fold in from A: the week ruler as the
  date instrument (already on C's rest day), and A's bolder use of the sport's
  colour if the board reads too quiet on chalkboard.

Costs of C, honestly: it's the tallest hero (the board needs 320–540pt, so on a
small phone the button can sit below the fold for a 6+ exercise session); long
lift names wrap to two lines beside a stop; and it's the most code to keep
right across 27 boards (the route is drawn over the board's field, not on the
board's own play grammar yet).

## What couldn't be verified without a device

- The entrance and state transitions on a real iPhone (frame rate, the SVG
  draw-on via Reanimated `animatedProps` on native). Storybook screenshots are
  the resting state after the entrance.
- The long-press into the lab on the simulator, and the real-data mode (Real
  state) against a signed-in account: covered by unit tests and types only.
- Reduce Motion on device (web's `prefers-reduced-motion` path is the same
  hook).
- Sports other than basketball in the screenshots (the picker and the
  Storybook toolbar switch sport; proto:check ran basketball in both schemes).

## Files

*Removed on 2026-11-30, when the Scoreboard shipped as Today. Everything listed below is gone from the code; this section is kept as the record of what the lab was.*

Tuning tool: `lib/todayLab.ts` (`PosterSettings`, presets, `rulesBroken`,
`settingsSummary`, `parsePosterSettings`, `posterLight`),
`components/screens/training/todayLab/TunePanel.tsx` (panel and slider),
`tuneStorage.ts` / `tuneStorage.web.ts`, `PosterToday.tsx` (reads the settings).

- `lib/todayLab.ts` (+ `lib/__tests__/todayLab.test.ts`): the one view-model,
  the week, the next two sessions, poster sizing, the play's geometry.
- `hooks/useTodayLab.ts`: the real data for the lab.
- `components/screens/training/todayLab/`: `PosterToday`, `ScoreboardToday`,
  `PlayToday`, shared `parts`, `fixtures`, the `TodayLab` picker, tests.
- `app/(athlete)/today-lab.tsx`: the dev-only route.
- `stories/workbench/TodayLab.stories.tsx`.
- Dev entry: `onLongPressDate` on `TodayScreen` / `TodayPausedScreen`, passed
  only in `__DEV__` from `app/(athlete)/index.tsx`.
