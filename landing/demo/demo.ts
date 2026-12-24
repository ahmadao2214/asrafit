/**
 * What the homepage demo borrows from the app: the plans and fields (data.json), the fist bump and
 * the chalk marks. index.html uses it as `DEMO`. `bun landing/scripts/build-demo.mjs` bundles it.
 */
import { webPen } from '../../components/boardInk/webPen'
import { BUMP_COLORS, BumpPlay, drawBurst, drawKnuckleChalk } from '../../lib/bump'
import { crossInk, lineInk } from '../../lib/calendarInk'
import data from './data.json'
import { drawAthleteFist, drawCoachFist } from './fists'

Object.assign(globalThis, {
  DEMO: {
    ...data,
    BUMP_COLORS,
    BumpPlay,
    crossInk,
    drawAthleteFist,
    drawBurst,
    drawCoachFist,
    drawKnuckleChalk,
    lineInk,
    webPen,
  },
})
