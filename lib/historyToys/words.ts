import { ALL_SPORTS, knownSportSlug, type SportSlug } from '../sportTokens'

export interface ToyWords {
  /** The one line under "No workouts yet". */
  opening: string
  /** Takes its place when the joke lands, until the scene puts itself back. */
  payoff: string
  /** What a screen reader hears for the picture. */
  picture: string
}

/**
 * The positions with a scene of their own, as the sport and an id in lib/positions. Only where the
 * sport's scene isn't theirs: a boxer has no belt, and a jumper clears a bar, not a hurdle. Every
 * other position keeps its sport's.
 */
const POSITION_TOYS = [
  'track-sprints-jumps/jumps',
  'martial-arts/striking',
  'martial-arts/grappling',
  'martial-arts/mixed',
] as const
/** What a scene is kept under: its sport, or one position in it. */
export type ToyId = SportSlug | (typeof POSITION_TOYS)[number]
export const ALL_TOYS: readonly ToyId[] = [...ALL_SPORTS, ...POSITION_TOYS]

/** Every scene's words, in one place to read and change. */
export const TOY_WORDS: Record<ToyId, ToyWords> = {
  basketball: {
    opening: 'Somebody moved into the hoop.',
    payoff: 'Full house.',
    picture: 'A bird’s nest with three eggs sitting in a basketball hoop',
  },
  soccer: {
    opening: 'They’ve been mowing around the ball.',
    payoff: 'Found it. Good as new.',
    picture: 'A soccer ball in a patch of long grass',
  },
  'track-sprints-jumps': {
    opening: 'So far, only a snail has cleared it.',
    payoff: 'New record, though.',
    picture: 'A snail resting on top of a hurdle',
  },
  'track-sprints-jumps/jumps': {
    opening: 'So far, only a snail has cleared it.',
    payoff: 'New record, though.',
    picture: 'A snail resting on top of a high jump bar, over a landing mat',
  },
  football: {
    opening: 'A plant moved into the helmet. Rent-free.',
    payoff: 'Moved out. The helmet’s yours.',
    picture: 'A football helmet with a plant growing in it',
  },
  baseball: {
    opening: 'The bat’s been making cookies.',
    payoff: 'Batter’s up.',
    picture: 'A baseball bat rolling out dough, next to cookies iced like baseballs',
  },
  softball: {
    opening: 'The bucket’s mostly been a seat.',
    payoff: 'Oh right, the balls.',
    picture:
      'A bucket of softballs with a well-worn cushion on top, under a parasol, with a cold drink beside it',
  },
  volleyball: {
    opening: 'The net’s been great for naps.',
    payoff: 'And it’s up.',
    picture: 'A volleyball in a nightcap, asleep in a sagging net',
  },
  tennis: {
    opening: 'The tennis balls got jobs.',
    payoff: 'Free agents.',
    picture: 'A chair with a tennis ball on each foot and a racket leaning against the seat',
  },
  badminton: {
    opening: 'The shuttle’s been moonlighting.',
    payoff: 'Clocked off.',
    picture: 'A table lamp with a badminton shuttlecock for a shade',
  },
  pickleball: {
    opening: 'The paddle’s been serving cheese.',
    payoff: 'Now that’s a serve.',
    picture: 'A pickleball paddle used as a cheese board, with the ball sitting among the snacks',
  },
  lacrosse: {
    opening: 'The pocket’s been straining pasta.',
    payoff: 'And that meatball was the ball.',
    picture: 'A lacrosse stick straining spaghetti over a glass pot',
  },
  'field-hockey': {
    opening: 'The stick’s been on bathroom duty.',
    payoff: 'All out. Back to the field.',
    picture: 'A field hockey stick hanging up, with a roll of toilet paper on its hook',
  },
  rugby: {
    opening: 'So far, the posts are just a swing set.',
    payoff: 'Right between the posts.',
    picture: 'A rugby ball sitting on a swing that hangs from the rugby posts',
  },
  'ultimate-frisbee': {
    opening: 'So far, only the dog’s been practicing.',
    payoff: 'Good catch. Your turn.',
    picture: 'A dog holding a flying disc in its mouth',
  },
  cricket: {
    opening: 'Tea’s run a little long.',
    payoff: 'Tea’s over.',
    picture: 'A cup of tea and a biscuit balanced on three cricket stumps',
  },
  'ice-hockey': {
    opening: 'The puck’s been on ice.',
    payoff: 'Thawed. Good to go.',
    picture: 'A hockey stick and puck frozen in a block of ice',
  },
  swimming: {
    opening: 'The duck’s had the lane to itself.',
    payoff: 'Room for two, then.',
    picture: 'A rubber duck in swim goggles, floating in a lane',
  },
  running: {
    opening: 'The shoes are still in the box.',
    payoff: 'Out at last. Untie them first.',
    picture: 'New running shoes in an open shoebox, wrapped in tissue paper',
  },
  golf: {
    opening: 'A mushroom got to the tee first.',
    payoff: 'Hole in one. It counts.',
    picture: 'A golf ball sitting on top of a mushroom',
  },
  wrestling: {
    opening: 'The cactus is still undefeated.',
    payoff: 'Pinned. Mind the spines.',
    picture: 'A cactus in a wrestling singlet and headgear, waiting on a wrestling mat',
  },
  'martial-arts': {
    opening: 'The boards make a nice tea table.',
    payoff: 'Belt well earned.',
    picture: 'Breaking boards on two blocks, being used as a tea table',
  },
  'martial-arts/striking': {
    opening: 'The heavy bag’s been doing birthdays.',
    payoff: 'Worth every hit.',
    picture: 'A heavy bag dressed as a piñata, in rows of cut tissue and a party hat',
  },
  'martial-arts/grappling': {
    opening: 'The octopus won’t let go of the gi.',
    payoff: 'You tapped. It let go.',
    picture: 'An octopus with all its arms wrapped round a folded gi and its black belt',
  },
  'martial-arts/mixed': {
    opening: 'The cage already has a champion.',
    payoff: 'Still the champ. Just dizzy.',
    picture: 'A hamster in a champion’s belt, running on its wheel inside a fight cage',
  },
  gymnastics: {
    opening: 'The bar has a new regular.',
    payoff: 'Stuck the landing.',
    picture: 'A bat asleep in a sleep mask, hanging from a gymnastics bar',
  },
  cheerleading: {
    opening: 'The megaphone makes a lovely vase.',
    payoff: 'Ready? Okay!',
    picture: 'A cheer megaphone used as a vase, with pom-poms for flowers',
  },
  weightlifting: {
    opening: 'The bar’s been collecting cobwebs.',
    payoff: 'That’s one clean bar.',
    picture: 'An empty barbell with a cobweb on it',
  },
  'general-fitness': {
    opening: 'The treadmill’s mostly been holding laundry.',
    payoff: 'There it is. Ready when you are.',
    picture: 'A treadmill with laundry hanging on it',
  },
}

/** The line where nothing can draw a scene, so there is no joke to go with. */
export const STILL_LINE = 'Finish a workout to see your sets, reps and time here.'

/** A sport the app doesn't know gets General Fitness, never another sport's joke. */
export const toySport = (sport: string): SportSlug => knownSportSlug(sport) ?? 'general-fitness'
/**
 * The scene for an athlete. No position, "Not sure yet" and an id it doesn't know all get the
 * sport's own.
 */
export const toyId = (sport: string, position?: string | null): ToyId => {
  const slug = toySport(sport)
  return POSITION_TOYS.find((id) => id === `${slug}/${position}`) ?? slug
}
export const toyWords = (sport: string, position?: string | null): ToyWords =>
  TOY_WORDS[toyId(sport, position)]
