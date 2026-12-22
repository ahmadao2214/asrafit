# Design

Follow this file. Do not open the decisions log to paint a screen. Colour comes from `sportTheme(sport, scheme)` in `lib/sportTokens.ts`, which returns the same colours for every sport: one accent, Ember, on a neutral `chalkboard` or `whiteboard`. The sport changes the court, the equipment mark and the words, never the colour (Azhar, 2026-12-22). A paint role that function does not return does not exist.

Paint with the role tokens. A raw hex in a screen is a bug. Electric Blue `#2563EB` is not a role. A phase has no fill. The phase words are Build, Train, and Sharpen. GPP, SPP, and SSP are those same words, in that order.

**Boards & Source of Truth (Founder Decisions 1B + 2B):**
- **Bespoke parametric sport boards (1B):** Every seeded sport gets its own parametric playing-surface drawing compiled through the shared `SLOT_TABLE` grammar in `lib/drawingSlots.ts` (`surface`, `marker`, `finish`, `athlete`, optional `ball`) on the shared `0 0 340 700` portrait coordinate system, keeping the 3-leg play route grammar from `lib/originalPlay.ts`.
- **Figma = Design Intent contract; Live App & Board Checks = Exhaustive Source of Truth (2B):** Figma file `gK252qSTkr3F7wLEyHXFZ6` stays frozen at 6 variable modes (`Basketball`, `Soccer`, `Track` × `Chalkboard`/`Whiteboard`) and 78 canonical reference frames (respecting Figma's 10-mode-per-collection plan cap). The live app screens, `scripts/boards/check.mjs` (board geometry/shapes across every seeded sport and 9 variants), `lib/__tests__/sportTokens.test.ts` (one accent for every sport, and its contrast in both schemes and all 3 phases), and iOS Simulator spot-checks cover every component, board, and screen.

Season length, price, and the plan after the first game are undecided. Do not write them into a screen.

## Colour roles

`sportTheme` returns these six roles and no others. Each role is a colour (`Token`: OKLCH plus `hex`).

- `marker` — the pen, in the accent: `#fb5d35` on a chalkboard, `#a92f0d` on a whiteboard. Use it for the route, the athlete dot, the chosen item (a selected day, a selected radio, the active tab), and Program’s scorebug week number, and nowhere else.
- `boardSurface` — the board surface, the ground of a board screen, and the ground of a play still or a finish strip. It is neutral and carries no accent: `#181512` on a chalkboard, `#f4f1ee` on a whiteboard.
- `ink` — neutral dark. Words on a whiteboard. The filled-button label on a chalkboard.
- `chalk` — neutral light. Words on a chalkboard. The filled-button label on a whiteboard.
- `button` — the neutral button, the one filled button’s face. On a chalkboard the face is `chalk`. On a whiteboard the face is `ink`.
- `instrumentBackground` — the ground of an instrument screen, and the fill of a sheet.

One allowance on Program's season slider, week scorebug, and its "Back to this week" action: `phaseMarker(sport, scheme, phase)` in `lib/sportTokens.ts` gives the accent three strengths, one each for Build, Train, and Sharpen (never a phase fill, ≥ 4.5:1 against `boardSurface`). Train is `marker` itself. On a chalkboard the three are `#e74416`, `#fb5d35` and `#fca48d`; on a whiteboard, `#c53911`, `#a92f0d` and `#6e1c05`. `lib/__tests__/sportTokens.test.ts` checks them. In locked phases, everything except the activated vertical tally mark stays in `words` opacity. "Back to this week" is in the athlete's own (unlocked) phase marker, so the way home stands out. `sportTheme` keeps its six roles; `phaseMarker` is not a seventh, and no other screen uses it.

Words on a screen are `chalk` when `scheme` is `chalkboard` and `ink` when `scheme` is `whiteboard`. Call that pair “the words.” The filled button’s label is the other neutral: `ink` on a chalkboard, `chalk` on a whiteboard.

In the Figma file `gK252qSTkr3F7wLEyHXFZ6`, collection `Sport` (frozen at 6 reference modes), the same colours are bound under shorter names. `board` is `boardSurface`. `instrument` is `instrumentBackground`. `words` is the words pair. `buttonLabel` is the filled button’s label. Those two are aliases of `chalk` and `ink`, not new paint. Modes are `Basketball Chalkboard`, `Basketball Whiteboard`, `Soccer Chalkboard`, `Soccer Whiteboard`, `Track Chalkboard`, and `Track Whiteboard`. The file still shows the old colour per sport; the code is right where they differ. In Tamagui (`tamagui.config.ts`), register only 2 base schemes (`chalkboard`, `whiteboard`) plus minimal 2-key nested sub-themes per sport (`chalkboard_<sportKey>`, `whiteboard_<sportKey>` overriding `marker` and `boardSurface` only — single-segment sport keys with no internal underscores).

## Type roles

Two faces. Do not add another headline face.

- Headline face is Barlow Condensed. Use it for the one Display on a screen, and for the scorebug week number. Decision: lettering is the app’s normal type, with Barlow Condensed headlines. The First Run’s opening seconds may draw a word or two by hand as the board is drawn. That drawing is not a typeface.
- Body face is Plus Jakarta Sans. Recorded from `bodyFont` in `tamagui.config.ts` (`family: 'PlusJakartaSans'`, weights 400, 500, 600, 700). `components/Typography.tsx` sets Title, SectionTitle, Body, Supporting, and Caption to `$body`, which is that font. The files that load the faces are `tamagui.config.ts` and `app/_layout.tsx`.

`$heading` in `tamagui.config.ts` is Bebas Neue. It is the previous display face. Headlines in this system are Barlow Condensed.

Sizes are `TYPE_SCALE` in `lib/typeScale.ts`, in points:

| Role | Face | Size / leading | When to use |
|---|---|---|---|
| Display | Barlow Condensed | 28 / 34 | The one screen title |
| Title | Plus Jakarta Sans Bold | 24 / 30 | A person’s name, or a detail screen’s heading under the title |
| Section | Plus Jakarta Sans SemiBold | 18 / 24 | A group of content on a screen |
| Body | Plus Jakarta Sans | 16 / 24 | Values, rows, and controls |
| Supporting | Plus Jakarta Sans | 14 / 20 | A secondary line under a row or value |
| Caption | Plus Jakarta Sans | 12 / 16 | A nonessential note. Never below 12 |

Numbers the athlete counts (the scorebug, a load, reps, a set index) use tabular figures. In code that is `numeric` in `components/Typography.tsx` (`fontVariant: ['tabular-nums']`).

## Text size

Text follows the phone's text size, up to a cap per role. The caps are `MAX_FONT_SCALE` in `lib/typeScale.ts`, and every system type component (`components/system/Typography.tsx`), button and text-action label, tab label, sheet title and text input carries its cap as `maxFontSizeMultiplier` by default.

| Role | Cap | At the cap |
|---|---|---|
| Body, Supporting, Caption, text inputs | 1.5 | Body 24pt |
| Title, Section, a sheet's title | 1.35 | Title 32pt |
| Button and text-action labels | 1.35 | 22pt |
| Display, Overline | 1.25 | Display 35pt |
| Tab labels | 1.15 | 14pt |
| Execute's reps and load, the Today board's workout name | 1.6 | Title 38pt, Display 45pt |

Why a cap: iOS's accessibility sizes run from 1.79 to 3.57 times. Uncapped, a 375pt phone cannot hold a lift name or a label at those sizes, and words break letter by letter (“anonym / ous”, “Ad / d / m”). Running text grows the most because it carries the meaning; titles and labels sit in fixed rows and are already large.

What the caps mean, plainly. The standard sizes go up to 1.35 (xL 1.12, xxL 1.24, xxxL 1.35). Body, Supporting, Caption, headings and button labels follow all of them. Display and Overline stop just short of the largest standard size, and tab labels at the second largest. No role follows the accessibility sizes: someone on one gets text 1.5 times the default (1.6 on the workout's numbers), not their full setting. This is a deliberate limit, not full Dynamic Type support. Long reading text that wraps freely (Training Science, a sheet's body copy) could take a higher cap than a row label; that is not done yet.

Shrink-to-fit labels (a tab label, a filled button's label) stop at 0.8 and 0.7 of their size on iOS. Android has no such floor in this React Native version (it reads `minimumFontSize`, which is not set), so a much longer label there would keep shrinking; today's labels fit.

The rule: at the capped size, no word breaks mid-word. A layout that can't hold its words changes shape instead of shrinking or clipping them. A label and its value that no longer fit on one line put the value under the label (`RecordRow`). Profile's three max tiles become one row per lift. A value and its unit, and “+ Add max”, never split. The only things that may shrink to fit are a tab label and a filled button's label, which stay on one line. A single token longer than its line (an address, a very long name) wraps inside its container. Truncation is allowed only where the whole string can still be read (the email row: tap to see all of it).

A caller passes its own `maxFontSizeMultiplier` only with a reason in a comment. To preview system type at `min(scale, cap)` in tests or previews, wrap in `TextScalePreview` (`components/system/textScale.tsx`).

## Which screen

A board screen answers yes to “is the athlete looking at the play?” Its ground is `boardSurface`. The parametric board renderer is `SportBoard` (`components/board/SportBoard.tsx` + `lib/sportBoards/`), built on the basketball play route grammar in `renderOriginalPlay` from `lib/originalPlay.ts`. The stroke is `marker` at width 2.8. The athlete’s mark is a plain dot filled with `marker` and no number.

An instrument screen’s ground is `instrumentBackground`. One neutral button uses `button`. It has no `svg`, no route, and no court.

| Screen | Class | What to draw |
|---|---|---|
| Splash | Instrument | Start on plain Basketball Chalkboard. Draw the AF outline in chalk, then use Daybreak + Handoff into Today. |
| First Run | Board | The play, as the trip. |
| Sport | Instrument | The sport question. No play. |
| First-game date | Instrument | A date. No week-count chips. No play. |
| Days | Instrument | The days question. No play. |
| About | Instrument | The about question. No play. |
| Sign in | Instrument | No play. |
| Save plan | Instrument | No play. |
| Today | Instrument | The Today scoreboard (below). No play, no court, and not the week scorebug. One heading row above the board: the date on the left and “Week 4” on the right, both Overline, the week tabular. No phase word on the board or the heading, no week bars, no “Week N of M”. The only lines that name a phase are the check-in card (“Your Build phase is over”, “A 3-step check-in unlocks Train”, “Start check-in ›”: one bordered card, pressable end to end, the action in `marker` text, never a fill) and the locked line (“Unlocks after your Train check-in.”), because there the phase is the news. The tab bar opens Program. |
| Program | Board | The living scorebug (the week the ruler is on), the season as the Week Ruler (Build, Train, and Sharpen as connected brackets on one baseline, with no word at its end), and one week card that follows it. The ruler and the week card are the one place the phase shows; the scorebug's numeral takes the phase's `phaseMarker`. The card's title is the dates alone off this week (the scorebug carries the number), and the schedule link reads "Modify your schedule". No court, no total number of weeks, and no "First game". |
| Workout detail | Instrument | The session’s lifts. No play. |
| Exercise detail | Instrument | One lift. No play. |
| Execute | Instrument | The lift, the set, the reps, the load. No court. |
| Set edit | Instrument | A sheet on Execute. No court. |
| Finish strip | Instrument summary, with a strip | The summary ground is `instrumentBackground`. On it, a 232 pt Pure Board on `boardSurface` (felt-eraser sweeps and fine chalk tooth on a chalkboard; an enamel sheen in `instrumentBackground` and faint `marker` ghosts on a whiteboard; no court lines, no route line) carrying Coach Seal A, the Drawn Coach Seal: a `marker` win wash blooms from the top, the hero rolls into place like an odometer in Barlow Condensed, and a hand-drawn 15-lobe `marker` seal sweeps closed from 12 o'clock and locks at 660 ms (one haptic: success on a new best, medium otherwise), with 12 radial ticks and an understroke under the unit. A tap flips the seal 180° to the next card; a drag turns it, and letting go flips forward or back or springs it home; each landing ticks and buzzes once. The deck: a new best opens it, then a completed week, then volume (a bodyweight session opens on sets). Uses only `marker`, `boardSurface`, `ink`, `chalk`, `button` and `instrumentBackground`. No instructions, dots, arrows, metal or confetti on the board; a screen reader reads the card and activating it moves on with no motion; under Reduce Motion the seal shows settled and steps jump. Done is neutral and tappable from the first frame. Not its own route. |
| History empty | Board | The play already drawn, before the first session. |
| History | Instrument | A wall calendar the athlete crosses off, edge to edge on `boardSurface`: a hand-drawn cross for a finished workout, one stroke for one not finished, a drawn ring on today, all in the words colour (chalk with skips on a chalkboard, clean ink on a whiteboard). Above it, this week as the Display line, weeks on plan in `marker`, then the total. Below it, the week, the tapped day or the month. The one motion is today’s cross drawing itself the first time it is seen; still under Reduce Motion. No boxes round the days, no colour for a missed day, no play. |
| Check-in | Instrument | No play. |
| Reassessment | Instrument | The result in words. When the athlete moves on from a new phase, the next leg draws on this same screen. That moment is not a second route. |
| Profile | Instrument | No play. |
| Understanding your numbers | Instrument | The expanded section. Not its own route. No play. |
| Training Science | Instrument | No play. Phases are the words Build, Train, Sharpen. |
| Max sheet | Instrument | A sheet on Profile. No play. |
| Settings | Instrument | No play. |
| Paywall | Instrument | A still of the athlete’s play, on the instrument ground. The still’s own ground is `boardSurface`. |
| Landing | Board | The scene is the play. |

Changing sport, days, or the season redraws the First Run play. It does not add a screen. Reaching the first game is a payoff on the play that already exists. What runs after that game is undecided, so do not design it.

Execute and Set edit never get a court. History empty is the only empty state that gets the board.

## The scorebug

Program only. The week, alone: the label “WEEK” in the words, then the number, Barlow Condensed at the Display size (28/34), tabular, on one baseline. No box, no fill, and no other cell. It is 44pt tall. The component is `Scorebug` in `components/system/Scorebug.tsx`.

It is alive on Program: it shows the week the ruler is on, not only the athlete's own. The number is in that week's `phaseMarker`, or in the words at 0.72 when the week is locked (never a phase ink on a locked week). It changes by Slash-to-Wipe: a slash crosses the digits in the direction of travel (left to right going later), wiping the old number as the new one writes in and settles 3.5pt. On a chalkboard the slash is dry-brush chalk with a few flecks; on a whiteboard a translucent chisel-tip stroke. 260 ms, 140 ms when weeks come faster, 0 ms for keyboard and screen-reader steps and under Reduce Motion. Away from this week the scorebug is a button (“Week 7. Back to this week.”, no chevron) that brings the ruler home.

- No Phase cell (owner, 2026-11-30: “PHASE · Build 1/3” didn’t explain itself). On Program the phase shows on the season slider and the week card, and nowhere else at the top.
- No Time cell. Season length and the first-game date are undecided.
- Today has no week scorebug (owner, 2026-11-30). Its week is words on the date row: “Week 4” in the date’s Overline style, read with the date as one heading (“Wednesday, Nov 25, week 4”). Today’s board is the Today scoreboard, a different component (below).

The label is uppercase Caption with loosened tracking (`letter-spacing: 0.08em`), in the words at 0.72. The number is tabular. It reads as a plain summary (“Week 4.”). The component also takes an `onPress` with a chevron (“Open Program.”) that no screen uses now; Program's way home has no chevron. Opening Today plays nothing.

Sport and days-a-week are not shown. The First Run’s scorebug is its own component and keeps its cells.

## The Today scoreboard

Today is one board on the instrument ground that follows the day like a broadcast graphic (owner, 2026-11-30, after trying three directions). The component is `Scoreboard` in `components/screens/training/TodayScoreboard.tsx`, used by `TodayScreen` and `TodayPausedScreen`.

The board's face is `boardSurface` with one 1px hairline in the words at 0.72 and the sheet radius (16). It draws no court and no play. Its rows, top to bottom, each split by the same hairline:

1. **Status strip**: one tag, uppercase Overline. The tag is an outline (the hairline) in the words, except LIVE (below).
2. **Title row**: the workout's name, the screen's one Display (28/34). It wraps by word and is never cut or shrunk. While a workout is there it is a button into the workout detail, with a chevron; a logged workout has the word Done beside it (`DoneWord`).
3. **Readouts**: one or two numbers side by side, an Overline label over each, the two split by a vertical hairline. Barlow Condensed, tabular, each digit in a fixed cell, one layer of digits with nothing drawn behind them. Both readouts share one size, set by the wider. One exception: a clock past an hour steps down on its own to stay inside its cell. They don't grow with Dynamic Type (they are already the largest type on the screen). Labels and every other line do.
4. **Ticker**: one Overline key and one line of Body, SemiBold.
5. **Warm-up row** (PRE-GAME only): “Warm-up” and its summary, opening the warm-up sheet over Today.

| State | Tag | Title | Readouts | Ticker | Under the board |
|---|---|---|---|---|---|
| Workout to do | PRE-GAME | the workout | Exercises · Minutes | the sport's start word and the first lift (“Tip-off · Back Squat first”), or “First up” | Start Workout, then Up next (two sessions) |
| Session running | LIVE (filled) | the workout | Clock (ticking) · Exercise 3/5 | Now · the next lift | Resume Workout, Discard workout (asks first) |
| Session paused | PAUSED | the workout | Clock (still) · Exercise 3/5 | Next · the next lift | Resume Workout, Discard workout (asks first) |
| Done today | none: no status strip (owner, 2026-12-02) | the workout; no Done word, the title's label says Done | Time · Exercises 5/5 | none | View Workout, then Up next. While a check-in waits: NEXT · the next phase's first week, dimmed, “Unlocks after your check-in” |
| Rest day | OFF DAY | Rest day, with “No session today. Recover and come back for the next one.” under it | Next · FRI 27 · Exercises | Next · the next session's name and minutes; the ticker is a button that opens it | After that: the session after it. The next session is on the board, so the list doesn't repeat it. |
| Locked phase | PREVIEW | the workout | Exercises · Minutes | Locked · the reason | View Workout, then Start check-in as text |
| No program | NO PLAN YET | Complete your setup | none | none (one line under the title) | Get Started |

Running or paused is read from the session: `pausedAt` set means the athlete paused it. A session left running (the app was closed mid-workout) reads LIVE.

The sport's word for starting lives in the ticker only (basketball Tip-off, soccer/football/rugby Kickoff, hockey and lacrosse Face-off, track, cross country and swimming On your marks, baseball and softball First pitch). The button always says Start Workout.

Two allowances, on Today's board only:

- **Readout numerals above the Display size.** From 28pt up to 88pt, sized to fit their cell at the phone's width. Only the readouts: the title stays Display, and no other screen sets numbers above 28pt.
- **The filled LIVE tag.** `marker` fill, with its label and dot in the filled-button label colour, only while a session is running. PAUSED, FINAL and every other tag are outlines. Nothing else on Today is filled with `marker`.

Everything else follows the rules above: the words colour, hairlines, one filled button, tabular digits, no raw hex. The date row is the screen's one heading; the board's title is read as text. The readouts read aloud as words (“Exercise 3 of 5”, “Clock, 18 minutes 42 seconds”). A running clock's label holds minutes only, so it changes once a minute.

Motion: the board rises in (opacity and 10–14pt, strong ease-out, 360 ms, its rows 60 ms apart, all inside 600 ms). The button is there from the first frame. A change of state runs the rise again for the parts that change. Nothing moves at rest except a running clock's digits, which change in place. Reduce Motion shows the final state.

## Button

One filled button is the one action on the screen. A second action is text in the words colour: no fill, no stroke. The names main, line, and quiet are not variants.

The face is `theme.button`. The label is `theme.ink` on a chalkboard and `theme.chalk` on a whiteboard. Height is 48. Radius is 14. A control is at least 44pt tall.

```tsx
const theme = sportTheme('basketball', 'chalkboard')

<button type="button" style={{ background: theme.button.hex, color: theme.ink.hex }}>Log Set</button>
```

```tsx
const theme = sportTheme('basketball', 'chalkboard')

<button style={{ background: theme.marker.hex }}>Log Set</button>
<button style={{ background: '#2563EB' }}>Log Set</button>
```

The second block is wrong. `marker` is the pen. `#2563EB` is Electric Blue. A phase name is never a fill.

A chosen item uses `marker` as a stroke or as the label colour. It does not get a second filled button.

## Not colour roles

Muted text, dividers, the sheet ground, and the tab bar are not tokens. Use the words, or a ground that already exists.

- Muted text is the words at opacity 0.72. Use it for Supporting lines, section labels, and the key in a fact pair. The headline, the filled button’s label, and a number the athlete lifts to stay at full opacity. 0.72 is the secondary opacity in `lib/run3Harness.ts`. On both schemes it stays above 4.5:1 on `boardSurface` and on `instrumentBackground`.
- A divider is a 1px line in the words at opacity 0.72. Same line weight on a board and on an instrument. It is not a gray.
- The sheet ground is `instrumentBackground`. Radius is 16 (`RADIUS_ROLES.sheet` in `lib/spaceScale.ts`). The scrim behind the sheet is not a token: on a chalkboard it is `instrumentBackground` at opacity 0.72, and on a whiteboard it is `ink` at opacity 0.72 (`lib/programHarness.ts`, `lib/run3Harness.ts`). The grab is the words at opacity 0.4.
- The tab bar is not a token. It has no fill of its own. It sits on the screen’s ground. The four tabs are Today, Program, History, and Profile, and only those screens carry them. The active label is `marker`. An inactive label is the words at opacity 0.72. A tab that becomes active settles its icon in from 84% size and 0.72 opacity in 200 ms (strong ease-out, no overshoot, none under Reduce Motion), with one light selection haptic on iOS.

Status is not a colour role. The one exception is Today's LIVE tag (see The Today scoreboard). On the drawing, done is an X in the words colour. On a set row that already carries a check, the check alone marks Done visually (VoiceOver still hears "Done" from the row label); where a row has no check, Done is the word Done in the words colour. Do not paint a status green, and do not invent an amber or a red. Due and missed stay words until a founder nod adds a role to `sportTheme`.

**One control per action, one signal per state.** Every UI change runs the subtraction walk first (`emil-unslop-design`): never put two affordances inside one tappable container (e.g., no pencil icon beside an "Add load" cue on the same set row), never repeat a secondary action in two places on one screen, and never pair a redundant status word with a glyph that already communicates that state.

Chalk texture stays at 5% or less. A label that crosses a line gets an opaque halo of `boardSurface`.

## Motion

Durations live on `MOTION` in `lib/motion.ts`.

- Draw-on is 480 ms, ease `cubic-bezier(0.45, 0, 0.25, 1)`, for one leg. The next leg starts after 442 ms. Three legs take 1364 ms.
- A control already on screen is 180 ms, ease `cubic-bezier(0.65, 0, 0.35, 1)`. Repeated feedback stays under 300 ms.
- Reduced motion is 0 ms. The board is already drawn, fades included. `button.press` animation is `none`.
- Bounce is 0.
- Program's Week Ruler is a tape under a fixed caret, weeks 34 pt apart, with an 18 pt fade at both edges over the marks only (the words ride above it). It moves only under the finger: a trail, broad when slow and sleek when fast, wipes up behind in 270 ms, a landed week traces its Double Pass tally in 210 ms, and a release snaps with a 220 ms ease-out (`cubic-bezier(0.23, 1, 0.32, 1)`), which never overshoots, even retargeted mid-flight. Opening the screen, keyboard and screen-reader steps move it with no motion. Nothing runs at rest. Locked phase names and week numbers stay in the words at 0.72; only marks go fainter.

One quiet move per action. The First Run trip, and the first-game payoff, are the only moments that may run longer than a single leg.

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

A drawing uses `SLOT_TABLE` in `lib/drawingSlots.ts`. Shared slots are surface, marker, finish, and the athlete dot. The dot is filled with `marker` and has no number. Ball/scoring sports finish by scoring (hoop, goal, endzone, home plate, net) and may show a ball/puck. The ball is the sport's own drawing from `SPORT_BALLS` in `lib/sportMarks.ts`, filled with `words`, with its seams cut out in `boardSurface`. It carries no colour of its own. Non-scoring sports finish on a line (track, pool, mat/floor) or a flag (cross country, golf) and carry no ball (except golf). Track's picker icon is the founder-approved stadium track oval (the shape of `Icon/Sport/Track` in Figma) rather than a hurdle. In the app it is drawn in one colour like every other sport mark (decided 2026-11-29).

## Read aloud

Each board reads aloud as one plain sentence. The drawing is hidden from the screen reader. A marker move is announced once. No answer or status is shown by the drawing alone. Nothing on the drawing is tappable by itself.


## App icon and launch · R01

Use the filled AF on the board `#1b1511` for the icon. The icon and the launch art are part of the installed app, so their F stays copper (`LAUNCH_COPPER` in `lib/sportTokens.ts`) until a native build redraws them in the accent. The launch uses the same contours and copper F on the darker instrument ground. Keep the native background plain until the first stroke. The drawing can begin while the screen fonts load. When the app can draw, the A starts at 0 ms, its counter at 259 ms and the copper arms at 367 and 537 ms. Keep the interiors open. Reduce Motion uses the finished still outline.

On a cold signed-out launch, finish the drawing across the redirect and settle it onto the welcome screen’s mark over 180 ms. Keep the ASRAFIT wordmark and the landing page headline still. Set “Earn your spot.” in the same copper as the F and “Keep getting better.” in muted text. Both use the regular 14/20 supporting style.

If Today arrives before the 660 ms drawing ends, show it immediately. Otherwise the upper arm lifts and the lower arm lands on the visible Start Workout button over 180 ms. Keep the button live and visible from the first transition frame. Use Daybreak alone without a visible target. Skip the exit for sign-out, resumed intake steps and paused workouts. Deep links and warm returns bypass the sequence. Sport and appearance choices in the app stay independent.
