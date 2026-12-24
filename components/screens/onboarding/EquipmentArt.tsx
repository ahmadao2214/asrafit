import { Image, Platform, View, type ImageSourcePropType } from 'react-native'
import type { Scheme } from '../../../lib/sportTokens'
import type { HOME_GEAR } from '../../../lib/trainingEquipment'

type GearItem = (typeof HOME_GEAR)[number]
type Still = Record<Scheme, ImageSourcePropType>

/**
 * Stills of the equipment, drawn by the exercise figure's own renderer so they match the push-up
 * beside them. `bun scripts/equipment-art/build.ts` makes them again.
 */
const KIT: Still = {
  whiteboard: require('../../../assets/images/equipment/kit-light.webp'),
  chalkboard: require('../../../assets/images/equipment/kit-dark.webp'),
}
const RACK: Still = {
  whiteboard: require('../../../assets/images/equipment/rack-light.webp'),
  chalkboard: require('../../../assets/images/equipment/rack-dark.webp'),
}
const GEAR: Record<GearItem, Still> = {
  dumbbell: {
    whiteboard: require('../../../assets/images/equipment/dumbbell-light.webp'),
    chalkboard: require('../../../assets/images/equipment/dumbbell-dark.webp'),
  },
  band: {
    whiteboard: require('../../../assets/images/equipment/band-light.webp'),
    chalkboard: require('../../../assets/images/equipment/band-dark.webp'),
  },
  bench: {
    whiteboard: require('../../../assets/images/equipment/bench-light.webp'),
    chalkboard: require('../../../assets/images/equipment/bench-dark.webp'),
  },
  kettlebell: {
    whiteboard: require('../../../assets/images/equipment/kettlebell-light.webp'),
    chalkboard: require('../../../assets/images/equipment/kettlebell-dark.webp'),
  },
  pull_up_bar: {
    whiteboard: require('../../../assets/images/equipment/pull-up-bar-light.webp'),
    chalkboard: require('../../../assets/images/equipment/pull-up-bar-dark.webp'),
  },
  box: {
    whiteboard: require('../../../assets/images/equipment/box-light.webp'),
    chalkboard: require('../../../assets/images/equipment/box-dark.webp'),
  },
  medicine_ball: {
    whiteboard: require('../../../assets/images/equipment/medicine-ball-light.webp'),
    chalkboard: require('../../../assets/images/equipment/medicine-ball-dark.webp'),
  },
  suspension_trainer: {
    whiteboard: require('../../../assets/images/equipment/suspension-trainer-light.webp'),
    chalkboard: require('../../../assets/images/equipment/suspension-trainer-dark.webp'),
  },
}

/** Width over height, as drawn (scripts/equipment-art/build.ts). */
export const KIT_SHAPE = 429 / 240
export const RACK_SHAPE = 429 / 360
export const GEAR_SHAPE = 288 / 174

interface ArtProps {
  scheme: Scheme
  width: number
}

/** Decorative: the label beside it says it. */
function Art({ still, scheme, width, shape }: ArtProps & { still: Still; shape: number }) {
  return (
    <Image
      source={still[scheme]}
      style={{ width, height: width / shape }}
      resizeMode="contain"
      // Android fades images in unless told not to.
      fadeDuration={0}
      accessible={false}
      aria-hidden
    />
  )
}

/** Two dumbbells and a kettlebell, on the Some equipment choice. */
export function KitArt(props: ArtProps) {
  return <Art {...props} still={KIT} shape={KIT_SHAPE} />
}

/** A loaded rack and a bench, on the Full gym choice. */
export function RackArt(props: ArtProps) {
  return <Art {...props} still={RACK} shape={RACK_SHAPE} />
}

/** One piece of gear, on its tile. */
export function GearArt({ item, ...props }: ArtProps & { item: GearItem }) {
  return <Art {...props} still={GEAR[item]} shape={GEAR_SHAPE} />
}

/** On web the stills come over the network. The step before loads them, so none pops in. */
export function EquipmentArtPreload({ scheme }: { scheme: Scheme }) {
  if (Platform.OS !== 'web') return null
  return (
    <View
      aria-hidden
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', opacity: 0 }}
    >
      {[KIT, RACK, ...Object.values(GEAR)].map((still, i) => (
        <Image key={i} source={still[scheme]} style={{ width: 1, height: 1 }} />
      ))}
    </View>
  )
}
