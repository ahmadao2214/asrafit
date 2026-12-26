# Suggested weights for related lifts

An athlete can enter a max for three lifts: back squat, bench press and trap bar deadlift. This gives the exercises close to those three a starting weight. Decided on 2026-12-23. A coach has since reviewed the weights, and 14 of the 22 ratios changed.

The rules are in `convex/relatedLoads.ts`. `convex/suggestedLoads.ts` applies them to a workout. At home, `convex/homeWeights.ts` then turns the weight into one the athlete owns, and `convex/fitRows.ts` changes the exercise where that weight can't do the job.

## What the athlete sees

- **On the workout's rows:** the weight alone, "55 lb × 2" for one in each hand. At home, with their weights saved, it is drawn beside its words.
- **An estimate:** the How to page says "About 55 lb each hand", and a tap says "Estimated from your 180 lb bench press. Adjust to what feels right." The effort (RPE) stays beside it. During the workout the set in hand says "About" until they log one.
- **Their own last weight,** once they have logged the lift: "55 lb each hand", from any workout.
- **No weight:** the effort, and "Add your bench press max" where that max would give one. This also fixes nine barbell lifts that showed no weight, no % and no effort.

## The rules

1. The number is a starting suggestion. What the athlete lifts replaces it, and a newer max doesn't change it back.
2. There is one ratio per exercise for every sport. Sport, phase and age act through the reps and effort already prescribed.
3. Weight = max × ratio × the share of a max the dose asks for. The share is the plan's % where the lift has one. Otherwise it comes from the reps and the easier end of the effort: 6 reps at RPE 7–8 is a weight they could lift 9 times, 77% (Epley, as everywhere in the app).
4. It is 10% lighter in the first year of training, at ages 14–17, and for one-sided lifts. Once, even if several apply. Then it rounds down to 5 lb.
5. A barbell estimate under 45 lb or a dumbbell under 5 lb shows effort instead. A dumbbell estimate stops at 100 lb, since few gyms have heavier.
6. A dumbbell weight is one dumbbell. At home without a bar, a Romanian deadlift is a dumbbell in each hand, so its ratio is halved.
7. The next workout uses the heaviest weight where every set got its reps. If none did, it uses 5 lb under the lightest tried. If that is under rule 5's floor, it shows effort. Nothing goes up by itself.
   Only the coach's number of sets counts **[Coach]**. The next workout is the same with and without the sets added on top, by "+ Add set", by Edit or by a longer clock, and one of those never stands in for a skipped set. History, records and the finish count them all. With fewer sets than the coach's, all that are left count. (`plannedSetsIn`)
8. When a new phase changes the reps or effort, the weight is converted with the same math and goes up by 10% at most, or 5 lb if that is more. Rule 5's floor applies here too. While they lift what is shown, every phase converts from the same first weight, not from the last converted one, so rounding doesn't add up: eight plans done as shown end on the weights they started with. The 10% counts from the last workout. Lifting more, lifting less or missing starts again from rule 7's weight.
9. An estimate is never saved as a max, never counts as a new best and never feeds another estimate.
10. A started workout keeps the weights it showed (`scalingSnapshot.prescriptions`).
11. The three main lifts work exactly as before. Rows, pull-ups, overhead presses, carries, swings and throws stay on effort.

Two limits: only the last 60 finished workouts are searched for a logged weight, and a weight logged before this shipped isn't reused for a lift with a dumbbell in each hand, because it could mean one or both.

## Weights the athlete owns

A home athlete can save the dumbbells and kettlebells they have, on Profile under Training equipment. Each suggestion, whether an estimate or their own last weight, then becomes one of them.

1. It is the heaviest weight they own at or under the suggestion.
2. A lift with one in each hand needs a pair. A lift held as one weight can use half of a pair.
3. A lift done with a dumbbell or a kettlebell looks at both. A tie goes to the dumbbell.
4. If everything they own is lighter, it is their heaviest.
5. If everything they own is heavier, an adult gets the lightest one when it is one step over at most (5 lb, or 10% where that is more) and they can still do its fewest reps with it at the effort planned, by the same formula as every estimated max here. For 8 reps at RPE 7, 70 lb where 65 was planned leaves 5. 25 lb where 20 was planned leaves 2, so it isn't given. Ages 14 to 17 never get a weight over the suggestion. Further over, or with one where the lift needs two, there is no weight, and the exercise changes (below).
6. If the weight they last lifted is gone, the same rule starts from that weight. If it was itself a fitted weight, it starts from the suggestion behind it (rule 8).
7. With nothing saved, the suggestion stays as it was.
8. Lifting a fitted weight as asked doesn't change the suggestion behind it, up or down. The next workout starts from that same suggestion and fits it again. If they buy heavier weights, the suggestion is there for them.
9. Lifting more than the workout showed doesn't lower that suggestion while the weight is under three quarters of it. Shown 25 on a suggestion of 55, a borrowed 30 says what was in the room, not what they can lift. From three quarters up (41.25 here), what they lifted counts. Where nothing they own can be used and no weight shows, any weight counts as more than shown.
10. While the suggestion is still an estimate they haven't lifted, each workout estimates it again from the max they have now. A bench press max going from 180 to 230 moves it from 55 to 70, and back down if the max goes back down. It never goes under what they lifted in their last workout. With no max any more, the saved one is converted.

**Over several phases.** Someone with only 25s whose suggestion is 45 stays on 25 in every phase. The suggestion follows rule 8 above, so neither rounding nor fitting adds up. A missed set, a lighter weight, or one near the suggestion starts again from what they lifted, as it does for everyone. After a miss, completing something lighter doesn't bring the old suggestion back. Lifting more does. When the weight shown was lighter than the suggestion and every miss was heavier than the weight shown, 5 lb under the lightest miss counts if it is more than they completed: shown 25 on a suggestion of 55, then 25 done and 45 missed is 40. It never goes over the suggestion this way: 25 done and 100 missed is 55, and so is 100 missed with nothing done. Shown the suggestion itself, it is what they completed, as for everyone: shown 55, then 55 done and 65 missed is 55.

**When it applies.** Only at home, a single workout switched to Home included, and only to the kinds picked in their equipment. Dumbbells they unpick stay saved and are ignored. If a kind is picked but not filled in, and nothing filled in can be used, the suggestion stays, because the right weight may be there.

**What is saved.** `homeWeights` on `user_programs`, in pounds: each weight as a pair or one, and one adjustable range a kind. Any suggestion inside the range counts as owned. `userPrograms.setHomeWeights` changes only the kinds it is sent, and an empty kind is removed. With `from`, what the phone changed them from, it makes only the difference, so weights another phone saved meanwhile stay. The racks in the workout and in Profile send it. The server allows 1 to 200 lb in halves, 40 weights a kind. It is apart from `equipmentSetup` because installed apps save that whole and would erase it.

**What a caller gets.** `ownedFit.suggested` is the weight before it was fitted, and `ownedFit.gear` is what to pick up. The row's `targetWeight` is lighter than `ownedFit.suggested` when they don't own the suggestion. It is heavier only by rule 5's one step. `gear` and `targetWeight` are both missing when nothing they own can be used, with `needsTwo` where one more of the same would do. `ownedFit.raisedTo` is the plan after a raise ("When the weight can't grow"). It is for reps and words only, never for a weight. A fitted weight is never "About" on a screen, and not an estimate to the assistant connector.

**What a started workout keeps.** The fitted weight and `ownedFit` on its row, and `unfitted` in `scalingSnapshot.prescriptions`: the suggestion rules 8 to 10 start from, with its dose and the max it came from. It is there also when nothing they own could be used. Every athlete's workout saves `unfitted`, with or without weights they own. A workout from before that was saved carries on from the weight lifted.

## When their weights don't match

`convex/gearFit.ts` has every number and list, `convex/fitRows.ts` changes the exercise. It runs wherever a workout is built, after the swaps for missing gear, and only at home with weights saved. One part is for everyone who trains at home without some gear: a bodyweight exercise in place of a weighted one gets a range, such as push-ups for 8–20, also with no weights saved.

| Their weight | Reps | Exercise |
| --- | --- | --- |
| The plan | The coach's | The same |
| Lighter | From the coach's up to the same effort: 8 with 35 lb where 45 was planned is 8–19, and with 45 of 50 it is 8–12. Never over 20 | The same |
| So light the same effort takes more than 20 reps | Up to 20 | The first harder one on the list (`HARDER`) that their weights fit. If none does, one that comes 10 points closer. If none does, the same |
| One step over, adults, and they can still do the fewest reps with it | 5 up to the coach's. Sets of 5 or fewer keep their reps | The same |
| Further over, or over at all at ages 14 to 17, or one where it needs two | The coach's | The first home swap they can do. A lunge stays, without weight |

- A bodyweight exercise in place of a weighted one goes up to 20 reps.
- On a first plan (Novice), the harder exercise is a beginner's one, as Swap recommends. If the list has none, it is more reps. An exercise swapped in for a weight that is too heavy, or that needs two, is a beginner's one too.
- Push-ups replace a dumbbell press only where the heaviest they can use is under 35 lb.
- A changed exercise keeps its row's sets and rest. No exercise joins a workout twice.
- **Going back.** Swap offers the replaced exercise first. The app remembers that choice (`homeWeights.keep`) until their weights change. It doesn't bring back an exercise whose gear they no longer have.
- **After one step over.** Every set at the coach's reps makes that weight the plan. Fewer is a missed set (below), and the plan stays as it was.
- `reps` always stays the coach's number. The other end is in `repsTo` or `repsFrom`, so an app that doesn't know them shows a normal set.

**For the coach to confirm.** Each is marked `[Coach]` in `gearFit.ts`: 20 as the most reps, also in Sharpen (6–20); the `HARDER` lists and their order; 35 lb for push-ups; 5 lb or 10% as one step, first-year adults included, and only where 5 reps are still there; only beginner's exercises as the harder ones on a first plan; no going over when the next one down is far off; a dumbbell row, not a reverse plank, for a pull-up; a changed exercise keeping its row's sets and rest.

## When the weight can't grow

At home with weights saved, an athlete who does every planned set always gets something harder the next time: more reps, a heavier weight, a harder exercise or a slower way down, up to the last rung. `convex/ladder.ts` reads how far they got.

**More reps first, then the next weight they own.** It doesn't matter what else they own. With 45s and 50s and a plan of 45, it is 8 with the 45s, then 8–13 with the 45s, then the 50s for 8.

- Every planned set with the weight the app gave, for all the coach's reps, raises the plan 5 lb. That weight can be a little under the plan: a 20 kg pair is 44 lb, and does for 45. A set that was skipped, short or lighter doesn't raise it.
- A plan over the weight they get opens its range at once: 45 of 50 is 8–12. A first workout shows the coach's reps wherever they own the plan.
- A heavier weight comes only once their reps prove it, and for the coach's reps, with no range yet.
- Within 10% nothing else changes: no other exercise, and no mark that they need a heavier one.
- Not in Sharpen, where the reps are low on purpose. A weight that fits the plan they have proven keeps the coach's reps there. A lighter one gets its range, as in every phase.

**To wait for a heavier weight instead.** The rule once asked for more reps only where they owned no pair 5 lb up, and left the others at the coach's reps until they picked it up themselves. To go back to that, `fitToOwned` says whether they own the plan plus 5 lb, and `withLoad` in `suggestedLoads.ts` doesn't raise the plan (`isDue`) there.

**What it never touches:** exercises without a suggested weight (power, jumps, swings, carries, rows, shoulder presses), the three lifts with a max of their own, doses in seconds or distance, and sets given as a share of a max with no effort. The lighter weeks have fewer sets, not other reps, so they count like any week.

The steps:

1. **More reps.** The first set opens at what the first set reached last time, and Log Set asks how many the athlete did.
2. **A raised plan.** Every set at the top of the range, where that top is the plan's own effort, is worth the plan. The plan goes up 5 lb, and the range starts again from there, unless a heavier weight they own is proven now. A raised plan's top rounds up, because those reps are all the proof there is: where 50 lb takes 16.2 reps to equal it, the row asks for 17. Where it takes more than 20, doing 20 doesn't raise the plan again, and step 3 comes next.
3. **A harder exercise.** Every set at the most reps worth doing (20) brings the next harder one from the same list as above, or the next harder push-up. Any harder one will do here, however little.
4. **A slower way down.** With no harder one left, 3 seconds to lower, and the reps start again. An exercise the athlete went back to does this too, and stays. A slow workout counts as done like any other: every set, at the most reps.

**After a missed set.** One set short of the coach's reps doesn't take the exercise away, on any rung.

- The plan comes down to 5 lb under that weight, as after any miss. A lighter weight that fits it (within 10%) is the next one, for the coach's reps.
- With no such weight, it is the same weight again, for the fewest reps they did: 8, 8 and 7 with only 45s becomes 45 for 5–7. The first set opens at 7.
- Every set at that top brings one rep more, up to the coach's: after 6s it is 5–7, then 8. Then the plan is that weight again.
- It is never under 5 reps, or one fewer than the coach's in a set of 5 or less. After 8, 8 and 4 it is 5.
- The exercise changes only when more than half of the sets they logged with that weight are under those fewest reps, as in 8, 4 and 4.
- An exercise that took another's place stays in that row after a miss. No other row takes it.
- Ages 14 to 17 follow the same rule: the same weight for one rep more than their last full workout, and a heavier one only when it is proven.

- **Nothing is stored for the athlete.** How far they got is read back from their finished workouts, so a new weight that fits ends all of it.
- **Every set of the coach's has to be there**, with the weight the row showed. A skipped set, a lighter one or a missing one changes nothing. A set they added doesn't count, for or against (rule 7), and doesn't stand in for one they left out.
- **Home goes on from home.** With their own weights, a lift goes on from the last workout they did with them, so a gym day in between undoes nothing. A gym workout since counts only where it showed more, where they missed a set with that same weight, or where most sets failed with a lighter one.
- **A raised plan isn't proven yet.** They did as much as the plan before it. So the raise sets the reps to reach and the words on the screen, never a weight. `ownedFit.suggested` stays the proven plan, and the raise is kept apart in `ownedFit.raisedTo`, read only through `planToReach`. A weight above the proven plan is given only the way any weight over a plan is: adults, one step, with 5 reps still there. At ages 14 to 17 it isn't given until they prove it.
- **Only with their own weights.** At the gym, or once their weights are cleared, the row shows the proven plan and the raise ends. Someone with no weights saved gets only the first part: the first set opens at last time's reps.
- **A heavier set that failed proves nothing**, also when the plan was raised.
- **On a first plan** the harder exercise is a beginner's one here too. With none left, it is the slower way down.
- **The next weight up.** The open row names it (`Next 30 lb`) once every set reached the top, if one step up would do. It is at least 2.5 lb more, so kg weights don't bring a 1 lb step. A tap adds it to their weights. Undo takes it out again. It brings back the exercises they had gone back to when that leaves the same weights as before, and not when another phone changed them meanwhile.
- **In History** a lift whose weight hasn't gone up shows its reps instead: `15 → 18`.

**For the coach to confirm:** 5 lb as the raise (`PLAN_RAISE`), also where they own the next weight; 5 as the fewest reps after a missed set (`LEAST_REPS`), and one rep more at a time on the way back; more than half of the sets as too heavy (`FAILED_SHARE`); only the coach's own sets deciding what comes next (`plannedSetsIn`); what a gym workout says about home (`showsLess`); 3 seconds as the slower way down (`SLOW_SECONDS`), and the push-ups' order: regular, diamond, feet up.

## The ratios

Each is the lift's own max over the parent's: the whole bar, or **one** dumbbell. The Confidence column says where it comes from:

- **Coach**: set from the coach review below, not from a study's low end. The studies are listed for comparison. Dumbbell bench press is now above what they measured, and the split squat, the lunges and the step-up are below it.
- **High, Medium, Low**: how well the studies support it. We take the low end of what they found, or less.
- **Judgment**: no study was found.

The coach reviewed the lifts not marked Coach too, and their ratios stayed.

| Lift | Ratio | Confidence | Where it comes from |
| --- | --- | --- | --- |
| **From bench press** | | | |
| Dumbbell bench press | 0.45 each hand | Coach | Was 0.415. Studies: 17% less than the bar in 12 trained men ([Saeterbakken 2011](https://pubmed.ncbi.nlm.nih.gov/21225489/)); 0.42 in [van den Tillaar 2012](https://pubmed.ncbi.nlm.nih.gov/22158100/) |
| Close-grip bench press | 0.90 | High | 0.94 ([Lockie 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5765782)) and 0.95 ([Lockie 2018](https://www.mdpi.com/2075-4663/6/3/97)), taken down a little |
| Incline bench press | 0.815 | Coach | Was 0.78, measured on a 30° bench in 30 trained adults ([study](https://pmc.ncbi.nlm.nih.gov/articles/PMC7579505)), with 0.88 at 15° and 0.71 at 45° |
| Incline dumbbell press | 0.35 each hand | Coach | Was 0.32, the old incline and dumbbell ratios multiplied |
| Single-arm dumbbell bench press | 0.425 | Coach | Was 0.38, worked out from reps with one arm and two in 40 football players ([Heinecke 2021](https://pubmed.ncbi.nlm.nih.gov/33666593/)) |
| Single-arm floor press | 0.38 | Judgment | What the single-arm bench press had before the review |
| Single-arm rotational bench press | 0.34 | Coach | Was 0.30, judgment |
| **From back squat** | | | |
| Front squat | 0.71 | Medium | 25 trained men ([Sinclair 2016](https://wnus.usz.edu.pl/cejssm/file/article/download/1297.pdf)). Coaches often use 0.80–0.85 |
| Bulgarian split squat | 0.225 each hand | Coach | Was 0.25. Studies: 0.50 to 0.70 with a bar ([low](https://pmc.ncbi.nlm.nih.gov/articles/PMC13070802), [high](https://pmc.ncbi.nlm.nih.gov/articles/PMC12597917)), split over two dumbbells |
| Reverse lunge, walking lunge | 0.225 each hand | Coach | Was 0.25. Studies: lunges in general, about 0.52 to 0.71 ([Ebben 2008](https://pubmed.ncbi.nlm.nih.gov/18978614/), [Wong 2010](https://pubmed.ncbi.nlm.nih.gov/20838250/)) |
| Step-up | 0.225 each hand | Coach | Was 0.25. Studies: 0.50 to 0.74 with a bar, the same two studies |
| Goblet squat | 0.32 | Coach | Was 0.30, judgment |
| Deficit reverse lunge | 0.195 each hand | Coach | Was 0.20, judgment |
| Lateral lunge | 0.14 | Coach | Was 0.15, judgment |
| Lateral step-up | 0.12 each hand | Judgment | |
| **From trap bar deadlift** | | | |
| Conventional deadlift | 0.88 | Coach | Was 0.87. Studies: 0.87 with high handles ([Lockie 2018](https://pubmed.ncbi.nlm.nih.gov/28394830/)) to 1.00 ([Camara 2016](https://pubmed.ncbi.nlm.nih.gov/26840440/)) |
| Hip thrust | 0.80 | Low | A study of untrained men works out near 1.1 ([study](https://pmc.ncbi.nlm.nih.gov/articles/PMC6914863)). Held well under it |
| Romanian deadlift | 0.65 | Judgment | No study tested both |
| Single-leg RDL | 0.18 | Low | [Ebben 2010](https://pubmed.ncbi.nlm.nih.gov/20072071/) works out near 0.34 in total. One dumbbell and balance limit it first |
| Kickstand RDL | 0.17 each hand | Judgment | |
| Single-leg deadlift | 0.115 each hand | Coach | Was 0.12, judgment |

**What the evidence doesn't cover.** Nearly all of it is young trained men. In Ebben 2010 a squat max did not predict hamstring lifts for the 13 women at all, and only one study here tested teenagers. Studies disagree on whether single-leg lifts are predicted less well than two-leg ones (Ebben 2008 says yes, Wong 2010 no), so the 10% off for one-sided lifts is caution, not a finding.

## The coach review

The coach marked 66 suggestions heavy, light or right: these 22 lifts in Build, Train and Sharpen, for an athlete aged 18–35 with 2–5 years of training, a 275 lb squat, a 180 lb bench press and a 335 lb trap bar deadlift. The athlete's training category is 2 (Power), which sets the reps and effort behind each weight. The marks came without target weights. The new ratios are ours: the smallest step that satisfies the marks.

| Lift | Build | Train | Sharpen |
| --- | --- | --- | --- |
| Dumbbell bench press | 50 → 55 | 50 → 55 | 60 → 65 |
| Incline bench press | 90 → 95 | 95 → 100 | 105 → 110 |
| Incline dumbbell press | 40 → 45 | 40 → 45 | 45 → 50 |
| Single-arm dumbbell bench press | 40 → 45 | 45 → 50 | 45 → 55 |
| Single-arm rotational bench press | 30 → 35 | 35 → 40 | 35 → 40 |
| Goblet squat | 50 → 55 | 55 → 60 | 65 → 70 |
| Bulgarian split squat, reverse lunge, walking lunge, step-up | 40 → 35 | 45 → 40 | 50 → 45 |
| Deficit reverse lunge | 35 → 30 | 35 | 40 → 35 |
| Lateral lunge | 25 → 20 | 25 | 30 → 25 |
| Conventional deadlift | 185 → 190 | 200 → 205 | 215 → 220 |
| Single-leg deadlift | 25 → 20 | 25 | 25 |

**Six of the 66 marks are not met.** Each lift has one ratio for all three phases (rule 2), and no single ratio satisfies all three marks on these lifts:

| Lift | Phase | The mark | Now |
| --- | --- | --- | --- |
| Hip thrust | Build | 170 is heavy | 170 |
| Lateral step-up | Train | 20 is heavy | 20 |
| Front squat | Sharpen | 145 is light | 145 |
| Conventional deadlift | Build | 185 was right | 190 |
| Deficit reverse lunge | Sharpen | 40 was right | 35 |
| Lateral lunge | Sharpen | 30 was right | 25 |

**Ties go lighter where the lift was marked heavy.** The deficit reverse lunge and the lateral lunge met two of their three marks before the review and still do. Their old ratios missed the heavy mark in Build, and the new ones miss the right mark in Sharpen.

## Checks

- `convex/__tests__/phaseWeights.test.ts` does eight plans as shown, through the real start and finish functions, and fails if any of the 22 lifts gets lighter.
- `convex/__tests__/homeWeights.test.ts` covers each rule for the weights an athlete owns, and reads them back on every screen's query.
- `convex/__tests__/gearFit.test.ts` covers the reps, the changed exercises and the way back, from the workout screen through Start and Finish, with a check that ages 14 to 17 never get more than a lift wants.
- `convex/__tests__/ladder.test.ts` climbs the ladder through the real start and finish functions.
- `convex/__tests__/relatedLoads.test.ts` runs 108 athlete profiles at eight strengths and names any odd weight: a harder variation heavier than the easier one, or a beginner starting above an experienced adult.
- The same file pins all 66 reviewed weights, so a changed ratio or dose that moves one fails there.
- **Beta goal:** 7 in 10 first suggestions within 5 lb of what the athlete lifted. An exercise that misses gets a new ratio or goes back to effort.
