import type { ReactNode } from 'react'
import { Platform } from 'react-native'
import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg'
import type { HOME_GEAR } from '../../../lib/trainingEquipment'

type GearItem = (typeof HOME_GEAR)[number]

interface ArtColors {
  /** The words colour: outlines and solid parts. */
  ink: string
  /** The ground behind the drawing: highlights are cut in it. */
  paper: string
  /** The sport's marker. */
  pen: string
}

const RACK = ({ ink, paper, pen }: ArtColors) => (
  <>
    <Ellipse cx={88} cy={98} rx={73} ry={4} stroke="none" fill={ink} opacity={0.09} />
    <Path d="M31 96h122" strokeWidth={1.6} opacity={0.5} />
    <G strokeWidth={2.6}>
      <Path
        d="M47 80V11h66v72M52 78V16h56v66M47 11l13 8m53-8 12 8m-17-3 12 8M53 16l11 9"
        fill={pen}
        fillOpacity={0.14}
      />
      <Path d="M47 82 63 94h13v-4h-9L52 78h-9v4ZM108 82l17 12h14v-4h-10l-16-12h-10v4Z" fill={ink} />
      <Path d="M60 92V19h65v73h-6V24H66v68Z" fill={paper} />
      <Path d="M67 27h50M68 23v6m48-6v6" strokeWidth={2} />
      <Path d="M64 31v51m58-51v51" strokeDasharray="1 6" />
      <Path d="M58 43h10m50 0h10" strokeWidth={4} />
      <Path d="M25 40h132" strokeWidth={4.5} />
      <Path d="M28 39h125" stroke={paper} strokeWidth={1} />
      <G transform="translate(45,40)">
        <Rect x={-7} y={-15} width={11} height={30} rx={3} fill={pen} />
        <Rect x={-1} y={-15} width={7} height={30} rx={3} fill={ink} />
        <Path d="M1-11V9" stroke={paper} strokeWidth={1.3} />
      </G>
      <G transform="translate(139,40)">
        <Rect x={-7} y={-15} width={11} height={30} rx={3} fill={pen} />
        <Rect x={-1} y={-15} width={7} height={30} rx={3} fill={ink} />
        <Path d="M1-11V9" stroke={paper} strokeWidth={1.3} />
      </G>
      <Path d="M72 92V70h5v22m21 1V72h5v21m-37 0h17m10 1h17" fill={ink} />
      <Path d="m58 68 13-6h31l13 6v6H58Z" fill={ink} />
      <Path d="m58 68 12-6h33l12 6Z" fill={pen} />
      <Path d="M59 69h54" stroke={paper} strokeWidth={1.45} />
    </G>
  </>
)

const GEAR: Record<GearItem, (colors: ArtColors) => ReactNode> = {
  dumbbell: ({ ink, paper, pen }) => (
    <>
      <Ellipse cx={70} cy={89} rx={57} ry={3.2} fill={ink} stroke="none" opacity={0.12} />
      <G transform="translate(20 -7) rotate(13 61 44) scale(.86)">
        <Rect x={24} y={38} width={90} height={13} rx={5} fill={paper} />
        <Path d="M34 47h72" strokeWidth={3.2} />
        <Path d="M49 42h42" strokeDasharray=".3 4" strokeWidth={2} />
        <G transform="translate(0)">
          <Path d="M13 21h19c6 0 10 10 10 23S38 68 32 68H13Z" fill={pen} />
          <Path d="M17 22h16" stroke={paper} strokeWidth={2} />
          <Path d="M19 64h17" strokeWidth={5} />
          <Ellipse cx={16} cy={44.5} rx={11} ry={23.5} fill={ink} />
          <Ellipse cx={16} cy={44.5} rx={7.5} ry={17.6} stroke={paper} strokeWidth={1.6} />
          <Ellipse cx={16} cy={44.5} rx={3} ry={6} fill={paper} stroke="none" />
          <Path d="M28 26q9 15 1 36" stroke={ink} strokeWidth={2} />
        </G>
        <G transform="translate(75)">
          <Path d="M13 21h19c6 0 10 10 10 23S38 68 32 68H13Z" fill={pen} />
          <Path d="M17 22h16" stroke={paper} strokeWidth={2} />
          <Path d="M19 64h17" strokeWidth={5} />
          <Ellipse cx={16} cy={44.5} rx={11} ry={23.5} fill={ink} />
          <Ellipse cx={16} cy={44.5} rx={7.5} ry={17.6} stroke={paper} strokeWidth={1.6} />
          <Ellipse cx={16} cy={44.5} rx={3} ry={6} fill={paper} stroke="none" />
          <Path d="M28 26q9 15 1 36" stroke={ink} strokeWidth={2} />
        </G>
      </G>
      <G transform="translate(3 14) rotate(-13 61 44) scale(.94)">
        <Rect x={24} y={38} width={90} height={13} rx={5} fill={paper} />
        <Path d="M34 47h72" strokeWidth={3.2} />
        <Path d="M49 42h42" strokeDasharray=".3 4" strokeWidth={2} />
        <G transform="translate(0)">
          <Path d="M13 21h19c6 0 10 10 10 23S38 68 32 68H13Z" fill={pen} />
          <Path d="M17 22h16" stroke={paper} strokeWidth={2} />
          <Path d="M19 64h17" strokeWidth={5} />
          <Ellipse cx={16} cy={44.5} rx={11} ry={23.5} fill={ink} />
          <Ellipse cx={16} cy={44.5} rx={7.5} ry={17.6} stroke={paper} strokeWidth={1.6} />
          <Ellipse cx={16} cy={44.5} rx={3} ry={6} fill={paper} stroke="none" />
          <Path d="M28 26q9 15 1 36" stroke={ink} strokeWidth={2} />
        </G>
        <G transform="translate(75)">
          <Path d="M13 21h19c6 0 10 10 10 23S38 68 32 68H13Z" fill={pen} />
          <Path d="M17 22h16" stroke={paper} strokeWidth={2} />
          <Path d="M19 64h17" strokeWidth={5} />
          <Ellipse cx={16} cy={44.5} rx={11} ry={23.5} fill={ink} />
          <Ellipse cx={16} cy={44.5} rx={7.5} ry={17.6} stroke={paper} strokeWidth={1.6} />
          <Ellipse cx={16} cy={44.5} rx={3} ry={6} fill={paper} stroke="none" />
          <Path d="M28 26q9 15 1 36" stroke={ink} strokeWidth={2} />
        </G>
      </G>
    </>
  ),
  band: ({ ink, paper, pen }) => (
    <>
      <Ellipse cx={70} cy={89} rx={56} ry={3.2} fill={ink} stroke="none" opacity={0.12} />
      <Path d="M30 41C-13 106 93 95 91 57C89 23 44 43 56 67C66 90 111 96 111 48" strokeWidth={8} />
      <Path
        d="M30 41C-13 106 93 95 91 57C89 23 44 43 56 67C66 90 111 96 111 48"
        stroke={pen}
        strokeWidth={3.8}
      />
      <G transform="translate(35 39) rotate(23)">
        <Path d="M0 8V-1L-18-21H18L0-1" strokeWidth={5} />
        <Path d="M-18-22H18" strokeWidth={12} />
        <Path d="M-13-22H13" stroke={pen} strokeWidth={7} />
        <Path d="M-11-24H11" stroke={paper} strokeWidth={1.6} />
        <Rect x={-4} y={-2} width={8} height={10} rx={2} fill={ink} />
      </G>
      <G transform="translate(110 44) rotate(-14)">
        <Path d="M0 8V-1L-18-21H18L0-1" strokeWidth={5} />
        <Path d="M-18-22H18" strokeWidth={12} />
        <Path d="M-13-22H13" stroke={pen} strokeWidth={7} />
        <Path d="M-11-24H11" stroke={paper} strokeWidth={1.6} />
        <Rect x={-4} y={-2} width={8} height={10} rx={2} fill={ink} />
      </G>
    </>
  ),
  bench: ({ ink, paper, pen }) => (
    <>
      <Ellipse cx={70} cy={89} rx={60} ry={3.2} fill={ink} stroke="none" opacity={0.12} />
      <Path d="M24 80h87L105 62H74L25 20M73 62V80M39 32l-8 46" strokeWidth={6.5} />
      <Path d="M68 78 55 53 28 78M106 65 84 80" strokeWidth={4} />
      <Path d="M10 82h27m62 0h28" strokeWidth={9} />
      <Path d="M11 80h23m68 0h22" stroke={paper} strokeWidth={1.6} />
      <G transform="rotate(41 44 32)">
        <Rect x={6} y={22} width={70} height={17} rx={5} fill={ink} />
        <Rect x={5} y={21} width={71} height={12} rx={5} fill={pen} />
        <Path d="M11 24h52" stroke={paper} strokeWidth={1.6} />
      </G>
      <G transform="rotate(-6 96 53)">
        <Rect x={76} y={48} width={40} height={15} rx={4} fill={ink} />
        <Rect x={76} y={47} width={40} height={11} rx={4} fill={pen} />
        <Path d="M81 50h26" stroke={paper} strokeWidth={1.6} />
      </G>
      <Circle cx={72} cy={61} r={5} fill={paper} />
    </>
  ),
  kettlebell: ({ ink, paper, pen }) => (
    <>
      <Ellipse cx={70} cy={89} rx={37} ry={3.2} fill={ink} stroke="none" opacity={0.12} />
      <Path d="M55 49C49 36 37 16 57 13Q70 11 83 13C103 16 91 36 85 49" strokeWidth={14} />
      <Path d="M47 26Q44 10 65 10H79" stroke={paper} strokeWidth={2.6} />
      <Path
        d="M52 37C40 44 33 62 42 77Q45 83 51 86H89C109 77 106 47 87 37Q70 30 52 37Z"
        fill={ink}
      />
      <Path d="M58 38Q43 43 43 59" stroke={paper} strokeWidth={2.5} />
      <Circle cx={72} cy={60} r={19} fill={pen} stroke={paper} strokeWidth={1.6} />
      <SvgText
        x={72}
        y={68}
        textAnchor="middle"
        fill={paper}
        stroke="none"
        fontFamily="BarlowCondensedBold"
        fontSize={24}
        fontWeight={800}
      >
        16
      </SvgText>
    </>
  ),
  pull_up_bar: ({ ink, paper, pen }) => (
    <>
      <Path d="M33 26v50m74-50v50M28 76h10m64 0h10M11 39l18-14h82l18 14" strokeWidth={7} />
      <Path d="m11 39 18-14m100 14-18-14M51 25h38" stroke={pen} strokeWidth={7} />
      <Path d="m33 61 19-34m55 34L88 27" strokeWidth={4} />
    </>
  ),
  box: ({ ink, paper, pen }) => (
    <>
      <Ellipse cx={70} cy={89} rx={45} ry={3.2} fill={ink} stroke="none" opacity={0.12} />
      <Path d="M24 32 82 14l33 13v44L55 86 24 73Z" fill={paper} />
      <Path d="m24 32 31 13v41L24 73Z" fill={ink} />
      <Path d="M55 45 115 27 82 14 24 32Z" fill={pen} />
      <Path d="M75 57l18-5" strokeWidth={7} />
      <Path d="M34 35 83 19" stroke={paper} strokeWidth={1.8} />
    </>
  ),
  medicine_ball: ({ ink, paper, pen }) => (
    <>
      <Ellipse cx={70} cy={89} rx={39} ry={3.2} fill={ink} stroke="none" opacity={0.12} />
      <Circle cx={70} cy={47} r={39} fill={ink} />
      <G transform="rotate(-17 70 47)">
        <Path
          d="M32 42Q37 13 69 8Q100 10 108 42C89 19 51 19 32 42ZM32 52Q38 83 70 86Q101 83 108 52C87 75 53 75 32 52Z"
          fill={pen}
        />
        <Path d="M34 40Q70 9 106 40M34 55Q70 85 106 55" stroke={paper} strokeWidth={2.4} />
        <Path d="M46 26q10-10 26-11" stroke={paper} strokeWidth={3} />
        <SvgText
          x={70}
          y={55}
          textAnchor="middle"
          fill={paper}
          fontFamily="BarlowCondensedBold"
          fontWeight={800}
          fontSize={23}
          stroke="none"
        >
          6 KG
        </SvgText>
      </G>
    </>
  ),
  suspension_trainer: ({ ink, paper, pen }) => (
    <>
      <Path d="M58 12h24M70 12 46 58M70 12 94 58" strokeWidth={7} />
      <Path d="M59 33 49 51m32-18 10 18" stroke={pen} strokeWidth={7} />
      <Path d="M46 56 28 79h36Zm48 0L76 79h36Z" fill={paper} strokeWidth={4} />
      <Path d="M28 79h36m12 0h36" strokeWidth={8} />
    </>
  ),
}

/** Width over height. */
export const RACK_SHAPE = 174 / 110
export const GEAR_SHAPE = 140 / 96

/** The squat rack on the Full gym choice. Decorative: the label says it. */
export function RackArt({ width, ...colors }: ArtColors & { width: number }) {
  return (
    <Svg
      width={width}
      height={width / RACK_SHAPE}
      viewBox="0 0 174 110"
      fill="none"
      stroke={colors.ink}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={Platform.OS === 'web' ? undefined : false}
      aria-hidden
    >
      {RACK(colors)}
    </Svg>
  )
}

/** One piece of gear, drawn with a coach's marker. Decorative: the label says it. */
export function GearArt({ item, width, ...colors }: ArtColors & { item: GearItem; width: number }) {
  return (
    <Svg
      width={width}
      height={width / GEAR_SHAPE}
      viewBox="0 0 140 96"
      fill="none"
      stroke={colors.ink}
      strokeWidth={2.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={Platform.OS === 'web' ? undefined : false}
      aria-hidden
    >
      {GEAR[item](colors)}
    </Svg>
  )
}
