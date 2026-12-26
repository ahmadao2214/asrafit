import type { Stage } from '../stage'
import type { Toy, ToyHost } from '../toy'
import type { ToyId } from '../words'
import { badminton } from './badminton'
import { baseball } from './baseball'
import { basketball } from './basketball'
import { cheerleading } from './cheerleading'
import { cricket } from './cricket'
import { fieldHockey } from './fieldHockey'
import { football } from './football'
import { generalFitness } from './generalFitness'
import { golf } from './golf'
import { gymnastics } from './gymnastics'
import { iceHockey } from './iceHockey'
import { lacrosse } from './lacrosse'
import { martialArts } from './martialArts'
import { martialArtsGrappling } from './martialArtsGrappling'
import { martialArtsMixed } from './martialArtsMixed'
import { martialArtsStriking } from './martialArtsStriking'
import { pickleball } from './pickleball'
import { rugby } from './rugby'
import { running } from './running'
import { soccer } from './soccer'
import { softball } from './softball'
import { swimming } from './swimming'
import { tennis } from './tennis'
import { track } from './track'
import { trackJumps } from './trackJumps'
import { ultimate } from './ultimate'
import { volleyball } from './volleyball'
import { weightlifting } from './weightlifting'
import { wrestling } from './wrestling'

/** Builds a scene on a stage. */
export type MakeToy = (stage: Stage, host: ToyHost) => Toy

/** Every joke. A new sport, or a position given its own, doesn't typecheck until it has one. */
export const TOYS: Record<ToyId, MakeToy> = {
  basketball,
  soccer,
  'track-sprints-jumps': track,
  'track-sprints-jumps/jumps': trackJumps,
  football,
  baseball,
  softball,
  volleyball,
  tennis,
  badminton,
  pickleball,
  lacrosse,
  'field-hockey': fieldHockey,
  rugby,
  'ultimate-frisbee': ultimate,
  cricket,
  'ice-hockey': iceHockey,
  swimming,
  running,
  golf,
  wrestling,
  'martial-arts': martialArts,
  'martial-arts/striking': martialArtsStriking,
  'martial-arts/grappling': martialArtsGrappling,
  'martial-arts/mixed': martialArtsMixed,
  gymnastics,
  cheerleading,
  weightlifting,
  'general-fitness': generalFitness,
}
