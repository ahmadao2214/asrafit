# Signature finishes for every sport (#498): build spec

Status: approved by Azhar on 2026-12-22, with two changes. All 12 sports in PR #502 are built together, so there is no Soccer and Tennis pilot first. The foot-slide mark skips the 0.3 s fade after a Sharpen tap. The other 15 sports follow in a new PR stacked on #502. Council on 2026-12-22: Claude Opus 5.6 gave 6, then 8. Gemini 4 Neon gave 6, then 9 and approved. GPT-6.3 Astra ran out of usage and gave no score.

`scripts/exercise-figure/payoff-check.ts` measures marks 1, 2 and 5. The flash tests in `payoffSequenceGlow.test.ts` measure mark 4.

Code facts were read on PR #448's branch (`t3/first-week-intake-journal`, head `bc635334`). The payoff player exists only there.

## What changes for athletes

Step 6 of the first run ends with a move from the athlete's own sport. Today only Basketball does. The other 27 sports end with a generic sprint or jump from their training category.

An athlete who picks Soccer sees the same lunge and jump as now, then an upper-90 strike, then the return to the lunge.

## Decisions

| # | Question | Decision |
|---|---|---|
| 1 | What ships first? | One finish for each of the 27 sports. More Basketball and Soccer moves, and two-athlete moves, come later. |
| 2 | Which moves? | The list below. |
| 3 | Where does motion come from? | A recording when a usable one exists. Hand animation is allowed when it is checked side by side with real footage. |
| 4 | What changes in the sequence? | The last move. The two opening moves and the return stance stay, except that Field Hockey, Lacrosse, Rugby and Cross Country lead in with high knees instead of the jump squat (Azhar, 2026-12-23). |
| 5 | How does it roll out? | In batches. A sport without an approved finish keeps today's ending. |
| 6 | Who approves? | Azhar approves the look. Greg checks each batch for wrong or unsafe technique before it ships. |
| 7 | How detailed is the equipment? | Only what makes the move readable, in the style of the dunk's hoop. No painted courts or crowds, and no grass except the Cross Country course. The chalk ground line stays. |
| 8 | When do muscles glow? | Once, through the push. Gone by contact. |
| 9 | What does the caption say? | Each finish has its own line, approved with its batch. |
| 10 | When is the pilot good enough? | When it passes every mark under "Pilot pass marks" and Azhar says yes. |

Also agreed:

- Every finish works for the male and female athlete.
- Everyone is right-handed and right-footed for now.
- With Reduce Motion on, athletes see a still of the key moment.
- The landing page keeps its current clips.
- "Why this lift helps your sport" waits for a later release.

## The 27 finishes

Diving and Track (Distance) have since left the app, and Cross Country is now Running. General Fitness later swapped the box jump for One trip, all its groceries at once. This is the plan as it was approved.

| Batch | Sport and finish |
|---|---|
| Done in #448 | Basketball dunk |
| 1. Pilot | Soccer upper 90, Tennis forehand winner |
| 2. Landing page sports | Baseball home run, Football touchdown catch, Softball home run, Volleyball spike, Badminton jump smash, Pickleball third-shot drop, Track (Distance) final straight |
| 3. The other 17 | Track (Sprints/Jumps) block start, Cross Country kick past the last flag, Field Hockey shot on goal, Lacrosse overhand shot, Rugby diving try, Ultimate Frisbee layout catch, Gymnastics back tuck, Cheerleading toe-touch jump, Diving platform dive, Golf drive, Cricket cover drive, Wrestling double-leg shot, Ice Hockey slap shot, Swimming block dive, Martial Arts roundhouse kick, Weightlifting split jerk, General Fitness box jump |

Batch 3 splits into smaller groups after batch 2, by shared equipment.

Baseball goes first in batch 2. Both pilot moves are hand-animated, so Baseball is the first test of recorded motion.

## The pilot

### Sources

| | Soccer | Tennis |
|---|---|---|
| Approved landing source | `gallery/asrafit-20/source/upper.py`, poses in `shots/6.json` | `gallery/asrafit-33/source/sports/tennis.py`, poses in `sports/shots/tennis.json` beside it |
| How it was made | Original poses. An earlier version from a CMU recording was replaced because the kick looked scooped. | Original poses |
| Opening moves | Lunge, jump squat | Lunge, woodchop |
| Equipment | Ball, goal | Racket, ball, net |
| Glow | Quads and glutes, through plant and swing | Glutes and core, through load and turn |
| Caption | "Put it in the upper 90." | "Hit the winner." |

`gallery/` is `/Volumes/OWC Express 1M2/wanderfit-redesign/gallery/`.

### What gets built

1. **One exporter** in `scripts/exercise-figure/`. It reads a landing source and writes the app's motion file.
   - It turns the athlete to face the app's way, resamples 60 fps to 30, and puts contact exactly on an exported frame. Soccer's strike is source frame 73, so taking every second frame from 0 would miss it.
   - No refitting of bones. Both sources already have the same proportions as the lunge and woodchop. The squat clips differ slightly, and the player already blends across that.
   - The ball and racket paths come from the Python sources. The pose files don't hold them as moving props.
   - It retimes the clip. A finish has about 2 to 2.4 s, including its blend in, and must be back in the return stance at 4.35 s. Soccer's source takes 2.1 s just to reach the goal, so its run-up gets shorter.
2. **Equipment** in `lib/exerciseFigure/chalk/apparatus.ts`: soccer ball, goal, tennis racket, tennis ball and net. The equipment colours are a fixed list in `shader.ts`, so tennis yellow and the soccer ball's panels are added there. The rules beside that list, for shading and for hiding edge lines on thin parts, have to cover the new colours too. Nothing else in the shader changes.
3. **Two moving props.** The renderer has three slots: prop, second prop and fixed equipment. The payoff player uses only the first and third today.
   - Soccer: ball in the first, goal in the third.
   - Tennis: kettlebell and racket take turns in the first, ball in the second, net in the third. The kettlebell leaves after the woodchop and comes back for the return lunge, as it does today. The two are never shown together, and each keeps its own grip. The equipment mesh is built once per sequence today, so `renderer.ts` loads both at the start and draws the one the current move needs. That also covers Reduce Motion, which jumps straight from one still to the next. The player never blends one into the other, and the kettlebell's hand fit is off while the racket shows. The tennis ball stays hidden while the kettlebell is held, because the kettlebell's grip follows whichever moving prop is nearer. The kettlebell keeps its ready-made mesh, which `meshes.ts` skips today when there is fixed equipment.
4. **A closer, smaller goal.** The renderer cuts off anything more than 4 m in front of or behind the scene's origin (5 m in the sport gear's own shader, as built), and the landing goal is about 10.6 m away. The whole goal and net must fit inside that range from every camera angle used, so the goal can be smaller than a real one. The corner of the net hangs on the second prop's bone, so the ball pushes it back. Azhar read the first version, with a rigid net, as a miss.
5. **Finishes by sport**, in one list that holds the motion, equipment and caption. A sport on the list uses it. Any other sport uses its category's ending and today's caption. Removing a sport from the list brings both back.
6. **Named moments** for each finish: load, contact and landing. Glow, the Reduce Motion still and the tests all use them. The still is the contact pose or the moment just after it, whichever shows the ball and the athlete clearly, shown when the athlete picks Sharpen.

### Settled by trying it

The Builder tries the options in each row, then recommends one from what it measured.

| Question | Options |
|---|---|
| How does the finish join the move before it? | Soccer blends in the air, out of the jump squat, as the dunk does. Tennis starts from the woodchop's split stance, so a plain blend would slide both feet. It needs an authored step, or a small hop. |
| How does the finish join the return lunge? | Blend after the follow-through, or author the last steps into the lunge, as the dunk does with its squat. |
| How simple can the net be? | The coarsest mesh that still passes the blind test. |

### Pilot pass marks

A script measures marks 1, 2 and 5 on what the player draws, at 60 frames a second. It covers the whole sequence with both joins, both athletes, and the two ways to see a finish: the opening, and tapping Sharpen. The output goes in the PR.

| # | Mark | How it is checked |
|---|---|---|
| 1 | A planted foot slides 1 cm or less | Largest move of the ball of the foot during each plant, joins included. A foot is planted while its ball is within 1.5 cm of standing height. Pivoting on it is fine. Azhar agreed: on a Sharpen tap, measuring starts after the 0.3 s fade into the move. |
| 2 | Contact is within 1 cm, and the hand stays on the racket | Gap from the drawn shoe or strings to the ball's surface at contact. The hand drifts 1 cm or less along or off the handle. |
| 3 | 3 of 3 fresh reviewers name the sport and the move | Three AI reviewers with no context watch a silent clip with no caption or file name. Accepted answers are written down first. |
| 4 | No more than three flashes a second | The flash test in `payoffSequenceGlow.test.ts`, extended. Today it checks only the shorts. It needs the jersey, all five skin tones and red flashes. The athlete's colours are the same on both boards. #500 reuses this check. |
| 5 | 15 KB or less added per sport | The motion module plus that sport's own equipment code, minified and before compression |
| 6 | As smooth as the dunk on Azhar's Android phone | He plays the dunk and both finishes in Chrome, from a web build of the PR on the review site. After release he checks again in the installed app. If a finish stutters there, its sport comes off the list. |

A tap on Sharpen fades from whatever pose is showing, so feet drag during that fade. The dunk does this today. The fade should look no worse than the dunk's.

**Waiting for Azhar's OK.** Mark 1 is judged on each sport's own finish. The two opening moves and the resting stance come from motions already in the app, and there a shoe drifts 3 to 4 cm in the lunge. The script prints both numbers on every run but does not fail on them. Fixing them means changing motions that exercise demos also use. Basketball's dunk shipped in #448 and slides 2.1 cm; the script prints it for reference.

Mark 5 counts the motion and the code only that sport loads. The net and racquet code that several sports share is not counted against any one of them.

The source clips start close to mark 1. In a quick check of their plants, Soccer slid 0 mm and Tennis up to 9.4 mm. Neither has been measured in the app.

If the same problem survives two fixes, the builder stops and shows Azhar. A mark changes only after Azhar is told why.

### What Azhar and Greg see

One phone page with each finish on both athletes and both boards, beside real footage of the skill, with the measured numbers under it. Footage is for comparison only. It is linked, and never committed or shipped.

## Order of work

1. #448 merges, on its own yes.
2. PR #502: the 12 sports, then review, Azhar's yes on the page and Greg's check. Merging releases it, so both come before the merge. A sport that still fails after two tries goes back to its category's ending.
3. A new PR stacked on #502 for the other 15 sports, split if it gets too big.

The change is JavaScript only, so it should go out over the air without a new build.

## Tests

- Extend the `lib/__tests__/payoffSequence*.test.ts` files: each finish reaches its named moments in order, joins the opening without a jump, shows its equipment only when needed, and leaves other sports unchanged.
- A sport with no finish still plays its category ending. Today's tests use Soccer and Tennis as the examples for two categories, so those move to sports without a finish. `FirstRunPayoffFigure.test.tsx` uses Soccer the same way. `firstRunPayoff.test.ts` expects Soccer's old caption and changes too.
- Going back and picking another sport shows that sport's finish and equipment, with nothing left over.
- Update the first-run entry in `.claude/skills/verify-wander-fit/features/` and any Maestro flow that reads the caption.
- `bun run test:ci` and `bun run typecheck` pass.
- The PR has a recording of both finishes in Step 6.

## Out of scope

- Other moves for any sport, including the rest of the Basketball and Soccer lists.
- A second athlete on screen.
- Transfer explanations, share cards, flyers and landing page changes.
- The exercise demo glow, which is #500. It stacks on #502.

## Risks

- **Technique.** Athletes may copy these moves, and no coach has checked the sources. Greg's check covers this.
- **Download size.** Native builds ship every sport's motion, whichever one the athlete picks. At the 15 KB limit, 27 finishes add about 0.4 MB.
- **Tennis is the harder pilot.** It has the difficult join and the extra prop. If it stalls after two fixes, Soccer's result still stands, and Azhar decides whether to ship it alone.
- **Recordings.** CMU allows its data in products that are sold, but not reselling the data. Its site was unreachable on 2026-12-22, so what else it offers is unknown. Several batch 3 sports have no recording today.
