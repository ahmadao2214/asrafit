# Muscle glow: show when each muscle works

Issue: [#500](https://github.com/ahmadao2214/asrafit/issues/500). Status: **plan approved by Azhar on 2026-12-22, timing on 2026-12-23.**
Built on [#502](https://github.com/ahmadao2214/asrafit/pull/502), which sits on [#448](https://github.com/ahmadao2214/asrafit/pull/448). Both stay unmerged until Azhar says otherwise.

## Goal

The exercise figure's muscles glow when they work, so an athlete can see which part of the rep is the effort. Today they are lit all the time.

176 clips are shown in the app. 163 light muscles and get a glow curve. 13 light nothing and stay as they are. *The rower and the ski erg came later and have a curve too, so it is now 165 of 178.*

## What Azhar decided (2026-12-22)

1. **The glow shows real effort.** Full on the drive, dimmed on a controlled lowering, off only when the muscle unloads. Exercises built on the lowering peak on the way down.
2. **One-sided moves light only the working side.**
3. **Holds stay steady at full.** No breathing pulse.
4. **Stretches and mobility get a steady, softer glow.** Foam rolling stays unlit.
5. **Fast drills alternate legs only up to 2.5 pulses a second.** Above that, both legs share one pulse. *Review found six slower drills that also need a shared pulse. See "Also approved".*
6. **Paused and Reduce Motion frames** light the working side only on one-sided moves, and stretches keep their softer glow. Every other still is identical to today's.
7. **Two PRs.** Groundwork with no visible change, then every clip at once.
8. **No caption or legend.** Ask a few beta athletes what the glow means. Add words only if they get it wrong.
9. **Azhar approves the timing** on a phone page. Greg is kept informed and can correct any clip.
10. **The pause button is separate:** [#501](https://github.com/ahmadao2214/asrafit/issues/501).

These replace the issue text where they differ. The issue faded to neutral on the lowering, timed the pulse from `FIGURE_KEY_PHASE`, and kept every still identical.

## How each kind of movement glows

The clips are sorted by muscle profile.

| Kind | Clips | Glow |
|---|---|---|
| Reps: squats, hinges, presses, pulls, crunches, leg raises | 75 | Full on the drive, dimmed on the lowering, off if unloaded between reps |
| Jumps, throws, swings, slams, burpees | 20 | Jumps: full on the push, off in flight, up again just before landing, dimmed on the catch. Throws, slams and swings: full on the throw or hip snap |
| Lowering-led: Nordic curl, negative pull-up, snap down, drop landing, deceleration skater jump | 5 | Full on the lowering or the landing |
| Holds, crawls, carries and bracing drills | 32 | Steady at full |
| Gait and fast drills | 16 | Per leg or shared (below) |
| Stretches and mobility | 15 | Steady and softer. The four that switch legs (walking knee hug, walking cradle stretch, walking quad stretch, scorpion stretch) light each leg softly while it is being stretched |
| No muscles lit | 13 | Unchanged |

Every clip is listed by kind at the end, with the one-sided ones marked.

**Pauses.** A pause under load stays at full, such as the top of a glute bridge (2.8 s) or the bottom of a skullcrusher (1.3 s). A pause with the load off, such as standing tall between squats, is off. A weight held at arm's length, such as the top of a bench or overhead press, is dimmed. The timing script must not read "not moving" as "resting".

**Back-to-back jumps.** When the next push follows the landing straight away (pogo hops, depth jump, alternating lunge jump, and the two linked jumps in consecutive broad jumps), landing and push are one pulse. The muscle never lets go in between, and two bumps per jump would also flash too often. Alternating lunge jump lights the front leg, like the other lunges.

**Fast drills.** Rates are counted from foot strikes in the clips.

- **Too fast to alternate, so one shared pulse per stride:** sprint, lateral shuffle, shuttle sprint, butt kicks. Alternating would give 4.0, 3.3, 2.8 and 2.6 a second. Between pulses the glow drops to the dimmed level, never to off, because the other leg is still working. In butt kicks, for example, one heel peaks a third of the way through the loop and the other near the end.
- **Both legs work at once, so one shared pulse per knee drive:** high knees, A-skip, B-skip, carioca, skip, power skip (1.3 to 2.3 a second). The hip flexors lift one leg while the other leg pushes, and one curve can't light a different muscle on each side.
- **Alternating with the foot on the floor:** jog (2.5), lateral skip, sled push, tank push (1.8) and heel-toe walk (1.3).
- **Jumping jacks:** both legs, one pulse per landing. **Pogo hops** (a jump) do the same, about 2.2 a second.

## Values

Approved on 2026-12-23, on a phone page with every clip moving.

| Setting | Value |
|---|---|
| Lowering | 0.4 |
| Stretches | 0.5 |
| Shortest fade from off to full | 0.15 s |

## How it is built

**Timing is data, one entry per clip.** A new `lib/exerciseFigure/chalk/effortByClip.ts` holds, for each clip, its kind, and a list of `[loop phase, brightness]` points for each side. Most clips use the same list for both; alternating clips need two. No clip is shared by exercises with different muscle profiles, so one entry per clip is enough. A correction from Greg is one line here, and one in the timing script to say it was made by hand.

**Timing comes from the movement, not from `FIGURE_KEY_PHASE`.** That value marks the clearest still pose. It holds the barbell bench press at lockout and the dumbbell bench at the bottom, and 79 of the 176 clips share the value 0.35. A script in `scripts/exercise-figure/` proposes the points from the joint positions: hip height, elbow and knee angle, hand height, foot contact. It lists the clips it can't read confidently, and those are timed by hand.

**The glow travels with each frame.** `player.ts` writes a left and a right fade into `scene.hair.z` and `scene.hair.w`, which nothing uses today. Zero means fully lit, so a clip without an entry draws exactly as it does now. Step 6 keeps fading through the palette. The shader takes the larger of the two fades, and only one is ever in use. The player is told when it is drawing a still, because today it can't tell.

**Stills.** A one-sided still lights whichever side is brighter at that frame, drawn at full (0.5 for stretches). If both are off at that frame, it lights the side that works next, so a still is never blank. When playback starts again, the glow eases from the still to the curve over 0.15 s instead of jumping. If the still's side is not the next one to light, it reaches zero before the other side starts. Every demo begins this way, because the app holds a still until it knows the Reduce Motion setting.

**A moving glow never quite reaches full.** The shader draws fully lit muscle one way and fading muscle another, and crossing between them makes outlines jump. Step 6 avoids that by stopping at 0.998. A moving curve does the same. Only stills, steady-full holds and clips without an entry use exactly full. Leaving a still therefore crosses that line once, as the movement starts. PR 1 renders that moment: the outline holds, and only stray pixels change.

**The shader needs four changes** in `shader.ts`:

1. The supporting-muscle stripes ignore the glow today. They fade with the main muscles. 149 clips draw stripes, and Step 6 never does, so its outline test did not cover them.
2. A side that isn't working is drawn as if it had no working muscle. That is already how unlit muscle looks, so it adds no new outline.
3. Core and lower back ignore the side and follow the brighter one. Main and supporting muscles are each summed into one value today, so this needs the core kept apart from the rest. With no fade, the shader uses today's summed value unchanged, so rounding can't move a pixel.
4. The outline pass uses the brighter side's glow. This is safe because **the two sides never fade separately at the same time**: either both follow the same curve, or one reaches zero before the other starts.

On arms, legs and shoulders, the side comes from the bone a point belongs to, because the inner thighs cross the midline by up to 14 mm. Points on the top of the shoulder belong to two bones, the spine and a collarbone, so both have to be checked. On the chest, back and hips it comes from left-right position, with a clean break at the spine instead of a blend.

**Main risk: change 4.** The outline pass has no room for a side of its own. A reviewer's trial of this approach on a split squat and a single-arm bench looked clean. If it isn't clean on every one-sided clip after two attempts, stop and bring Azhar the choice. The fallback is both sides lighting together.

Step 6 keeps its own glow and must not change.

## PR 1: groundwork, no visible change

1. Prove one-sided lighting on a split squat, a single-arm row and a jog, for both athletes.
2. Fade the stripes.
3. Add `effort.ts` with no entries, the player's left and right fade, and the still flag.
4. Update #448's test that looks for exact lines of shader code, because those lines change.
5. Add the checks below, and commit the outline sweep. #448's sweep numbers have no script in the repo that I could find.

**Done when:** every demo and Step 6 renders identically to the build before it, and the new checks pass.

## PR 2: switch every clip on

1. Run the timing script and hand-time the uncertain clips.
2. Compare brightness and fade length on six clips: back squat, trap bar deadlift, Nordic curl, pogo hops, hip flexor stretch, reverse lunge. The muscle outline almost disappears at 0.4, so check that dimmed still reads as working.
3. Publish the phone page: every clip moving, grouped by kind, uncertain ones first. Each shows its working side and peak moment in words, because no automated check can say whether the timing looks right. A test does catch a table entry that stops matching the script, but 12 of the 14 clips timed by hand rest on Azhar's approval alone. Inchworm is timed by hand, because its hamstrings and core work at different moments.
4. Azhar approves the values and timing. Greg gets the same page.
5. Merge. All 163 go live together.

**To undo it:** revert PR 2. Clips without an entry draw as they do today.

## Checks

| Check | Passes when |
|---|---|
| Coverage | Every shown clip has an entry, or is one of the 13 that light nothing |
| Curves | Brightness and side match at the start and end of every loop, moving glow stays at or below 0.998, and the two sides either share one curve or are never lit at the same time |
| No snaps | No outline pixel changes by more than 24/255 per 0.02 step of glow from 0 to 0.998, with the pose held still, including stripes, one side lit alone, limbs that overlap on screen, and both athletes. The step out of a still changes under 0.1% of the pixels by more than that |
| Flashes | At most 3 in any one second, for every clip × 5 skin tones. Brightness and saturated-red flashes are counted separately, and left and right pulses are added together in one shared one-second window |
| Stills | Identical to today's, except the one-sided moves and stretches listed at the end. Every one-sided still lights exactly one side, and no lit clip has a blank still |
| Step 6 | Identical to before |
| Speed | No measurable frame-time loss on Azhar's Android phone |
| Repo | `bun run test:ci`, `bun run typecheck`, lint and format pass |

Figure colours are the same on both boards, so the curves need checking once. The flash check needs to be new. The one in #448 tests brightness only, for the shorts on Chalkboard. Ember on the navy kit also counts as a [saturated-red flash](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html). It uses the older, stricter WCAG formula for red, which makes Ember on skin count too. Jog is closest to the limit, with pogo hops and A-skip: at 2.5 pulses a second, #448's way of counting gives it exactly 3. If it ever counts above 3, it moves to a shared pulse. The flash check runs on the curves for every clip, and on rendered frames for jog.

**What the flash check found.** On the curves, every clip counts 3 or fewer. Jog, pogo hops and A-skip count exactly 3. Jog was also measured once on rendered frames, with the pose held (the script is not in the repo). Its muscle colour counts 3 there too. Two kinds of pixel count more: a pixel of one leg paired with a differently shaded pixel of the other can reach 3.5 (5 to 7% of pairs), and thin outlines, which turn lighter before they go dark, reach 6. WCAG only counts flashes that cover a large area, and everything that flashes here is about 2% of the figure's picture. Azhar approved the timing with jog alternating, so it stays.

**Proof recording** for PR 2, on the iPhone 18 Pro simulator as the issue asks: a strength lift, a jump, a hold, a fast drill, a one-sided move, and a Reduce Motion still. An independent reviewer checks each PR before Azhar sees it.

The athlete's steps don't change, so no Maestro flow changes. The feature map gets a line about the glow.

## Also approved

These came out of the review, and Azhar approved them with the plan on 2026-12-22:

1. **Carries and crawls count as holds,** steady at full.
2. **Bracing drills stay steady at full:** dead bug, bird dog, Pallof press, mountain climbers. Crunches and leg raises pulse like normal reps.
3. **One-arm lifts** light the working arm and that side of the chest or back. The core is drawn on both sides and brightens and dims with the working arm.
4. **Six slower drills share one pulse** instead of alternating: high knees, A-skip, B-skip, carioca, skip, power skip. This is an exception to decisions 2 and 5.

## Known exceptions

One side setting can't show different muscles working on opposite sides, so these three light both:

- **Push press:** one arm presses while both legs drive.
- **World's greatest stretch and walking spiderman:** the hip flexors stretch on the back leg while the hamstrings and glutes stretch on the front one. Both sides stay softly lit.

## Not in this work

- A pause button ([#501](https://github.com/ahmadao2214/asrafit/issues/501)).
- Changes to which muscles each exercise lights.
- Different timing for different muscles in one exercise.
- The air bike (#497). Whichever ships second adds its glow entry. The rower and the ski erg are in: full on the pull, off on the way back, because the handle carries no load then.
- The new Step 6 finishes (#498), which keep their own glow.

## Every clip, by kind

`*` lights one side at a time (42 clips). Azhar approved the timing of each one on 2026-12-23.

- **Reps (75):** goblet, lunge*, rdl, back squat, pull up, push press, front squat, hip thrust, trap bar deadlift, single leg glute bridge*, bench press, kroc row*, single leg rdl*, woodchop, inverted row, toes to bar, push up, side plank hip dip, overhead press, bulgarian split squat*, cossack squat*, conventional deadlift, hanging leg raise, db shoulder press, kickstand rdl*, step up*, glute bridge, assisted pistol squat*, bodyweight squat, deficit reverse lunge*, low box step up*, assisted squat, lateral lunge*, lateral step up*, single leg hip thrust*, single leg squat box*, walking lunge*, bicycle crunch, inchworm, lying leg raise, walking lunge rotation*, walking rdl reach*, assisted pull up, bar row, close grip bench press, db lateral raise, decline push up, diamond pushup, ez curl skullcrusher, feet elevated inverted row, half kneeling press*, incline push up, kneeling med ball rotation, landmine press*, pike pushup, sa db floor press*, scapular pull up, trx row, wall handstand push up, wall push up, band row, cable row, chest supported row, close grip lat pulldown, db bench press, db row*, face pull, hamstring curl, incline bench press, incline db press, lat pulldown, sa db bench press*, sa rotational bench press*, single arm cable row*, straight arm pulldown. Added later: rower, ski erg.
- **Jumps and throws (20):** jump squat, box jump warmup, kettlebell swing, skater jump*, split squat jump*, vertical jump warmup, alternating lunge jump*, broad jump, consecutive broad jumps, depth jump, pogo hops, burpee, squat thrust, explosive pushup, med ball chest pass, med ball overhead pass, med ball overhead throw warmup, med ball rotational throw, med ball slam, rotational med ball slam.
- **Lowering-led (5):** drop landing, snap down, negative pull up, nordic curl, deceleration skater jump*.
- **Steady at full (32):** plank, glute bridge march, plank shoulder taps, bear crawl hold, side plank, hollow body hold, knee plank, knee side plank, reverse plank, single arm plank, stability ball plank, double overhead carry, farmers carry, front rack carry, goblet carry, overhead plate carry, single arm overhead carry*, suitcase carry*, trap bar carry, zercher carry, bear crawl, quadruped belly lift, reverse bear crawl, tall kneeling pallof hold, dead bug, dead bug with reach, bird dog, bird dog band, bird dog crunch, pallof press, pallof press march, mountain climbers.
- **Gait and fast drills (16):** lateral shuffle, high knees, jumping jacks, a skip, b skip, butt kicks, carioca, heel toe walk*, jog*, lateral skip*, power skip, shuttle sprint, skip, sled push*, sprint, tank push*.
- **Stretches and mobility (15):** world's greatest stretch (wgs), hip 90 90, hip circles, standing rotation reach, walking knee hug*, walking spiderman, arm circles, hip flexor stretch*, thoracic rotation, arm cross body stretch*, cat cow, scorpion stretch*, shoulder pass through, walking cradle stretch*, walking quad stretch*.
- **Unlit (13):** lateral lean, aggressive dribble, ankle circles, foam roll adductors, foam roll calves, foam roll glutes, foam roll hamstrings, foam roll it band, foam roll lats, foam roll quads, foam roll thoracic, sled pull, tank pull.
