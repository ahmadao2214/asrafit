import { MOTION_BASE64 } from "../../assets/exercise-figure";
import { len, sub } from "../exerciseFigure/chalk/pose";
import { FIGURE_KEY_PHASE, teachingClipForSlug } from "../exerciseFigure/clips";
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  sampleMotion,
} from "../exerciseFigure/motion";
import type { Vec3 } from "../exerciseFigure/types";

// convex/seedData.ts: "stick each landing for 2 seconds before next jump".
const HZ = 100;
const FLOOR = 0.02;

const clip = teachingClipForSlug("deceleration_skater_jump")!;
const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]));
const period = motion.loopFrames / motion.consts.fps;
const steps = Math.round(period * HZ);
const frame = createFrameInputs(motion);
const samples = Array.from({ length: steps }, (_, i) => {
  sampleMotion(motion, (i * period) / steps, frame);
  const j = frame.joints;
  return {
    pelvis: [...j.pelvis] as Vec3,
    l: [...j.ball_l] as Vec3,
    r: [...j.ball_r] as Vec3,
  };
});
const at = (i: number) => samples[((i % steps) + steps) % steps];

// Every run of samples where `keep` holds, walking around the loop seam.
function runs(keep: (i: number) => boolean) {
  const start = samples.findIndex((_, i) => !keep(i));
  if (start < 0) return [{ from: 0, length: steps }];
  const found: { from: number; length: number }[] = [];
  for (let n = 1; n <= steps; n++) {
    const i = start + n;
    if (!keep(i)) continue;
    if (keep(i - 1) && found.length) found[found.length - 1].length++;
    else found.push({ from: i, length: 1 });
  }
  return found;
}

const sides = ["l", "r"] as const;
const other = { l: "r", r: "l" } as const;

it("lands each skater jump on one foot and sticks it for two seconds before the next load", () => {
  for (const side of sides) {
    const planted = runs(
      (i) => at(i)[side][2] < FLOOR && at(i)[other[side]][2] > FLOOR,
    );
    expect(planted).toHaveLength(1);
    const { from, length } = planted[0];
    // A held stick: pelvis speed under 4 cm/s, measured over a 0.1 s window.
    const inside = (i: number) => (((i - from) % steps) + steps) % steps;
    const still = (i: number) =>
      inside(i) >= 5 &&
      inside(i) < length - 5 &&
      len(sub(at(i + 5).pelvis, at(i - 5).pelvis)) / 0.1 < 0.04;
    const holds = runs(still);
    const hold = holds.reduce((a, b) => (b.length > a.length ? b : a));
    expect({ side, hold: hold.length / HZ >= 2 }).toEqual({ side, hold: true });
    // The planted shoe never slides: still through the stick, within 4 mm from touchdown to toe-off.
    const plant = at(hold.from + (hold.length >> 1))[side];
    for (let n = 0; n < length; n++) {
      const i = from + n;
      const xy = Math.hypot(
        at(i)[side][0] - plant[0],
        at(i)[side][1] - plant[1],
      );
      expect(xy).toBeLessThan(0.004);
      if (
        inside(i) >= inside(hold.from) &&
        inside(i) < inside(hold.from) + hold.length
      ) {
        expect(len(sub(at(i)[side], plant))).toBeLessThan(0.002);
      }
      expect(at(i)[other[side]][2]).toBeGreaterThan(FLOOR);
    }
  }
});

it("keeps the quick takeoff and a single 0.35 s flight between landings", () => {
  const flights = runs((i) => at(i).l[2] > FLOOR && at(i).r[2] > FLOOR);
  expect(flights).toHaveLength(2);
  for (const { length } of flights) {
    expect(length / HZ).toBeGreaterThan(0.28);
    expect(length / HZ).toBeLessThan(0.45);
  }
});

it("shows the held landing as its key pose", () => {
  const key = Math.round(FIGURE_KEY_PHASE[clip] * steps);
  const { l, r } = at(key);
  expect(Math.min(l[2], r[2])).toBeLessThan(FLOOR);
  expect(Math.max(l[2], r[2])).toBeGreaterThan(0.08);
  expect(len(sub(at(key + 10).pelvis, at(key - 10).pelvis)) / 0.2).toBeLessThan(
    0.04,
  );
});
