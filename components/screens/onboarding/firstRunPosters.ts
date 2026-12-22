import type { ImageSourcePropType } from 'react-native'
import type { PayoffSlug } from '../../../lib/firstRunPayoff'
import type { Scheme } from '../../../lib/sportTokens'

type Poster = ImageSourcePropType | Readonly<Record<Scheme, ImageSourcePropType>>

const PUSH_UP = {
  chalkboard: require('../../../assets/images/push-up-dark.webp'),
  whiteboard: require('../../../assets/images/push-up-light.webp'),
}
const SPRINT = {
  chalkboard: require('../../../assets/images/first-run/sprint-poster-dark.webp'),
  whiteboard: require('../../../assets/images/first-run/sprint-poster-light.webp'),
}
const ROTATIONAL_THROW = {
  chalkboard: require('../../../assets/images/first-run/rotational_throw-poster-dark.webp'),
  whiteboard: require('../../../assets/images/first-run/rotational_throw-poster-light.webp'),
}

const POSTERS: Readonly<Record<PayoffSlug, Poster>> = {
  goblet_squat: require('../../../assets/images/first-run/goblet_squat-poster.webp'),
  front_squat: require('../../../assets/images/first-run/front_squat-poster.webp'),
  bench_press: require('../../../assets/images/first-run/bench_press-poster.webp'),
  box_jump: require('../../../assets/images/first-run/box_jump-poster.webp'),
  split_squat_jump: require('../../../assets/images/first-run/split_squat_jump-poster.webp'),
  jump_squat: require('../../../assets/images/first-run/jump_squat-poster.webp'),
  reverse_lunge: require('../../../assets/images/first-run/reverse_lunge-poster.webp'),
  push_up: PUSH_UP,
  sprint: SPRINT,
  med_ball_rotational_throw: ROTATIONAL_THROW,
}

const isPair = (poster: Poster): poster is Readonly<Record<Scheme, ImageSourcePropType>> =>
  typeof poster === 'object' && 'chalkboard' in poster

/** The still of an exercise: the thumb in the week, and the stage before its figure draws. */
export function posterFor(slug: PayoffSlug, scheme: Scheme): ImageSourcePropType {
  const poster = POSTERS[slug]
  return isPair(poster) ? poster[scheme] : poster
}
