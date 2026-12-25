// Written by scripts/exercise-art/build.ts. Don't edit it: change poses.ts and run the script.
import type { ImageSourcePropType } from 'react-native'
import type { Athlete } from './exerciseFigure/athlete'
import type { Scheme } from './sportTokens'

/** The bare skin, to be tinted, and what goes over it on each board. */
export type ExercisePictureLayers = Readonly<Record<Scheme | 'skin', ImageSourcePropType>>

/** The still of each exercise that can be on a workout's rows, by its slug. */
export const EXERCISE_PICTURES: Readonly<
  Record<string, Readonly<Record<Athlete, ExercisePictureLayers>>>
> = {
  '90_90_hip_stretch': {
    standard: {
      skin: require('../assets/images/exercises/90-90-hip-stretch-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/90-90-hip-stretch-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/90-90-hip-stretch-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/90-90-hip-stretch-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/90-90-hip-stretch-female-light.webp'),
      chalkboard: require('../assets/images/exercises/90-90-hip-stretch-female-dark.webp'),
    },
  },
  a_skip: {
    standard: {
      skin: require('../assets/images/exercises/a-skip-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/a-skip-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/a-skip-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/a-skip-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/a-skip-female-light.webp'),
      chalkboard: require('../assets/images/exercises/a-skip-female-dark.webp'),
    },
  },
  ab_bicycle: {
    standard: {
      skin: require('../assets/images/exercises/ab-bicycle-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/ab-bicycle-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/ab-bicycle-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/ab-bicycle-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/ab-bicycle-female-light.webp'),
      chalkboard: require('../assets/images/exercises/ab-bicycle-female-dark.webp'),
    },
  },
  aggressive_dribble: {
    standard: {
      skin: require('../assets/images/exercises/aggressive-dribble-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/aggressive-dribble-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/aggressive-dribble-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/aggressive-dribble-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/aggressive-dribble-female-light.webp'),
      chalkboard: require('../assets/images/exercises/aggressive-dribble-female-dark.webp'),
    },
  },
  air_bike: {
    standard: {
      skin: require('../assets/images/exercises/air-bike-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/air-bike-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/air-bike-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/air-bike-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/air-bike-female-light.webp'),
      chalkboard: require('../assets/images/exercises/air-bike-female-dark.webp'),
    },
  },
  alternating_lunge_jump: {
    standard: {
      skin: require('../assets/images/exercises/alternating-lunge-jump-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/alternating-lunge-jump-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/alternating-lunge-jump-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/alternating-lunge-jump-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/alternating-lunge-jump-female-light.webp'),
      chalkboard: require('../assets/images/exercises/alternating-lunge-jump-female-dark.webp'),
    },
  },
  ankle_circles: {
    standard: {
      skin: require('../assets/images/exercises/ankle-circles-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/ankle-circles-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/ankle-circles-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/ankle-circles-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/ankle-circles-female-light.webp'),
      chalkboard: require('../assets/images/exercises/ankle-circles-female-dark.webp'),
    },
  },
  arm_circles: {
    standard: {
      skin: require('../assets/images/exercises/arm-circles-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/arm-circles-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/arm-circles-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/arm-circles-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/arm-circles-female-light.webp'),
      chalkboard: require('../assets/images/exercises/arm-circles-female-dark.webp'),
    },
  },
  arm_cross_body_stretch: {
    standard: {
      skin: require('../assets/images/exercises/arm-cross-body-stretch-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/arm-cross-body-stretch-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/arm-cross-body-stretch-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/arm-cross-body-stretch-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/arm-cross-body-stretch-female-light.webp'),
      chalkboard: require('../assets/images/exercises/arm-cross-body-stretch-female-dark.webp'),
    },
  },
  ascending_skater_jumps: {
    standard: {
      skin: require('../assets/images/exercises/ascending-skater-jumps-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/ascending-skater-jumps-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/ascending-skater-jumps-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/ascending-skater-jumps-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/ascending-skater-jumps-female-light.webp'),
      chalkboard: require('../assets/images/exercises/ascending-skater-jumps-female-dark.webp'),
    },
  },
  assisted_pistol_squat: {
    standard: {
      skin: require('../assets/images/exercises/assisted-pistol-squat-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/assisted-pistol-squat-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/assisted-pistol-squat-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/assisted-pistol-squat-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/assisted-pistol-squat-female-light.webp'),
      chalkboard: require('../assets/images/exercises/assisted-pistol-squat-female-dark.webp'),
    },
  },
  assisted_pull_up: {
    standard: {
      skin: require('../assets/images/exercises/assisted-pull-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/assisted-pull-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/assisted-pull-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/assisted-pull-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/assisted-pull-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/assisted-pull-up-female-dark.webp'),
    },
  },
  assisted_squat: {
    standard: {
      skin: require('../assets/images/exercises/assisted-squat-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/assisted-squat-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/assisted-squat-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/assisted-squat-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/assisted-squat-female-light.webp'),
      chalkboard: require('../assets/images/exercises/assisted-squat-female-dark.webp'),
    },
  },
  b_skip: {
    standard: {
      skin: require('../assets/images/exercises/b-skip-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/b-skip-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/b-skip-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/b-skip-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/b-skip-female-light.webp'),
      chalkboard: require('../assets/images/exercises/b-skip-female-dark.webp'),
    },
  },
  back_squat: {
    standard: {
      skin: require('../assets/images/exercises/back-squat-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/back-squat-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/back-squat-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/back-squat-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/back-squat-female-light.webp'),
      chalkboard: require('../assets/images/exercises/back-squat-female-dark.webp'),
    },
  },
  band_assisted_nordic_curl: {
    standard: {
      skin: require('../assets/images/exercises/band-assisted-nordic-curl-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/band-assisted-nordic-curl-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/band-assisted-nordic-curl-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/band-assisted-nordic-curl-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/band-assisted-nordic-curl-female-light.webp'),
      chalkboard: require('../assets/images/exercises/band-assisted-nordic-curl-female-dark.webp'),
    },
  },
  band_row: {
    standard: {
      skin: require('../assets/images/exercises/band-row-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/band-row-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/band-row-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/band-row-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/band-row-female-light.webp'),
      chalkboard: require('../assets/images/exercises/band-row-female-dark.webp'),
    },
  },
  band_woodchop: {
    standard: {
      skin: require('../assets/images/exercises/band-woodchop-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/band-woodchop-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/band-woodchop-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/band-woodchop-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/band-woodchop-female-light.webp'),
      chalkboard: require('../assets/images/exercises/band-woodchop-female-dark.webp'),
    },
  },
  bar_row: {
    standard: {
      skin: require('../assets/images/exercises/bar-row-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/bar-row-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/bar-row-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/bar-row-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/bar-row-female-light.webp'),
      chalkboard: require('../assets/images/exercises/bar-row-female-dark.webp'),
    },
  },
  bear_crawl: {
    standard: {
      skin: require('../assets/images/exercises/bear-crawl-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/bear-crawl-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/bear-crawl-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/bear-crawl-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/bear-crawl-female-light.webp'),
      chalkboard: require('../assets/images/exercises/bear-crawl-female-dark.webp'),
    },
  },
  bear_crawl_hold: {
    standard: {
      skin: require('../assets/images/exercises/bear-crawl-hold-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/bear-crawl-hold-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/bear-crawl-hold-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/bear-crawl-hold-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/bear-crawl-hold-female-light.webp'),
      chalkboard: require('../assets/images/exercises/bear-crawl-hold-female-dark.webp'),
    },
  },
  bench_press: {
    standard: {
      skin: require('../assets/images/exercises/bench-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/bench-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/bench-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/bench-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/bench-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/bench-press-female-dark.webp'),
    },
  },
  bicycle_crunch: {
    standard: {
      skin: require('../assets/images/exercises/bicycle-crunch-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/bicycle-crunch-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/bicycle-crunch-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/bicycle-crunch-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/bicycle-crunch-female-light.webp'),
      chalkboard: require('../assets/images/exercises/bicycle-crunch-female-dark.webp'),
    },
  },
  bird_dog: {
    standard: {
      skin: require('../assets/images/exercises/bird-dog-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/bird-dog-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/bird-dog-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/bird-dog-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/bird-dog-female-light.webp'),
      chalkboard: require('../assets/images/exercises/bird-dog-female-dark.webp'),
    },
  },
  bird_dog_band: {
    standard: {
      skin: require('../assets/images/exercises/bird-dog-band-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/bird-dog-band-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/bird-dog-band-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/bird-dog-band-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/bird-dog-band-female-light.webp'),
      chalkboard: require('../assets/images/exercises/bird-dog-band-female-dark.webp'),
    },
  },
  bird_dog_crunch: {
    standard: {
      skin: require('../assets/images/exercises/bird-dog-crunch-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/bird-dog-crunch-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/bird-dog-crunch-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/bird-dog-crunch-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/bird-dog-crunch-female-light.webp'),
      chalkboard: require('../assets/images/exercises/bird-dog-crunch-female-dark.webp'),
    },
  },
  bodyweight_squat: {
    standard: {
      skin: require('../assets/images/exercises/bodyweight-squat-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/bodyweight-squat-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/bodyweight-squat-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/bodyweight-squat-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/bodyweight-squat-female-light.webp'),
      chalkboard: require('../assets/images/exercises/bodyweight-squat-female-dark.webp'),
    },
  },
  box_jump: {
    standard: {
      skin: require('../assets/images/exercises/box-jump-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/box-jump-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/box-jump-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/box-jump-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/box-jump-female-light.webp'),
      chalkboard: require('../assets/images/exercises/box-jump-female-dark.webp'),
    },
  },
  box_jump_warmup: {
    standard: {
      skin: require('../assets/images/exercises/box-jump-warmup-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/box-jump-warmup-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/box-jump-warmup-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/box-jump-warmup-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/box-jump-warmup-female-light.webp'),
      chalkboard: require('../assets/images/exercises/box-jump-warmup-female-dark.webp'),
    },
  },
  broad_jump: {
    standard: {
      skin: require('../assets/images/exercises/broad-jump-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/broad-jump-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/broad-jump-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/broad-jump-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/broad-jump-female-light.webp'),
      chalkboard: require('../assets/images/exercises/broad-jump-female-dark.webp'),
    },
  },
  broad_jump_warmup: {
    standard: {
      skin: require('../assets/images/exercises/broad-jump-warmup-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/broad-jump-warmup-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/broad-jump-warmup-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/broad-jump-warmup-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/broad-jump-warmup-female-light.webp'),
      chalkboard: require('../assets/images/exercises/broad-jump-warmup-female-dark.webp'),
    },
  },
  bulgarian_split_squat: {
    standard: {
      skin: require('../assets/images/exercises/bulgarian-split-squat-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/bulgarian-split-squat-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/bulgarian-split-squat-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/bulgarian-split-squat-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/bulgarian-split-squat-female-light.webp'),
      chalkboard: require('../assets/images/exercises/bulgarian-split-squat-female-dark.webp'),
    },
  },
  burpee: {
    standard: {
      skin: require('../assets/images/exercises/burpee-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/burpee-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/burpee-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/burpee-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/burpee-female-light.webp'),
      chalkboard: require('../assets/images/exercises/burpee-female-dark.webp'),
    },
  },
  butt_kicks: {
    standard: {
      skin: require('../assets/images/exercises/butt-kicks-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/butt-kicks-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/butt-kicks-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/butt-kicks-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/butt-kicks-female-light.webp'),
      chalkboard: require('../assets/images/exercises/butt-kicks-female-dark.webp'),
    },
  },
  cable_row: {
    standard: {
      skin: require('../assets/images/exercises/cable-row-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/cable-row-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/cable-row-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/cable-row-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/cable-row-female-light.webp'),
      chalkboard: require('../assets/images/exercises/cable-row-female-dark.webp'),
    },
  },
  cable_woodchop: {
    standard: {
      skin: require('../assets/images/exercises/cable-woodchop-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/cable-woodchop-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/cable-woodchop-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/cable-woodchop-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/cable-woodchop-female-light.webp'),
      chalkboard: require('../assets/images/exercises/cable-woodchop-female-dark.webp'),
    },
  },
  carioca: {
    standard: {
      skin: require('../assets/images/exercises/carioca-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/carioca-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/carioca-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/carioca-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/carioca-female-light.webp'),
      chalkboard: require('../assets/images/exercises/carioca-female-dark.webp'),
    },
  },
  cat_cow: {
    standard: {
      skin: require('../assets/images/exercises/cat-cow-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/cat-cow-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/cat-cow-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/cat-cow-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/cat-cow-female-light.webp'),
      chalkboard: require('../assets/images/exercises/cat-cow-female-dark.webp'),
    },
  },
  chest_supported_row: {
    standard: {
      skin: require('../assets/images/exercises/chest-supported-row-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/chest-supported-row-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/chest-supported-row-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/chest-supported-row-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/chest-supported-row-female-light.webp'),
      chalkboard: require('../assets/images/exercises/chest-supported-row-female-dark.webp'),
    },
  },
  close_grip_bench_press: {
    standard: {
      skin: require('../assets/images/exercises/close-grip-bench-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/close-grip-bench-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/close-grip-bench-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/close-grip-bench-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/close-grip-bench-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/close-grip-bench-press-female-dark.webp'),
    },
  },
  close_grip_lat_pulldown: {
    standard: {
      skin: require('../assets/images/exercises/close-grip-lat-pulldown-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/close-grip-lat-pulldown-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/close-grip-lat-pulldown-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/close-grip-lat-pulldown-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/close-grip-lat-pulldown-female-light.webp'),
      chalkboard: require('../assets/images/exercises/close-grip-lat-pulldown-female-dark.webp'),
    },
  },
  consecutive_broad_jumps: {
    standard: {
      skin: require('../assets/images/exercises/consecutive-broad-jumps-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/consecutive-broad-jumps-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/consecutive-broad-jumps-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/consecutive-broad-jumps-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/consecutive-broad-jumps-female-light.webp'),
      chalkboard: require('../assets/images/exercises/consecutive-broad-jumps-female-dark.webp'),
    },
  },
  conventional_deadlift: {
    standard: {
      skin: require('../assets/images/exercises/conventional-deadlift-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/conventional-deadlift-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/conventional-deadlift-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/conventional-deadlift-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/conventional-deadlift-female-light.webp'),
      chalkboard: require('../assets/images/exercises/conventional-deadlift-female-dark.webp'),
    },
  },
  core_bicycle: {
    standard: {
      skin: require('../assets/images/exercises/core-bicycle-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/core-bicycle-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/core-bicycle-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/core-bicycle-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/core-bicycle-female-light.webp'),
      chalkboard: require('../assets/images/exercises/core-bicycle-female-dark.webp'),
    },
  },
  cossack_squat: {
    standard: {
      skin: require('../assets/images/exercises/cossack-squat-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/cossack-squat-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/cossack-squat-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/cossack-squat-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/cossack-squat-female-light.webp'),
      chalkboard: require('../assets/images/exercises/cossack-squat-female-dark.webp'),
    },
  },
  db_bench_press: {
    standard: {
      skin: require('../assets/images/exercises/db-bench-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/db-bench-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/db-bench-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/db-bench-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/db-bench-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/db-bench-press-female-dark.webp'),
    },
  },
  db_lateral_raise: {
    standard: {
      skin: require('../assets/images/exercises/db-lateral-raise-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/db-lateral-raise-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/db-lateral-raise-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/db-lateral-raise-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/db-lateral-raise-female-light.webp'),
      chalkboard: require('../assets/images/exercises/db-lateral-raise-female-dark.webp'),
    },
  },
  db_row: {
    standard: {
      skin: require('../assets/images/exercises/db-row-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/db-row-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/db-row-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/db-row-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/db-row-female-light.webp'),
      chalkboard: require('../assets/images/exercises/db-row-female-dark.webp'),
    },
  },
  db_shoulder_press: {
    standard: {
      skin: require('../assets/images/exercises/db-shoulder-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/db-shoulder-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/db-shoulder-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/db-shoulder-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/db-shoulder-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/db-shoulder-press-female-dark.webp'),
    },
  },
  dead_bug: {
    standard: {
      skin: require('../assets/images/exercises/dead-bug-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/dead-bug-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/dead-bug-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/dead-bug-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/dead-bug-female-light.webp'),
      chalkboard: require('../assets/images/exercises/dead-bug-female-dark.webp'),
    },
  },
  dead_bug_with_reach: {
    standard: {
      skin: require('../assets/images/exercises/dead-bug-with-reach-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/dead-bug-with-reach-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/dead-bug-with-reach-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/dead-bug-with-reach-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/dead-bug-with-reach-female-light.webp'),
      chalkboard: require('../assets/images/exercises/dead-bug-with-reach-female-dark.webp'),
    },
  },
  deceleration_skater_jump: {
    standard: {
      skin: require('../assets/images/exercises/deceleration-skater-jump-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/deceleration-skater-jump-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/deceleration-skater-jump-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/deceleration-skater-jump-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/deceleration-skater-jump-female-light.webp'),
      chalkboard: require('../assets/images/exercises/deceleration-skater-jump-female-dark.webp'),
    },
  },
  decline_push_up: {
    standard: {
      skin: require('../assets/images/exercises/decline-push-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/decline-push-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/decline-push-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/decline-push-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/decline-push-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/decline-push-up-female-dark.webp'),
    },
  },
  deficit_reverse_lunge: {
    standard: {
      skin: require('../assets/images/exercises/deficit-reverse-lunge-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/deficit-reverse-lunge-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/deficit-reverse-lunge-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/deficit-reverse-lunge-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/deficit-reverse-lunge-female-light.webp'),
      chalkboard: require('../assets/images/exercises/deficit-reverse-lunge-female-dark.webp'),
    },
  },
  depth_jump: {
    standard: {
      skin: require('../assets/images/exercises/depth-jump-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/depth-jump-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/depth-jump-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/depth-jump-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/depth-jump-female-light.webp'),
      chalkboard: require('../assets/images/exercises/depth-jump-female-dark.webp'),
    },
  },
  diamond_pushup: {
    standard: {
      skin: require('../assets/images/exercises/diamond-pushup-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/diamond-pushup-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/diamond-pushup-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/diamond-pushup-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/diamond-pushup-female-light.webp'),
      chalkboard: require('../assets/images/exercises/diamond-pushup-female-dark.webp'),
    },
  },
  double_overhead_carry: {
    standard: {
      skin: require('../assets/images/exercises/double-overhead-carry-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/double-overhead-carry-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/double-overhead-carry-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/double-overhead-carry-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/double-overhead-carry-female-light.webp'),
      chalkboard: require('../assets/images/exercises/double-overhead-carry-female-dark.webp'),
    },
  },
  drop_jump: {
    standard: {
      skin: require('../assets/images/exercises/drop-jump-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/drop-jump-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/drop-jump-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/drop-jump-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/drop-jump-female-light.webp'),
      chalkboard: require('../assets/images/exercises/drop-jump-female-dark.webp'),
    },
  },
  drop_landing: {
    standard: {
      skin: require('../assets/images/exercises/drop-landing-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/drop-landing-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/drop-landing-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/drop-landing-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/drop-landing-female-light.webp'),
      chalkboard: require('../assets/images/exercises/drop-landing-female-dark.webp'),
    },
  },
  elbow_side_plank: {
    standard: {
      skin: require('../assets/images/exercises/elbow-side-plank-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/elbow-side-plank-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/elbow-side-plank-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/elbow-side-plank-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/elbow-side-plank-female-light.webp'),
      chalkboard: require('../assets/images/exercises/elbow-side-plank-female-dark.webp'),
    },
  },
  elevated_inverted_row: {
    standard: {
      skin: require('../assets/images/exercises/elevated-inverted-row-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/elevated-inverted-row-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/elevated-inverted-row-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/elevated-inverted-row-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/elevated-inverted-row-female-light.webp'),
      chalkboard: require('../assets/images/exercises/elevated-inverted-row-female-dark.webp'),
    },
  },
  explosive_pushup: {
    standard: {
      skin: require('../assets/images/exercises/explosive-pushup-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/explosive-pushup-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/explosive-pushup-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/explosive-pushup-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/explosive-pushup-female-light.webp'),
      chalkboard: require('../assets/images/exercises/explosive-pushup-female-dark.webp'),
    },
  },
  explosive_pushup_warmup: {
    standard: {
      skin: require('../assets/images/exercises/explosive-pushup-warmup-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/explosive-pushup-warmup-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/explosive-pushup-warmup-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/explosive-pushup-warmup-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/explosive-pushup-warmup-female-light.webp'),
      chalkboard: require('../assets/images/exercises/explosive-pushup-warmup-female-dark.webp'),
    },
  },
  ez_curl_skullcrusher: {
    standard: {
      skin: require('../assets/images/exercises/ez-curl-skullcrusher-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/ez-curl-skullcrusher-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/ez-curl-skullcrusher-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/ez-curl-skullcrusher-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/ez-curl-skullcrusher-female-light.webp'),
      chalkboard: require('../assets/images/exercises/ez-curl-skullcrusher-female-dark.webp'),
    },
  },
  face_pull: {
    standard: {
      skin: require('../assets/images/exercises/face-pull-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/face-pull-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/face-pull-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/face-pull-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/face-pull-female-light.webp'),
      chalkboard: require('../assets/images/exercises/face-pull-female-dark.webp'),
    },
  },
  farmers_carry: {
    standard: {
      skin: require('../assets/images/exercises/farmers-carry-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/farmers-carry-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/farmers-carry-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/farmers-carry-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/farmers-carry-female-light.webp'),
      chalkboard: require('../assets/images/exercises/farmers-carry-female-dark.webp'),
    },
  },
  feet_elevated_inverted_row: {
    standard: {
      skin: require('../assets/images/exercises/feet-elevated-inverted-row-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/feet-elevated-inverted-row-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/feet-elevated-inverted-row-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/feet-elevated-inverted-row-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/feet-elevated-inverted-row-female-light.webp'),
      chalkboard: require('../assets/images/exercises/feet-elevated-inverted-row-female-dark.webp'),
    },
  },
  foam_roll_adductors: {
    standard: {
      skin: require('../assets/images/exercises/foam-roll-adductors-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-adductors-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-adductors-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/foam-roll-adductors-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-adductors-female-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-adductors-female-dark.webp'),
    },
  },
  foam_roll_calves: {
    standard: {
      skin: require('../assets/images/exercises/foam-roll-calves-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-calves-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-calves-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/foam-roll-calves-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-calves-female-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-calves-female-dark.webp'),
    },
  },
  foam_roll_glutes: {
    standard: {
      skin: require('../assets/images/exercises/foam-roll-glutes-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-glutes-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-glutes-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/foam-roll-glutes-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-glutes-female-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-glutes-female-dark.webp'),
    },
  },
  foam_roll_hamstrings: {
    standard: {
      skin: require('../assets/images/exercises/foam-roll-hamstrings-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-hamstrings-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-hamstrings-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/foam-roll-hamstrings-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-hamstrings-female-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-hamstrings-female-dark.webp'),
    },
  },
  foam_roll_it_band: {
    standard: {
      skin: require('../assets/images/exercises/foam-roll-it-band-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-it-band-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-it-band-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/foam-roll-it-band-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-it-band-female-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-it-band-female-dark.webp'),
    },
  },
  foam_roll_lats: {
    standard: {
      skin: require('../assets/images/exercises/foam-roll-lats-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-lats-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-lats-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/foam-roll-lats-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-lats-female-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-lats-female-dark.webp'),
    },
  },
  foam_roll_quads: {
    standard: {
      skin: require('../assets/images/exercises/foam-roll-quads-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-quads-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-quads-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/foam-roll-quads-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-quads-female-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-quads-female-dark.webp'),
    },
  },
  foam_roll_thoracic: {
    standard: {
      skin: require('../assets/images/exercises/foam-roll-thoracic-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-thoracic-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-thoracic-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/foam-roll-thoracic-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/foam-roll-thoracic-female-light.webp'),
      chalkboard: require('../assets/images/exercises/foam-roll-thoracic-female-dark.webp'),
    },
  },
  front_rack_carry: {
    standard: {
      skin: require('../assets/images/exercises/front-rack-carry-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/front-rack-carry-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/front-rack-carry-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/front-rack-carry-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/front-rack-carry-female-light.webp'),
      chalkboard: require('../assets/images/exercises/front-rack-carry-female-dark.webp'),
    },
  },
  front_squat: {
    standard: {
      skin: require('../assets/images/exercises/front-squat-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/front-squat-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/front-squat-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/front-squat-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/front-squat-female-light.webp'),
      chalkboard: require('../assets/images/exercises/front-squat-female-dark.webp'),
    },
  },
  glute_bridge: {
    standard: {
      skin: require('../assets/images/exercises/glute-bridge-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/glute-bridge-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/glute-bridge-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/glute-bridge-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/glute-bridge-female-light.webp'),
      chalkboard: require('../assets/images/exercises/glute-bridge-female-dark.webp'),
    },
  },
  glute_bridge_march: {
    standard: {
      skin: require('../assets/images/exercises/glute-bridge-march-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/glute-bridge-march-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/glute-bridge-march-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/glute-bridge-march-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/glute-bridge-march-female-light.webp'),
      chalkboard: require('../assets/images/exercises/glute-bridge-march-female-dark.webp'),
    },
  },
  goblet_carry: {
    standard: {
      skin: require('../assets/images/exercises/goblet-carry-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/goblet-carry-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/goblet-carry-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/goblet-carry-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/goblet-carry-female-light.webp'),
      chalkboard: require('../assets/images/exercises/goblet-carry-female-dark.webp'),
    },
  },
  goblet_squat: {
    standard: {
      skin: require('../assets/images/exercises/goblet-squat-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/goblet-squat-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/goblet-squat-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/goblet-squat-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/goblet-squat-female-light.webp'),
      chalkboard: require('../assets/images/exercises/goblet-squat-female-dark.webp'),
    },
  },
  half_kneeling_press: {
    standard: {
      skin: require('../assets/images/exercises/half-kneeling-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/half-kneeling-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/half-kneeling-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/half-kneeling-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/half-kneeling-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/half-kneeling-press-female-dark.webp'),
    },
  },
  hamstring_curl: {
    standard: {
      skin: require('../assets/images/exercises/hamstring-curl-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/hamstring-curl-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/hamstring-curl-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/hamstring-curl-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/hamstring-curl-female-light.webp'),
      chalkboard: require('../assets/images/exercises/hamstring-curl-female-dark.webp'),
    },
  },
  hanging_leg_raise: {
    standard: {
      skin: require('../assets/images/exercises/hanging-leg-raise-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/hanging-leg-raise-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/hanging-leg-raise-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/hanging-leg-raise-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/hanging-leg-raise-female-light.webp'),
      chalkboard: require('../assets/images/exercises/hanging-leg-raise-female-dark.webp'),
    },
  },
  heel_toe_walk: {
    standard: {
      skin: require('../assets/images/exercises/heel-toe-walk-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/heel-toe-walk-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/heel-toe-walk-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/heel-toe-walk-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/heel-toe-walk-female-light.webp'),
      chalkboard: require('../assets/images/exercises/heel-toe-walk-female-dark.webp'),
    },
  },
  high_knees: {
    standard: {
      skin: require('../assets/images/exercises/high-knees-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/high-knees-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/high-knees-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/high-knees-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/high-knees-female-light.webp'),
      chalkboard: require('../assets/images/exercises/high-knees-female-dark.webp'),
    },
  },
  high_knees_drill: {
    standard: {
      skin: require('../assets/images/exercises/high-knees-drill-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/high-knees-drill-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/high-knees-drill-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/high-knees-drill-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/high-knees-drill-female-light.webp'),
      chalkboard: require('../assets/images/exercises/high-knees-drill-female-dark.webp'),
    },
  },
  hip_circles: {
    standard: {
      skin: require('../assets/images/exercises/hip-circles-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/hip-circles-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/hip-circles-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/hip-circles-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/hip-circles-female-light.webp'),
      chalkboard: require('../assets/images/exercises/hip-circles-female-dark.webp'),
    },
  },
  hip_flexor_stretch: {
    standard: {
      skin: require('../assets/images/exercises/hip-flexor-stretch-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/hip-flexor-stretch-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/hip-flexor-stretch-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/hip-flexor-stretch-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/hip-flexor-stretch-female-light.webp'),
      chalkboard: require('../assets/images/exercises/hip-flexor-stretch-female-dark.webp'),
    },
  },
  hip_thrust: {
    standard: {
      skin: require('../assets/images/exercises/hip-thrust-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/hip-thrust-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/hip-thrust-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/hip-thrust-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/hip-thrust-female-light.webp'),
      chalkboard: require('../assets/images/exercises/hip-thrust-female-dark.webp'),
    },
  },
  hollow_body_hold: {
    standard: {
      skin: require('../assets/images/exercises/hollow-body-hold-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/hollow-body-hold-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/hollow-body-hold-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/hollow-body-hold-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/hollow-body-hold-female-light.webp'),
      chalkboard: require('../assets/images/exercises/hollow-body-hold-female-dark.webp'),
    },
  },
  inchworm: {
    standard: {
      skin: require('../assets/images/exercises/inchworm-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/inchworm-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/inchworm-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/inchworm-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/inchworm-female-light.webp'),
      chalkboard: require('../assets/images/exercises/inchworm-female-dark.webp'),
    },
  },
  incline_bench_press: {
    standard: {
      skin: require('../assets/images/exercises/incline-bench-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/incline-bench-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/incline-bench-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/incline-bench-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/incline-bench-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/incline-bench-press-female-dark.webp'),
    },
  },
  incline_db_press: {
    standard: {
      skin: require('../assets/images/exercises/incline-db-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/incline-db-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/incline-db-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/incline-db-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/incline-db-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/incline-db-press-female-dark.webp'),
    },
  },
  incline_push_up: {
    standard: {
      skin: require('../assets/images/exercises/incline-push-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/incline-push-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/incline-push-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/incline-push-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/incline-push-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/incline-push-up-female-dark.webp'),
    },
  },
  inverted_row: {
    standard: {
      skin: require('../assets/images/exercises/inverted-row-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/inverted-row-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/inverted-row-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/inverted-row-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/inverted-row-female-light.webp'),
      chalkboard: require('../assets/images/exercises/inverted-row-female-dark.webp'),
    },
  },
  jog: {
    standard: {
      skin: require('../assets/images/exercises/jog-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/jog-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/jog-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/jog-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/jog-female-light.webp'),
      chalkboard: require('../assets/images/exercises/jog-female-dark.webp'),
    },
  },
  jump_squat: {
    standard: {
      skin: require('../assets/images/exercises/jump-squat-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/jump-squat-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/jump-squat-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/jump-squat-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/jump-squat-female-light.webp'),
      chalkboard: require('../assets/images/exercises/jump-squat-female-dark.webp'),
    },
  },
  jumping_jacks: {
    standard: {
      skin: require('../assets/images/exercises/jumping-jacks-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/jumping-jacks-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/jumping-jacks-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/jumping-jacks-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/jumping-jacks-female-light.webp'),
      chalkboard: require('../assets/images/exercises/jumping-jacks-female-dark.webp'),
    },
  },
  kettlebell_swing: {
    standard: {
      skin: require('../assets/images/exercises/kettlebell-swing-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/kettlebell-swing-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/kettlebell-swing-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/kettlebell-swing-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/kettlebell-swing-female-light.webp'),
      chalkboard: require('../assets/images/exercises/kettlebell-swing-female-dark.webp'),
    },
  },
  kickstand_rdl: {
    standard: {
      skin: require('../assets/images/exercises/kickstand-rdl-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/kickstand-rdl-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/kickstand-rdl-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/kickstand-rdl-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/kickstand-rdl-female-light.webp'),
      chalkboard: require('../assets/images/exercises/kickstand-rdl-female-dark.webp'),
    },
  },
  knee_plank: {
    standard: {
      skin: require('../assets/images/exercises/knee-plank-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/knee-plank-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/knee-plank-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/knee-plank-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/knee-plank-female-light.webp'),
      chalkboard: require('../assets/images/exercises/knee-plank-female-dark.webp'),
    },
  },
  knee_side_plank: {
    standard: {
      skin: require('../assets/images/exercises/knee-side-plank-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/knee-side-plank-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/knee-side-plank-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/knee-side-plank-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/knee-side-plank-female-light.webp'),
      chalkboard: require('../assets/images/exercises/knee-side-plank-female-dark.webp'),
    },
  },
  kneeling_med_ball_rotation: {
    standard: {
      skin: require('../assets/images/exercises/kneeling-med-ball-rotation-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/kneeling-med-ball-rotation-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/kneeling-med-ball-rotation-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/kneeling-med-ball-rotation-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/kneeling-med-ball-rotation-female-light.webp'),
      chalkboard: require('../assets/images/exercises/kneeling-med-ball-rotation-female-dark.webp'),
    },
  },
  kroc_row: {
    standard: {
      skin: require('../assets/images/exercises/kroc-row-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/kroc-row-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/kroc-row-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/kroc-row-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/kroc-row-female-light.webp'),
      chalkboard: require('../assets/images/exercises/kroc-row-female-dark.webp'),
    },
  },
  landmine_press: {
    standard: {
      skin: require('../assets/images/exercises/landmine-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/landmine-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/landmine-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/landmine-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/landmine-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/landmine-press-female-dark.webp'),
    },
  },
  lat_pulldown: {
    standard: {
      skin: require('../assets/images/exercises/lat-pulldown-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/lat-pulldown-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/lat-pulldown-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/lat-pulldown-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/lat-pulldown-female-light.webp'),
      chalkboard: require('../assets/images/exercises/lat-pulldown-female-dark.webp'),
    },
  },
  lateral_lean: {
    standard: {
      skin: require('../assets/images/exercises/lateral-lean-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/lateral-lean-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/lateral-lean-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/lateral-lean-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/lateral-lean-female-light.webp'),
      chalkboard: require('../assets/images/exercises/lateral-lean-female-dark.webp'),
    },
  },
  lateral_lunge: {
    standard: {
      skin: require('../assets/images/exercises/lateral-lunge-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/lateral-lunge-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/lateral-lunge-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/lateral-lunge-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/lateral-lunge-female-light.webp'),
      chalkboard: require('../assets/images/exercises/lateral-lunge-female-dark.webp'),
    },
  },
  lateral_shuffle: {
    standard: {
      skin: require('../assets/images/exercises/lateral-shuffle-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/lateral-shuffle-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/lateral-shuffle-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/lateral-shuffle-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/lateral-shuffle-female-light.webp'),
      chalkboard: require('../assets/images/exercises/lateral-shuffle-female-dark.webp'),
    },
  },
  lateral_single_leg_bounds: {
    standard: {
      skin: require('../assets/images/exercises/lateral-single-leg-bounds-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/lateral-single-leg-bounds-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/lateral-single-leg-bounds-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/lateral-single-leg-bounds-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/lateral-single-leg-bounds-female-light.webp'),
      chalkboard: require('../assets/images/exercises/lateral-single-leg-bounds-female-dark.webp'),
    },
  },
  lateral_skip: {
    standard: {
      skin: require('../assets/images/exercises/lateral-skip-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/lateral-skip-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/lateral-skip-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/lateral-skip-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/lateral-skip-female-light.webp'),
      chalkboard: require('../assets/images/exercises/lateral-skip-female-dark.webp'),
    },
  },
  lateral_step_up: {
    standard: {
      skin: require('../assets/images/exercises/lateral-step-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/lateral-step-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/lateral-step-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/lateral-step-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/lateral-step-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/lateral-step-up-female-dark.webp'),
    },
  },
  low_box_step_up: {
    standard: {
      skin: require('../assets/images/exercises/low-box-step-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/low-box-step-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/low-box-step-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/low-box-step-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/low-box-step-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/low-box-step-up-female-dark.webp'),
    },
  },
  low_high_woodchop: {
    standard: {
      skin: require('../assets/images/exercises/low-high-woodchop-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/low-high-woodchop-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/low-high-woodchop-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/low-high-woodchop-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/low-high-woodchop-female-light.webp'),
      chalkboard: require('../assets/images/exercises/low-high-woodchop-female-dark.webp'),
    },
  },
  lying_leg_raise: {
    standard: {
      skin: require('../assets/images/exercises/lying-leg-raise-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/lying-leg-raise-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/lying-leg-raise-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/lying-leg-raise-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/lying-leg-raise-female-light.webp'),
      chalkboard: require('../assets/images/exercises/lying-leg-raise-female-dark.webp'),
    },
  },
  med_ball_chest_pass: {
    standard: {
      skin: require('../assets/images/exercises/med-ball-chest-pass-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-chest-pass-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-chest-pass-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/med-ball-chest-pass-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-chest-pass-female-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-chest-pass-female-dark.webp'),
    },
  },
  med_ball_chest_pass_warmup: {
    standard: {
      skin: require('../assets/images/exercises/med-ball-chest-pass-warmup-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-chest-pass-warmup-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-chest-pass-warmup-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/med-ball-chest-pass-warmup-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-chest-pass-warmup-female-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-chest-pass-warmup-female-dark.webp'),
    },
  },
  med_ball_overhead_pass: {
    standard: {
      skin: require('../assets/images/exercises/med-ball-overhead-pass-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-overhead-pass-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-overhead-pass-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/med-ball-overhead-pass-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-overhead-pass-female-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-overhead-pass-female-dark.webp'),
    },
  },
  med_ball_overhead_throw_warmup: {
    standard: {
      skin: require('../assets/images/exercises/med-ball-overhead-throw-warmup-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-overhead-throw-warmup-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-overhead-throw-warmup-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/med-ball-overhead-throw-warmup-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-overhead-throw-warmup-female-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-overhead-throw-warmup-female-dark.webp'),
    },
  },
  med_ball_rotational_pass: {
    standard: {
      skin: require('../assets/images/exercises/med-ball-rotational-pass-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-rotational-pass-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-rotational-pass-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/med-ball-rotational-pass-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-rotational-pass-female-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-rotational-pass-female-dark.webp'),
    },
  },
  med_ball_rotational_throw: {
    standard: {
      skin: require('../assets/images/exercises/med-ball-rotational-throw-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-rotational-throw-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-rotational-throw-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/med-ball-rotational-throw-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-rotational-throw-female-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-rotational-throw-female-dark.webp'),
    },
  },
  med_ball_slam: {
    standard: {
      skin: require('../assets/images/exercises/med-ball-slam-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-slam-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-slam-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/med-ball-slam-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/med-ball-slam-female-light.webp'),
      chalkboard: require('../assets/images/exercises/med-ball-slam-female-dark.webp'),
    },
  },
  mountain_climbers: {
    standard: {
      skin: require('../assets/images/exercises/mountain-climbers-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/mountain-climbers-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/mountain-climbers-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/mountain-climbers-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/mountain-climbers-female-light.webp'),
      chalkboard: require('../assets/images/exercises/mountain-climbers-female-dark.webp'),
    },
  },
  negative_pull_up: {
    standard: {
      skin: require('../assets/images/exercises/negative-pull-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/negative-pull-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/negative-pull-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/negative-pull-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/negative-pull-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/negative-pull-up-female-dark.webp'),
    },
  },
  nordic_curl: {
    standard: {
      skin: require('../assets/images/exercises/nordic-curl-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/nordic-curl-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/nordic-curl-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/nordic-curl-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/nordic-curl-female-light.webp'),
      chalkboard: require('../assets/images/exercises/nordic-curl-female-dark.webp'),
    },
  },
  overhead_plate_carry: {
    standard: {
      skin: require('../assets/images/exercises/overhead-plate-carry-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/overhead-plate-carry-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/overhead-plate-carry-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/overhead-plate-carry-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/overhead-plate-carry-female-light.webp'),
      chalkboard: require('../assets/images/exercises/overhead-plate-carry-female-dark.webp'),
    },
  },
  overhead_press: {
    standard: {
      skin: require('../assets/images/exercises/overhead-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/overhead-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/overhead-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/overhead-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/overhead-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/overhead-press-female-dark.webp'),
    },
  },
  pallof_press: {
    standard: {
      skin: require('../assets/images/exercises/pallof-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/pallof-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/pallof-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/pallof-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/pallof-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/pallof-press-female-dark.webp'),
    },
  },
  pallof_press_march: {
    standard: {
      skin: require('../assets/images/exercises/pallof-press-march-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/pallof-press-march-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/pallof-press-march-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/pallof-press-march-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/pallof-press-march-female-light.webp'),
      chalkboard: require('../assets/images/exercises/pallof-press-march-female-dark.webp'),
    },
  },
  pike_pushup: {
    standard: {
      skin: require('../assets/images/exercises/pike-pushup-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/pike-pushup-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/pike-pushup-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/pike-pushup-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/pike-pushup-female-light.webp'),
      chalkboard: require('../assets/images/exercises/pike-pushup-female-dark.webp'),
    },
  },
  plank: {
    standard: {
      skin: require('../assets/images/exercises/plank-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/plank-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/plank-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/plank-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/plank-female-light.webp'),
      chalkboard: require('../assets/images/exercises/plank-female-dark.webp'),
    },
  },
  plank_shoulder_taps: {
    standard: {
      skin: require('../assets/images/exercises/plank-shoulder-taps-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/plank-shoulder-taps-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/plank-shoulder-taps-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/plank-shoulder-taps-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/plank-shoulder-taps-female-light.webp'),
      chalkboard: require('../assets/images/exercises/plank-shoulder-taps-female-dark.webp'),
    },
  },
  plyo_push_up: {
    standard: {
      skin: require('../assets/images/exercises/plyo-push-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/plyo-push-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/plyo-push-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/plyo-push-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/plyo-push-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/plyo-push-up-female-dark.webp'),
    },
  },
  pogo_hops: {
    standard: {
      skin: require('../assets/images/exercises/pogo-hops-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/pogo-hops-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/pogo-hops-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/pogo-hops-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/pogo-hops-female-light.webp'),
      chalkboard: require('../assets/images/exercises/pogo-hops-female-dark.webp'),
    },
  },
  power_skip: {
    standard: {
      skin: require('../assets/images/exercises/power-skip-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/power-skip-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/power-skip-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/power-skip-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/power-skip-female-light.webp'),
      chalkboard: require('../assets/images/exercises/power-skip-female-dark.webp'),
    },
  },
  pull_up: {
    standard: {
      skin: require('../assets/images/exercises/pull-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/pull-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/pull-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/pull-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/pull-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/pull-up-female-dark.webp'),
    },
  },
  push_press: {
    standard: {
      skin: require('../assets/images/exercises/push-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/push-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/push-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/push-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/push-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/push-press-female-dark.webp'),
    },
  },
  push_up: {
    standard: {
      skin: require('../assets/images/exercises/push-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/push-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/push-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/push-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/push-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/push-up-female-dark.webp'),
    },
  },
  quadruped_belly_lift: {
    standard: {
      skin: require('../assets/images/exercises/quadruped-belly-lift-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/quadruped-belly-lift-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/quadruped-belly-lift-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/quadruped-belly-lift-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/quadruped-belly-lift-female-light.webp'),
      chalkboard: require('../assets/images/exercises/quadruped-belly-lift-female-dark.webp'),
    },
  },
  reverse_bear_crawl: {
    standard: {
      skin: require('../assets/images/exercises/reverse-bear-crawl-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/reverse-bear-crawl-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/reverse-bear-crawl-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/reverse-bear-crawl-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/reverse-bear-crawl-female-light.webp'),
      chalkboard: require('../assets/images/exercises/reverse-bear-crawl-female-dark.webp'),
    },
  },
  reverse_lunge: {
    standard: {
      skin: require('../assets/images/exercises/reverse-lunge-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/reverse-lunge-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/reverse-lunge-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/reverse-lunge-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/reverse-lunge-female-light.webp'),
      chalkboard: require('../assets/images/exercises/reverse-lunge-female-dark.webp'),
    },
  },
  reverse_plank: {
    standard: {
      skin: require('../assets/images/exercises/reverse-plank-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/reverse-plank-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/reverse-plank-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/reverse-plank-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/reverse-plank-female-light.webp'),
      chalkboard: require('../assets/images/exercises/reverse-plank-female-dark.webp'),
    },
  },
  romanian_deadlift: {
    standard: {
      skin: require('../assets/images/exercises/romanian-deadlift-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/romanian-deadlift-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/romanian-deadlift-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/romanian-deadlift-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/romanian-deadlift-female-light.webp'),
      chalkboard: require('../assets/images/exercises/romanian-deadlift-female-dark.webp'),
    },
  },
  rotational_med_ball_slam: {
    standard: {
      skin: require('../assets/images/exercises/rotational-med-ball-slam-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/rotational-med-ball-slam-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/rotational-med-ball-slam-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/rotational-med-ball-slam-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/rotational-med-ball-slam-female-light.webp'),
      chalkboard: require('../assets/images/exercises/rotational-med-ball-slam-female-dark.webp'),
    },
  },
  rower: {
    standard: {
      skin: require('../assets/images/exercises/rower-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/rower-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/rower-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/rower-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/rower-female-light.webp'),
      chalkboard: require('../assets/images/exercises/rower-female-dark.webp'),
    },
  },
  sa_db_bench_press: {
    standard: {
      skin: require('../assets/images/exercises/sa-db-bench-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/sa-db-bench-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/sa-db-bench-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/sa-db-bench-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/sa-db-bench-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/sa-db-bench-press-female-dark.webp'),
    },
  },
  sa_db_floor_press: {
    standard: {
      skin: require('../assets/images/exercises/sa-db-floor-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/sa-db-floor-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/sa-db-floor-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/sa-db-floor-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/sa-db-floor-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/sa-db-floor-press-female-dark.webp'),
    },
  },
  sa_rotational_bench_press: {
    standard: {
      skin: require('../assets/images/exercises/sa-rotational-bench-press-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/sa-rotational-bench-press-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/sa-rotational-bench-press-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/sa-rotational-bench-press-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/sa-rotational-bench-press-female-light.webp'),
      chalkboard: require('../assets/images/exercises/sa-rotational-bench-press-female-dark.webp'),
    },
  },
  scapular_pull_up: {
    standard: {
      skin: require('../assets/images/exercises/scapular-pull-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/scapular-pull-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/scapular-pull-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/scapular-pull-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/scapular-pull-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/scapular-pull-up-female-dark.webp'),
    },
  },
  scorpion_stretch: {
    standard: {
      skin: require('../assets/images/exercises/scorpion-stretch-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/scorpion-stretch-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/scorpion-stretch-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/scorpion-stretch-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/scorpion-stretch-female-light.webp'),
      chalkboard: require('../assets/images/exercises/scorpion-stretch-female-dark.webp'),
    },
  },
  shoulder_pass_through: {
    standard: {
      skin: require('../assets/images/exercises/shoulder-pass-through-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/shoulder-pass-through-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/shoulder-pass-through-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/shoulder-pass-through-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/shoulder-pass-through-female-light.webp'),
      chalkboard: require('../assets/images/exercises/shoulder-pass-through-female-dark.webp'),
    },
  },
  shuttle_sprint: {
    standard: {
      skin: require('../assets/images/exercises/shuttle-sprint-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/shuttle-sprint-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/shuttle-sprint-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/shuttle-sprint-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/shuttle-sprint-female-light.webp'),
      chalkboard: require('../assets/images/exercises/shuttle-sprint-female-dark.webp'),
    },
  },
  side_plank: {
    standard: {
      skin: require('../assets/images/exercises/side-plank-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/side-plank-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/side-plank-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/side-plank-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/side-plank-female-light.webp'),
      chalkboard: require('../assets/images/exercises/side-plank-female-dark.webp'),
    },
  },
  side_plank_hip_dip: {
    standard: {
      skin: require('../assets/images/exercises/side-plank-hip-dip-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/side-plank-hip-dip-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/side-plank-hip-dip-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/side-plank-hip-dip-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/side-plank-hip-dip-female-light.webp'),
      chalkboard: require('../assets/images/exercises/side-plank-hip-dip-female-dark.webp'),
    },
  },
  single_arm_cable_row: {
    standard: {
      skin: require('../assets/images/exercises/single-arm-cable-row-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-arm-cable-row-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/single-arm-cable-row-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/single-arm-cable-row-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-arm-cable-row-female-light.webp'),
      chalkboard: require('../assets/images/exercises/single-arm-cable-row-female-dark.webp'),
    },
  },
  single_arm_overhead_carry: {
    standard: {
      skin: require('../assets/images/exercises/single-arm-overhead-carry-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-arm-overhead-carry-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/single-arm-overhead-carry-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/single-arm-overhead-carry-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-arm-overhead-carry-female-light.webp'),
      chalkboard: require('../assets/images/exercises/single-arm-overhead-carry-female-dark.webp'),
    },
  },
  single_arm_plank: {
    standard: {
      skin: require('../assets/images/exercises/single-arm-plank-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-arm-plank-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/single-arm-plank-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/single-arm-plank-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-arm-plank-female-light.webp'),
      chalkboard: require('../assets/images/exercises/single-arm-plank-female-dark.webp'),
    },
  },
  single_leg_deadlift: {
    standard: {
      skin: require('../assets/images/exercises/single-leg-deadlift-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-leg-deadlift-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/single-leg-deadlift-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/single-leg-deadlift-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-leg-deadlift-female-light.webp'),
      chalkboard: require('../assets/images/exercises/single-leg-deadlift-female-dark.webp'),
    },
  },
  single_leg_glute_bridge: {
    standard: {
      skin: require('../assets/images/exercises/single-leg-glute-bridge-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-leg-glute-bridge-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/single-leg-glute-bridge-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/single-leg-glute-bridge-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-leg-glute-bridge-female-light.webp'),
      chalkboard: require('../assets/images/exercises/single-leg-glute-bridge-female-dark.webp'),
    },
  },
  single_leg_hip_thrust: {
    standard: {
      skin: require('../assets/images/exercises/single-leg-hip-thrust-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-leg-hip-thrust-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/single-leg-hip-thrust-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/single-leg-hip-thrust-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-leg-hip-thrust-female-light.webp'),
      chalkboard: require('../assets/images/exercises/single-leg-hip-thrust-female-dark.webp'),
    },
  },
  single_leg_rdl: {
    standard: {
      skin: require('../assets/images/exercises/single-leg-rdl-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-leg-rdl-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/single-leg-rdl-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/single-leg-rdl-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-leg-rdl-female-light.webp'),
      chalkboard: require('../assets/images/exercises/single-leg-rdl-female-dark.webp'),
    },
  },
  single_leg_squat_box: {
    standard: {
      skin: require('../assets/images/exercises/single-leg-squat-box-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-leg-squat-box-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/single-leg-squat-box-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/single-leg-squat-box-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/single-leg-squat-box-female-light.webp'),
      chalkboard: require('../assets/images/exercises/single-leg-squat-box-female-dark.webp'),
    },
  },
  skater_hops: {
    standard: {
      skin: require('../assets/images/exercises/skater-hops-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/skater-hops-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/skater-hops-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/skater-hops-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/skater-hops-female-light.webp'),
      chalkboard: require('../assets/images/exercises/skater-hops-female-dark.webp'),
    },
  },
  skater_jump: {
    standard: {
      skin: require('../assets/images/exercises/skater-jump-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/skater-jump-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/skater-jump-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/skater-jump-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/skater-jump-female-light.webp'),
      chalkboard: require('../assets/images/exercises/skater-jump-female-dark.webp'),
    },
  },
  ski_erg: {
    standard: {
      skin: require('../assets/images/exercises/ski-erg-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/ski-erg-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/ski-erg-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/ski-erg-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/ski-erg-female-light.webp'),
      chalkboard: require('../assets/images/exercises/ski-erg-female-dark.webp'),
    },
  },
  skip: {
    standard: {
      skin: require('../assets/images/exercises/skip-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/skip-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/skip-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/skip-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/skip-female-light.webp'),
      chalkboard: require('../assets/images/exercises/skip-female-dark.webp'),
    },
  },
  sled_pull: {
    standard: {
      skin: require('../assets/images/exercises/sled-pull-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/sled-pull-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/sled-pull-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/sled-pull-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/sled-pull-female-light.webp'),
      chalkboard: require('../assets/images/exercises/sled-pull-female-dark.webp'),
    },
  },
  sled_push: {
    standard: {
      skin: require('../assets/images/exercises/sled-push-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/sled-push-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/sled-push-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/sled-push-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/sled-push-female-light.webp'),
      chalkboard: require('../assets/images/exercises/sled-push-female-dark.webp'),
    },
  },
  snap_down: {
    standard: {
      skin: require('../assets/images/exercises/snap-down-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/snap-down-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/snap-down-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/snap-down-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/snap-down-female-light.webp'),
      chalkboard: require('../assets/images/exercises/snap-down-female-dark.webp'),
    },
  },
  split_squat_jump: {
    standard: {
      skin: require('../assets/images/exercises/split-squat-jump-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/split-squat-jump-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/split-squat-jump-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/split-squat-jump-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/split-squat-jump-female-light.webp'),
      chalkboard: require('../assets/images/exercises/split-squat-jump-female-dark.webp'),
    },
  },
  sprint: {
    standard: {
      skin: require('../assets/images/exercises/sprint-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/sprint-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/sprint-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/sprint-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/sprint-female-light.webp'),
      chalkboard: require('../assets/images/exercises/sprint-female-dark.webp'),
    },
  },
  squat_thrust: {
    standard: {
      skin: require('../assets/images/exercises/squat-thrust-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/squat-thrust-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/squat-thrust-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/squat-thrust-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/squat-thrust-female-light.webp'),
      chalkboard: require('../assets/images/exercises/squat-thrust-female-dark.webp'),
    },
  },
  stability_ball_plank: {
    standard: {
      skin: require('../assets/images/exercises/stability-ball-plank-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/stability-ball-plank-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/stability-ball-plank-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/stability-ball-plank-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/stability-ball-plank-female-light.webp'),
      chalkboard: require('../assets/images/exercises/stability-ball-plank-female-dark.webp'),
    },
  },
  standing_long_jump: {
    standard: {
      skin: require('../assets/images/exercises/standing-long-jump-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/standing-long-jump-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/standing-long-jump-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/standing-long-jump-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/standing-long-jump-female-light.webp'),
      chalkboard: require('../assets/images/exercises/standing-long-jump-female-dark.webp'),
    },
  },
  standing_rotation_reach: {
    standard: {
      skin: require('../assets/images/exercises/standing-rotation-reach-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/standing-rotation-reach-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/standing-rotation-reach-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/standing-rotation-reach-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/standing-rotation-reach-female-light.webp'),
      chalkboard: require('../assets/images/exercises/standing-rotation-reach-female-dark.webp'),
    },
  },
  step_up: {
    standard: {
      skin: require('../assets/images/exercises/step-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/step-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/step-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/step-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/step-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/step-up-female-dark.webp'),
    },
  },
  straight_arm_pulldown: {
    standard: {
      skin: require('../assets/images/exercises/straight-arm-pulldown-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/straight-arm-pulldown-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/straight-arm-pulldown-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/straight-arm-pulldown-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/straight-arm-pulldown-female-light.webp'),
      chalkboard: require('../assets/images/exercises/straight-arm-pulldown-female-dark.webp'),
    },
  },
  suitcase_carry: {
    standard: {
      skin: require('../assets/images/exercises/suitcase-carry-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/suitcase-carry-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/suitcase-carry-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/suitcase-carry-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/suitcase-carry-female-light.webp'),
      chalkboard: require('../assets/images/exercises/suitcase-carry-female-dark.webp'),
    },
  },
  tall_kneeling_pallof_hold: {
    standard: {
      skin: require('../assets/images/exercises/tall-kneeling-pallof-hold-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/tall-kneeling-pallof-hold-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/tall-kneeling-pallof-hold-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/tall-kneeling-pallof-hold-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/tall-kneeling-pallof-hold-female-light.webp'),
      chalkboard: require('../assets/images/exercises/tall-kneeling-pallof-hold-female-dark.webp'),
    },
  },
  tank_pull: {
    standard: {
      skin: require('../assets/images/exercises/tank-pull-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/tank-pull-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/tank-pull-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/tank-pull-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/tank-pull-female-light.webp'),
      chalkboard: require('../assets/images/exercises/tank-pull-female-dark.webp'),
    },
  },
  tank_push: {
    standard: {
      skin: require('../assets/images/exercises/tank-push-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/tank-push-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/tank-push-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/tank-push-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/tank-push-female-light.webp'),
      chalkboard: require('../assets/images/exercises/tank-push-female-dark.webp'),
    },
  },
  thoracic_rotation: {
    standard: {
      skin: require('../assets/images/exercises/thoracic-rotation-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/thoracic-rotation-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/thoracic-rotation-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/thoracic-rotation-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/thoracic-rotation-female-light.webp'),
      chalkboard: require('../assets/images/exercises/thoracic-rotation-female-dark.webp'),
    },
  },
  toes_to_bar: {
    standard: {
      skin: require('../assets/images/exercises/toes-to-bar-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/toes-to-bar-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/toes-to-bar-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/toes-to-bar-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/toes-to-bar-female-light.webp'),
      chalkboard: require('../assets/images/exercises/toes-to-bar-female-dark.webp'),
    },
  },
  trap_bar_carry: {
    standard: {
      skin: require('../assets/images/exercises/trap-bar-carry-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/trap-bar-carry-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/trap-bar-carry-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/trap-bar-carry-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/trap-bar-carry-female-light.webp'),
      chalkboard: require('../assets/images/exercises/trap-bar-carry-female-dark.webp'),
    },
  },
  trap_bar_deadlift: {
    standard: {
      skin: require('../assets/images/exercises/trap-bar-deadlift-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/trap-bar-deadlift-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/trap-bar-deadlift-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/trap-bar-deadlift-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/trap-bar-deadlift-female-light.webp'),
      chalkboard: require('../assets/images/exercises/trap-bar-deadlift-female-dark.webp'),
    },
  },
  trx_row: {
    standard: {
      skin: require('../assets/images/exercises/trx-row-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/trx-row-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/trx-row-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/trx-row-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/trx-row-female-light.webp'),
      chalkboard: require('../assets/images/exercises/trx-row-female-dark.webp'),
    },
  },
  vertical_jump_warmup: {
    standard: {
      skin: require('../assets/images/exercises/vertical-jump-warmup-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/vertical-jump-warmup-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/vertical-jump-warmup-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/vertical-jump-warmup-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/vertical-jump-warmup-female-light.webp'),
      chalkboard: require('../assets/images/exercises/vertical-jump-warmup-female-dark.webp'),
    },
  },
  waiter_carry: {
    standard: {
      skin: require('../assets/images/exercises/waiter-carry-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/waiter-carry-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/waiter-carry-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/waiter-carry-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/waiter-carry-female-light.webp'),
      chalkboard: require('../assets/images/exercises/waiter-carry-female-dark.webp'),
    },
  },
  walking_cradle_stretch: {
    standard: {
      skin: require('../assets/images/exercises/walking-cradle-stretch-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-cradle-stretch-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-cradle-stretch-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/walking-cradle-stretch-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-cradle-stretch-female-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-cradle-stretch-female-dark.webp'),
    },
  },
  walking_knee_hug: {
    standard: {
      skin: require('../assets/images/exercises/walking-knee-hug-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-knee-hug-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-knee-hug-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/walking-knee-hug-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-knee-hug-female-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-knee-hug-female-dark.webp'),
    },
  },
  walking_lunge: {
    standard: {
      skin: require('../assets/images/exercises/walking-lunge-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-lunge-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-lunge-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/walking-lunge-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-lunge-female-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-lunge-female-dark.webp'),
    },
  },
  walking_lunge_rotation: {
    standard: {
      skin: require('../assets/images/exercises/walking-lunge-rotation-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-lunge-rotation-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-lunge-rotation-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/walking-lunge-rotation-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-lunge-rotation-female-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-lunge-rotation-female-dark.webp'),
    },
  },
  walking_quad_stretch: {
    standard: {
      skin: require('../assets/images/exercises/walking-quad-stretch-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-quad-stretch-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-quad-stretch-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/walking-quad-stretch-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-quad-stretch-female-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-quad-stretch-female-dark.webp'),
    },
  },
  walking_rdl_reach: {
    standard: {
      skin: require('../assets/images/exercises/walking-rdl-reach-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-rdl-reach-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-rdl-reach-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/walking-rdl-reach-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-rdl-reach-female-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-rdl-reach-female-dark.webp'),
    },
  },
  walking_spiderman: {
    standard: {
      skin: require('../assets/images/exercises/walking-spiderman-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-spiderman-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-spiderman-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/walking-spiderman-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/walking-spiderman-female-light.webp'),
      chalkboard: require('../assets/images/exercises/walking-spiderman-female-dark.webp'),
    },
  },
  wall_handstand_push_up: {
    standard: {
      skin: require('../assets/images/exercises/wall-handstand-push-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/wall-handstand-push-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/wall-handstand-push-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/wall-handstand-push-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/wall-handstand-push-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/wall-handstand-push-up-female-dark.webp'),
    },
  },
  wall_push_up: {
    standard: {
      skin: require('../assets/images/exercises/wall-push-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/wall-push-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/wall-push-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/wall-push-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/wall-push-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/wall-push-up-female-dark.webp'),
    },
  },
  weighted_pull_up: {
    standard: {
      skin: require('../assets/images/exercises/weighted-pull-up-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/weighted-pull-up-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/weighted-pull-up-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/weighted-pull-up-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/weighted-pull-up-female-light.webp'),
      chalkboard: require('../assets/images/exercises/weighted-pull-up-female-dark.webp'),
    },
  },
  worlds_greatest_stretch: {
    standard: {
      skin: require('../assets/images/exercises/worlds-greatest-stretch-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/worlds-greatest-stretch-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/worlds-greatest-stretch-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/worlds-greatest-stretch-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/worlds-greatest-stretch-female-light.webp'),
      chalkboard: require('../assets/images/exercises/worlds-greatest-stretch-female-dark.webp'),
    },
  },
  zercher_carry: {
    standard: {
      skin: require('../assets/images/exercises/zercher-carry-standard-skin.webp'),
      whiteboard: require('../assets/images/exercises/zercher-carry-standard-light.webp'),
      chalkboard: require('../assets/images/exercises/zercher-carry-standard-dark.webp'),
    },
    female: {
      skin: require('../assets/images/exercises/zercher-carry-female-skin.webp'),
      whiteboard: require('../assets/images/exercises/zercher-carry-female-light.webp'),
      chalkboard: require('../assets/images/exercises/zercher-carry-female-dark.webp'),
    },
  },
}
