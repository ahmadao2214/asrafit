# Muscle glow: show when each muscle works

Issue: [#500](https://github.com/ahmadao2214/asrafit/issues/500). Status: **plan approved by Azhar on 2026-12-22. On 2026-12-23 Azhar changed the timing: the glow fades gradually, and running drills light both legs.**
Built on [#502](https://github.com/ahmadao2214/asrafit/pull/502), which sits on [#448](https://github.com/ahmadao2214/asrafit/pull/448). Both stay unmerged until Azhar says otherwise.

## Goal

The exercise figure's muscles glow when they work, so an athlete can see which part of the rep is the effort. Today they are lit all the time.

176 clips are shown in the app. 163 light muscles and get a glow curve. 13 light nothing and stay as they are. *The rower, the ski erg and the air bike came later and have a curve too, so it was 166 of 179. The sled and tank pulls got theirs with the instructions, which makes 168. The three woodchops then got a motion each instead of sharing one, which makes 170. So did the weighted pull-up and the band-assisted Nordic curl, which makes 172.*

## What Azhar decided (2026-12-22)

1. **The glow shows real effort.** Full on the drive, dimmed on a controlled lowering, off only when the muscle unloads. Exercises built on the lowering peak on the way down.
2. **One-sided moves light only the working side.**
3. **Holds stay steady at full.** No breathing pulse.
4. **Stretches and mobility get a steady, softer glow.** Foam rolling stays unlit.
5. **Fast drills light both legs together, in one slow build.** *Changed on 2026-12-23. The first version lit one leg at a time in the slower drills, and Azhar found that it looked odd on the jog.*
6. **Paused and Reduce Motion frames** light the working side only on one-sided moves, and stretches keep their softer glow. Every other still is identical to today's.
7. **Two PRs.** Groundwork with no visible change, then every clip at once.
8. **No caption or legend.** Ask a few beta athletes what the glow means. Add words only if they get it wrong.
9. **Azhar approves the timing** on a phone page. Greg is kept informed and can correct any clip.
10. **The pause button is separate:** [#501](https://github.com/ahmadao2214/asrafit/issues/501).
11. **The glow fades gradually** (2026-12-23). It builds through the effort and is full as the effort ends, then eases off. The first version switched in about 0.2 s, which read as a cut on Azhar's phone.

These replace the issue text where they differ. The issue faded to neutral on the lowering, timed the pulse from `FIGURE_KEY_PHASE`, and kept every still identical.

## How each kind of movement glows

The clips are sorted by muscle profile.

| Kind | Clips | Glow |
|---|---|---|
| Reps: squats, hinges, presses, pulls, crunches, leg raises | 78 | Builds through the drive to full at its end, eases down to dimmed on the lowering, off if unloaded between reps |
| Jumps, throws, swings, slams, burpees | 20 | Jumps: builds through the push, eases off in flight, dimmed on the catch. Throws, slams and swings: full on the release or hip snap |
| Lowering-led: Nordic curl, band-assisted Nordic curl, negative pull-up, snap down, drop landing, deceleration skater jump | 6 | Builds through the lowering, or as the landing is absorbed |
| Holds, crawls, carries and bracing drills | 32 | Steady at full |
| Gait and fast drills | 19 | Both legs, one slow build over several strides (below) |
| Stretches and mobility | 15 | Steady and softer. The four that switch legs (walking knee hug, walking cradle stretch, walking quad stretch, scorpion stretch) build each leg's soft glow to the middle of its stretch, then ease it off |
| No muscles lit | 11 | Unchanged |

Every clip is listed by kind at the end, with the one-sided ones marked.

**Pauses.** A pause under load stays at full, such as the top of a glute bridge (2.8 s) or the bottom of a skullcrusher (1.3 s). A pause with the load off, such as standing tall between squats, is off. A weight held at arm's length, such as the top of a bench or overhead press, is dimmed. The timing script must not read "not moving" as "resting".

**Back-to-back jumps.** When the next push follows the landing straight away (depth jump, alternating lunge jump, and the two linked jumps in consecutive broad jumps), landing and push are one pulse. The muscle never lets go in between, and two bumps per jump would also flash too often. Alternating lunge jump lights the front leg, like the other lunges.

**The fade.** A brighter level builds over the whole of its effort. A dimmer one eases off from where the effort ends, for at least 0.6 s or half the way back, whichever is longer. Where a jump leaves less room, the glow starts to change a little before the movement does. Where the legs switch, the next one starts a little later, so the first has 0.45 s to ease off.

**Fast drills.** Running and skipping drills, the sled and tank pushes and pulls, the air bike, jumping jacks and pogo hops are too fast to fade on every step. Both legs start at 0.3, build to full over three quarters of about 3.2 seconds, and ease back over the rest. That is four strides of the jog. The build lasts a whole number of loops so that it joins up, which makes it 2.3 s (jumping jacks) to 4.3 s (shuttle sprint).

## Values

Lowering and stretches were approved on 2026-12-23 on a phone page with every clip moving. The fades were picked the same day, on a page that played the jog, back squat, bench press and lunge.

| Setting | Value |
|---|---|
| Lowering | 0.4 |
| Stretches | 0.5 |
| Fast drills start at | 0.3 |
| One build of a fast drill | about 3.2 s |
| Easing off | 0.6 s, or half the way back if that is longer |
| Shortest fade from off to full | 0.25 s. Most take over 0.6 s |

## How it is built

**Timing is data, one entry per clip.** A new `lib/exerciseFigure/chalk/effortByClip.ts` holds, for each clip, its kind, and a list of `[loop phase, brightness]` points for each side. Most clips use the same list for both; clips that switch sides need two. A fast drill also says how many loops its list lasts. No clip is shared by exercises with different muscle profiles, so one entry per clip is enough. A correction from Greg goes into the timing script as a clip timed by hand, and its line here is copied from the script's output.

**Timing comes from the movement, not from `FIGURE_KEY_PHASE`.** That value marks the clearest still pose. It holds the barbell bench press at lockout and the dumbbell bench at the bottom, and 79 of the 176 clips share the value 0.35. A script in `scripts/exercise-figure/` proposes the points from the joint positions: hip height, elbow and knee angle, hand height, foot contact. It lists the clips it can't read confidently, and those are timed by hand.

**The glow travels with each frame.** `player.ts` writes a left and a right fade into `scene.hair.z` and `scene.hair.w`. Zero means fully lit, so a clip without an entry draws exactly as it does now. Step 6 keeps fading through the palette. The exercise demos' shader takes the larger of the two fades, and only one is ever in use. The shader for the sports' own gear reads the palette alone, because there `scene.hair.z` is how far the athlete has run out of the picture. The player is told when it is drawing a still, because today it can't tell.

**Stills.** A one-sided still lights whichever side is brighter at that frame, drawn at full (0.5 for stretches). If both are off at that frame, it lights the side that works next, so a still is never blank. When playback starts again, the glow eases from the still to the curve over 0.5 s instead of jumping. If the still's side is not the next one to light, it reaches zero before the other side starts. Every demo begins this way, because the app holds a still until it knows the Reduce Motion setting.

**A moving glow never quite reaches full.** The shader draws fully lit muscle one way and fading muscle another, and crossing between them makes outlines jump. Step 6 avoids that by stopping at 0.998. A moving curve does the same. Only stills, steady-full holds and clips without an entry use exactly full. Leaving a still therefore crosses that line once, as the movement starts. PR 1 renders that moment: the outline holds, and only stray pixels change.

**The shader needs four changes** in `shader.ts`:

1. The supporting-muscle stripes ignore the glow today. They fade with the main muscles. 152 clips draw stripes, and Step 6 never does, so its outline test did not cover them.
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
3. Publish the phone page: every clip moving, grouped by kind, uncertain ones first. Each shows its working side and peak moment in words, because no automated check can say whether the timing looks right. A test does catch a table entry that stops matching the script. Ten clips are timed by hand. Inchworm is timed by hand, because its hamstrings and core work at different moments.
4. Azhar approves the values and timing. Greg gets the same page.
5. Merge. All of them go live together.

**To undo it:** revert PR 2. Clips without an entry draw as they do today.

## Checks

| Check | Passes when |
|---|---|
| Coverage | Every shown clip has an entry, or is one of the 13 that light nothing |
| Curves | Brightness and side match where the curve starts over, moving glow stays at or below 0.998, and the two sides either share one curve or are never lit at the same time |
| No snaps | No outline pixel changes by more than 24/255 per 0.02 step of glow from 0 to 0.998, with the pose held still, including stripes, one side lit alone, limbs that overlap on screen, and both athletes. The step out of a still changes under 0.1% of the pixels by more than that |
| Flashes | At most 3 in any one second, for every clip × 5 skin tones. Brightness and saturated-red flashes are counted separately, and left and right pulses are added together in one shared one-second window |
| Stills | Identical to today's, except the one-sided moves and stretches listed at the end. Every one-sided still lights exactly one side, and no lit clip has a blank still |
| Step 6 | Identical to before |
| Speed | No measurable frame-time loss on Azhar's Android phone |
| Repo | `bun run test:ci`, `bun run typecheck`, lint and format pass |

Figure colours are the same on both boards, so the curves need checking once. The flash check needs to be new. The one in #448 tests brightness only, for the shorts on Chalkboard. Ember on the navy kit also counts as a [saturated-red flash](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html). It uses the older, stricter WCAG formula for red, which makes Ember on skin count too. The flash check runs on the curves for every clip.

**What the flash check found.** With the gradual fades, the most any clip counts is 2 in a second (burpee and consecutive broad jumps), and most count 1 or less. The first version had jog, pogo hops and A-skip right at 3.

**Proof recording** for PR 2, on the iPhone 18 Pro simulator as the issue asks: a strength lift, a jump, a hold, a fast drill, a one-sided move, and a Reduce Motion still. An independent reviewer checks each PR before Azhar sees it.

The athlete's steps don't change, so no Maestro flow changes. The feature map gets a line about the glow.

## Also approved

These came out of the review, and Azhar approved them with the plan on 2026-12-22:

1. **Carries and crawls count as holds,** steady at full.
2. **Bracing drills stay steady at full:** dead bug, bird dog, Pallof press, mountain climbers. Crunches and leg raises pulse like normal reps.
3. **One-arm lifts** light the working arm and that side of the chest or back. The core is drawn on both sides and brightens and dims with the working arm.
4. **Six slower drills light both legs:** high knees, A-skip, B-skip, carioca, skip, power skip. *Since 2026-12-23 every fast drill does.*

## Known exceptions

One side setting can't show different muscles working on opposite sides, so these three light both:

- **Push press:** one arm presses while both legs drive.
- **World's greatest stretch and walking spiderman:** the hip flexors stretch on the back leg while the hamstrings and glutes stretch on the front one. Both sides stay softly lit.

## Not in this work

- A pause button ([#501](https://github.com/ahmadao2214/asrafit/issues/501)).
- Changes to which muscles each exercise lights.
- Different timing for different muscles in one exercise.
- The new Step 6 finishes (#498), which keep their own glow.

## Every clip, by kind

`*` lights one side at a time (37 clips).

- **Reps (78):** goblet, lunge*, rdl, back squat, pull up, weighted pull up, push press, front squat, hip thrust, trap bar deadlift, single leg glute bridge*, bench press, kroc row*, single leg rdl*, cable woodchop, low high woodchop, band woodchop, inverted row, toes to bar, push up, side plank hip dip, overhead press, bulgarian split squat*, cossack squat*, conventional deadlift, hanging leg raise, db shoulder press, kickstand rdl*, step up*, glute bridge, assisted pistol squat*, bodyweight squat, deficit reverse lunge*, low box step up*, assisted squat, lateral lunge*, lateral step up*, single leg hip thrust*, single leg squat box*, walking lunge*, bicycle crunch, inchworm, lying leg raise, walking lunge rotation*, walking rdl reach*, assisted pull up, bar row, close grip bench press, db lateral raise, decline push up, diamond pushup, ez curl skullcrusher, feet elevated inverted row, half kneeling press*, incline push up, kneeling med ball rotation, landmine press*, pike pushup, sa db floor press*, scapular pull up, trx row, wall handstand push up, wall push up, band row, cable row, chest supported row, close grip lat pulldown, db bench press, db row*, face pull, hamstring curl, incline bench press, incline db press, lat pulldown, sa db bench press*, sa rotational bench press*, single arm cable row*, straight arm pulldown. Added later: rower, ski erg.
- **Jumps and throws (20):** jump squat, box jump warmup, kettlebell swing, skater jump*, split squat jump*, vertical jump warmup, alternating lunge jump*, broad jump, consecutive broad jumps, depth jump, pogo hops, burpee, squat thrust, explosive pushup, med ball chest pass, med ball overhead pass, med ball overhead throw warmup, med ball rotational throw, med ball slam, rotational med ball slam.
- **Lowering-led (6):** drop landing, snap down, negative pull up, nordic curl, band assisted nordic curl, deceleration skater jump*.
- **Steady at full (32):** plank, glute bridge march, plank shoulder taps, bear crawl hold, side plank, hollow body hold, knee plank, knee side plank, reverse plank, single arm plank, stability ball plank, double overhead carry, farmers carry, front rack carry, goblet carry, overhead plate carry, single arm overhead carry*, suitcase carry*, trap bar carry, zercher carry, bear crawl, quadruped belly lift, reverse bear crawl, tall kneeling pallof hold, dead bug, dead bug with reach, bird dog, bird dog band, bird dog crunch, pallof press, pallof press march, mountain climbers.
- **Gait and fast drills (19):** lateral shuffle, high knees, jumping jacks, a skip, b skip, butt kicks, carioca, heel toe walk, jog, lateral skip, power skip, shuttle sprint, skip, sled push, sprint, tank push. Added later: air bike, sled pull, tank pull.
- **Stretches and mobility (15):** world's greatest stretch (wgs), hip 90 90, hip circles, standing rotation reach, walking knee hug*, walking spiderman, arm circles, hip flexor stretch*, thoracic rotation, arm cross body stretch*, cat cow, scorpion stretch*, shoulder pass through, walking cradle stretch*, walking quad stretch*.
- **Unlit (11):** lateral lean, aggressive dribble, ankle circles, foam roll adductors, foam roll calves, foam roll glutes, foam roll hamstrings, foam roll it band, foam roll lats, foam roll quads, foam roll thoracic.
