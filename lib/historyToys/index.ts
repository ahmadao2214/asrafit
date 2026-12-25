import { TOYS, type MakeToy } from './scenes'
import { toySport } from './words'

export { ToyPlay, type ToyEvents } from './play'

export const toyFor = (sport: string): MakeToy => TOYS[toySport(sport)]
