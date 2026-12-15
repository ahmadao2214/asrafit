# Sport Boards Spatial Grammar Redesign & Blind Audit Log

**Date:** 2026-11-28\
**Branch:** `t3/complete-design-tokens-figma`\
**Base Commit:** `b2f599b3`\
**Playbook:** `figure-it-out` (Rigor: Standard — UI/geometry change with visual + browser + adversarial review verification) + `/swarm`

---

## 1. Predicate & Goal

> **Done when:** All 27 registered sport boards pass a blind recognition & spatial-grammar audit with **zero `0`s** (and every redesigned/polished board at `2/2`), obey the shared WanderFit schematic grid (`0 0 340 700`, `1.6` chalk / `2.8` marker, wobble hand, 6 OKLCH roles, `SLOT_TABLE` grammar, zero raw hexes outside `ballProp`), pass `node scripts/boards/check.mjs` (including newly encoded structural gates), `bun run typecheck`, `bunx tsc --noEmit -p .storybook`, `bun run test:ci`, `bun run proto:check`, and **GPT-6.2 Astra** review (`PASS`) — plus a live Storybook A/B shootout (`Workbench/SportBoard A/B Shootout`) for General Fitness (Option A vs Option B) is ready for Azhar's morning decision.

---

## 2. Reframe: The 4 Spatial-Grammar Archetypes

The Phase 2B implementation forced all 27 sports into a single top-down territorial advance metaphor ("walk from bottom of field to top end zone"). That works naturally for field, court, pitch, pool, and diamond sports, where athletes literally advance up-field to score. It broke on non-territorial sports:

- **Weightlifting & Diving** have primary motion in the **vertical plane (X–Z)**, not a horizontal floor plan (X–Y). Top-down blueprints turned a lifting platform into an unreadable wooden dock and turned Diving into an athlete walking up a pool deck.
- **Wrestling & Martial Arts** take place inside a **centripetal arena** where leaving the circle/tatami is a penalty/out-of-bounds — walking off the top edge contradicted the rules of the sport.
- **Gymnastics, Cheerleading & General Fitness** are **bounded floor/turf progressions** where the finish must stick **inside** the mat/carpet/turf wall rather than exiting off the top edge.

All 27 sports remain inside **one unchanged `<SportBoard>` renderer** (`0 0 340 700`, 3 continuous legs, `MOTION` timing, `SPORT_BOARDS` slot grammar) by classifying each sport into its honest orthographic archetype:

| Archetype | Projection | Finish Metaphor | Sports |
|---|---|---|---|
| **1. Plan-Territorial** | Top-down plan view | Advance to goal, hoop, crease, end zone, hole, or tape | Basketball, Soccer, Football, Baseball, Softball, Cricket, Track Sprints/Jumps, Track Distance, Swimming, Tennis, Volleyball, Badminton, Racquetball, Lacrosse, Field Hockey, Rugby, Ultimate Frisbee, Ice Hockey, Cross Country, Golf (20) |
| **2. Side-View Elevation** | Side-view orthographic elevation (X–Z) | Vertical kinematic finish (overhead lockout bar; water rip entry) | **Weightlifting**, **Diving** (2) — plus **General Fitness Option B** prototype in Shootout |
| **3. Plan-Centripetal** | Top-down arena | Engagement spiraling inward to center mat control / clash diamond | **Wrestling**, **Martial Arts** (2) |
| **4. In-Bounds Floor Pattern** | Top-down bounded floor / turf | Stick inside corner landing box, hit front-center pyramid mark, or finish at 25m sled line inside wall | **Gymnastics**, **Cheerleading**, **General Fitness (Option A)** (3) |

---

## 3. Baseline Blind Audit (`b2f599b3`) vs Post-Swarm Scores

Before editing a single board, `@auditor` audited all 27 specs at `b2f599b3` and a title-less 27-sport baseline contact sheet was rendered.

- **Baseline (`b2f599b3`):** `14 × 2` · `9 × 1` · `4 × 0`
- **Post-Swarm (11 boards redesigned/polished):** **`25 × 2` · `2 × 1` · `0 × 0`** (only two minor untouched `1`s remain: `racquetball` and `ultimate-frisbee`).

| Sport | Baseline (`b2f599b3`) | After | Archetype / Change Summary |
|---|---:|---:|---|
| **weightlifting** | 0 | **2** | Side-view lifting platform, rack upright + J-cup + knee/hip height ticks, floor bumper plate, iconic 3-pull S-curve bar path (`79/93/62px`) into overhead lockout bar + plate `finishMarks`. `finishStrip` tuned so platform + plate anchor the cropped frame. |
| **diving** | 0 | **2** | Side-view 10m tower + 3m springboard with fulcrum roller; 3-leg approach/launch → parabolic apex → 90° vertical rip entry (`122/142/148px`) into water surface ripples + submerged `runOut`. |
| **wrestling** | 1 | **2** | 12m mat + 9m protection circle + tinted passivity ring + 7m wrestling circle + bold center control ring `finishMarks`; 3-leg centripetal takedown (`90/138/68px`) landing 100% in bounds at center `(170, 230)`. |
| **martial-arts** | 0 | **2** | 10m dojo floor with subtle `ghost` woven 1×2m tatami joinery (eliminating the "brick wall" misread), bold octagonal ring, opposing bow lines, angular center clash diamond `finishMarks`; 3-leg centripetal exchange (`87/134/75px`) landing in bounds at center `(170, 230)`. |
| **gymnastics** | 1 | **2** | 12×12m spring floor inside 14m carpet, corner landing box + center stick ring fully in bounds, diagonal tumbling pass (`88/87/83px`) sticking dead-center inside the corner box with clean `SHARPEN` clearance. |
| **cheerleading** | 0 | **2** | 9-strip mat floor with alternating strip tints, scaled `r=4.6` V-pyramid formation dots + center X, in-bounds front-center showpiece hit brackets, C1-smooth `76/88/48px` route finishing 22px inside the front edge. |
| **general-fitness** | 1 | **2** | **Option A (active):** 25m sled turf lane centered at `x=150` with clean right label corridor (`190..268`, zero gym bay overlap), `90/89/70px` progression finishing cleanly AT the 25m line inside the floor wall. **Option B (prototype):** side-view 3-zone climb (Floor → Plyo Box / Mid Rig Bar → Overhead Peak) wired into `SportBoardShootout.stories.tsx`. |
| **cricket** *(audit find)* | 1 | **2** | Replaced cramped 144px run-up (`leg 3 = 36px`, 7×10px X-ticks colliding in `39.7px`) with sweeping oval run-up (`102/166/87px`) into popping crease; clean `stage3` ticks and `nextLeg` crop. |
| **tennis** *(audit find)* | 1 | **2** | Replaced 80px cramped band (`leg 3 = 38px` nub) with full lower backcourt + service-box rally → net approach → far-corner winner (`138/132/95px`); widened leg 1→2 turn so `stage3` day ticks never touch. |
| **volleyball** *(audit find)* | 1 | **2** | Expanded cramped 90px Z-squiggle into full-court 3-beat receive → set → cross-court spike (`149/101/80px`) with clean `nextLeg` and `stage3` spacing. |
| **badminton** *(audit find)* | 1 | **2** | Expanded cramped 80px net-hugging band into deep backcourt → drop chase → far-corner jump-smash (`128/136/80px`) and aligned comments with target geometry. |

---

## 4. Hypotheses Tested & Refinements During Visual Loops

1. **Elevation `finishStrip` legibility (`weightlifting`, `diving`):** Initial renders had `finishStrip` (`370×124`, quarter-turned) showing sparse vertical lines. `@elevation-builder` tightened the floor bumper-plate & rack-base geometry (Weightlifting) and board/tower anchor cues (Diving) so even the narrow strip crop reads unmistakably.
2. **Martial Arts tatami vs "brick wall" (`martial-arts`):** Switching running-bond grid lines from standard `line` opacity to subtle `ghost` joinery paired with a bold octagonal sparring ring immediately restored a dojo/octagon read without muddying the route.
3. **Cheerleading & General Fitness boundary overflow:** Baseline `runOut` points overflowed the top mat/wall edge (`Cheerleading y=80 < T=96`, `General Fitness y=60 < T=66`, `Gymnastics` corner chord straddle). Moving all `finishMarks` and `runOut` points cleanly inside their floor envelopes fixed every overflow while strengthening each sport's real finish cue.
4. **Tennis hairpin tick clearance:** Even after expanding Tennis's legs to `138/132/95px` (`28.8px` arc step), a sharp U-turn between legs 1 and 2 left `stage3` day ticks 3 and 4 only `9.7px` apart (touching tips). Smoothing the leg 1→2 junction cleared all 7 ticks above the `11px` Euclidean floor.
5. **Storybook live-region stability (`SportBoardShootout.stories.tsx`):** Replaced `key={`${slug}-${variant}-${replayTick}`}` with `key={`${slug}-${replayTick}`}` in `RedesignedSevenComparison` so toggling Program ↔ Reveal keeps each `<SportBoard>` mounted and announces cleanly (preventing regression of the `b2f599b3` Astra fix).

---

## 5. Structural Lessons Encoded (`scripts/boards/check.mjs`)

To prevent these failure classes from ever silently returning on any sport board, three permanent checks were added to `checkSpec` in `scripts/boards/check.mjs` (covered by new unit tests in `scripts/boards/check.test.mjs`):

1. **Single-subpath `FieldLine` guard:** Every `lines` and `finishMarks` entry must contain exactly one `M` command (because `sample()` traces only the first subpath — the exact bug that silently dropped 8 Ice Hockey hash marks in Phase 2B).
2. **Minimum leg length (`MIN_LEG_LENGTH = 45`):** Rejects unreadable stub legs (would have caught baseline Cricket `36px` and Tennis `38px`).
3. **`stage3` Mon–Sun tick spacing (`MIN_DAY_TICK_STEP = 14` arc-length, plus exact rendered X-stroke clearance `dayTickStrokeDistance >= DAY_TICK_STROKE_WIDTH (1.6)`):** Guarantees the seven rendered `10×10` day-tick `X` strokes never pile up, cross, or touch even on diagonal routes or hairpin turns.

---

## 6. Open Decision for Azhar (Founder Taste Call)

- **General Fitness direction:** Open Storybook (`http://localhost:6006`) → **Workbench → SportBoard A/B Shootout → General Fitness A/B (Plan vs Elevation)** to compare **Option A (25m Sled Turf plan view, currently active in `lib/sportBoards/sports/general-fitness.ts`)** side-by-side against **Option B (3-Zone Strength/Conditioning Climb side-view elevation)** across all 5 variants (`Program`, `Reveal`, `Paywall Still`, `Finish Strip`, `Next Leg`) in both Chalkboard and Whiteboard.
  - Keep **Option A** if you want General Fitness to sit in the turf/floor family.
  - Promote **Option B** to `lib/sportBoards/sports/general-fitness.ts` if you prefer the side-view strength/conditioning elevation alongside Weightlifting and Diving.
- **Optional minor polish:** `racquetball` and `ultimate-frisbee` remain at `1/2` (passes every structural check, just sparse blind-read cues); quick follow-up if desired.
