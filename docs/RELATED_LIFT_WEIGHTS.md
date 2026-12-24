# Suggested weights for related lifts

An athlete can enter a max for three lifts: back squat, bench press and trap bar deadlift. This gives the exercises close to those three a starting weight. Decided with Azhar on 2026-12-23. Greg reviews the ratios by testing the build, and nothing ships before he approves.

The rules are in `convex/relatedLoads.ts`. `convex/suggestedLoads.ts` applies them to a workout.

## What the athlete sees

- **An estimate:** "About 55 lb each hand". A tap says "Estimated from your 180 lb bench press. Adjust to what feels right." The effort (RPE) stays beside it. "About" goes once they log a set.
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
8. When a new phase changes the reps or effort, the weight is converted with the same math and goes up by 10% at most, or 5 lb if that is more. Rule 5's floor applies here too.
9. An estimate is never saved as a max, never counts as a new best and never feeds another estimate.
10. A started workout keeps the weights it showed (`scalingSnapshot.prescriptions`).
11. The three main lifts work exactly as before. Rows, pull-ups, overhead presses, carries, swings and throws stay on effort.

Two limits: only the last 60 finished workouts are searched for a logged weight, and a weight logged before this shipped isn't reused for a lift with a dumbbell in each hand, because it could mean one or both.

## The ratios

Each is the lift's own max over the parent's: the whole bar, or **one** dumbbell. Where studies measured it, we take the low end. **Judgment** means no study was found, so those need Greg most.

| Lift | Ratio | Confidence | Where it comes from |
| --- | --- | --- | --- |
| **From bench press** | | | |
| Dumbbell bench press | 0.415 each hand | High | 17% less than the bar in 12 trained men ([Saeterbakken 2011](https://pubmed.ncbi.nlm.nih.gov/21225489/)); 0.42 in [van den Tillaar 2012](https://pubmed.ncbi.nlm.nih.gov/22158100/) |
| Close-grip bench press | 0.90 | High | 0.94 ([Lockie 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5765782)) and 0.95 ([Lockie 2018](https://www.mdpi.com/2075-4663/6/3/97)), taken down a little |
| Incline bench press | 0.78 | Medium | 30° bench, 30 trained adults ([study](https://pmc.ncbi.nlm.nih.gov/articles/PMC7579505)). It was 0.88 at 15° and 0.71 at 45° |
| Incline dumbbell press | 0.32 each hand | Low | The incline and dumbbell ratios multiplied |
| Single-arm dumbbell bench press | 0.38 | Low | Worked out from reps with one arm and two in 40 football players ([Heinecke 2021](https://pubmed.ncbi.nlm.nih.gov/33666593/)) |
| Single-arm floor press | 0.38 | Judgment | As the single-arm bench press |
| Single-arm rotational bench press | 0.30 | Judgment | |
| **From back squat** | | | |
| Front squat | 0.71 | Medium | 25 trained men ([Sinclair 2016](https://wnus.usz.edu.pl/cejssm/file/article/download/1297.pdf)). Coaches often use 0.80–0.85 |
| Bulgarian split squat | 0.25 each hand | Low | 0.50 to 0.70 with a bar ([low](https://pmc.ncbi.nlm.nih.gov/articles/PMC13070802), [high](https://pmc.ncbi.nlm.nih.gov/articles/PMC12597917)), split over two dumbbells |
| Reverse lunge, walking lunge | 0.25 each hand | Low | Lunges in general, about 0.52 to 0.71 ([Ebben 2008](https://pubmed.ncbi.nlm.nih.gov/18978614/), [Wong 2010](https://pubmed.ncbi.nlm.nih.gov/20838250/)) |
| Step-up | 0.25 each hand | Low | 0.50 to 0.74 with a bar, the same two studies |
| Goblet squat | 0.30 | Judgment | |
| Deficit reverse lunge | 0.20 each hand | Judgment | |
| Lateral lunge | 0.15 | Judgment | |
| Lateral step-up | 0.12 each hand | Judgment | |
| **From trap bar deadlift** | | | |
| Conventional deadlift | 0.87 | High | 0.87 with high handles ([Lockie 2018](https://pubmed.ncbi.nlm.nih.gov/28394830/)) to 1.00 ([Camara 2016](https://pubmed.ncbi.nlm.nih.gov/26840440/)) |
| Hip thrust | 0.80 | Low | A study of untrained men works out near 1.1 ([study](https://pmc.ncbi.nlm.nih.gov/articles/PMC6914863)). Held well under it |
| Romanian deadlift | 0.65 | Judgment | No study tested both |
| Single-leg RDL | 0.18 | Low | [Ebben 2010](https://pubmed.ncbi.nlm.nih.gov/20072071/) works out near 0.34 in total. One dumbbell and balance limit it first |
| Kickstand RDL | 0.17 each hand | Judgment | |
| Single-leg deadlift | 0.12 each hand | Judgment | |

**What the evidence doesn't cover.** Nearly all of it is young trained men. In Ebben 2010 a squat max did not predict hamstring lifts for the 13 women at all, and only one study here tested teenagers. Studies disagree on whether single-leg lifts are predicted less well than two-leg ones (Ebben 2008 says yes, Wong 2010 no), so the 10% off for one-sided lifts is caution, not a finding.

## Checks

- `convex/__tests__/relatedLoads.test.ts` runs 108 athlete profiles at eight strengths and names any odd weight: a harder variation heavier than the easier one, or a beginner starting above an experienced adult.
- **Beta goal:** 7 in 10 first suggestions within 5 lb of what the athlete lifted. An exercise that misses gets a new ratio or goes back to effort.
