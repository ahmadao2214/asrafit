import { TOYS, type MakeToy } from './scenes'
import { toyId } from './words'

export { ToyPlay, type ToyEvents } from './play'

export const toyFor = (sport: string, position?: string | null): MakeToy =>
  TOYS[toyId(sport, position)]
