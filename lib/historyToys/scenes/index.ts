import type { SportSlug } from '../../sportTokens'
import type { Stage } from '../stage'
import type { Toy, ToyHost } from '../toy'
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
import { pickleball } from './pickleball'
import { rugby } from './rugby'
import { running } from './running'
import { soccer } from './soccer'
import { softball } from './softball'
import { swimming } from './swimming'
import { tennis } from './tennis'
import { track } from './track'
import { ultimate } from './ultimate'
import { volleyball } from './volleyball'
import { weightlifting } from './weightlifting'
import { wrestling } from './wrestling'

/** Builds a sport's scene on a stage. */
export type MakeToy = (stage: Stage, host: ToyHost) => Toy

/** Every sport's joke. A new sport doesn't typecheck until it has one. */
export const TOYS: Record<SportSlug, MakeToy> = {
  basketball,
  soccer,
  'track-sprints-jumps': track,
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
  gymnastics,
  cheerleading,
  weightlifting,
  'general-fitness': generalFitness,
}
