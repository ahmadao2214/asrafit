/**
 * What the homepage demo borrows from the app: the plans and fields (data.json), the fist bump and
 * the chalk marks. index.html uses it as `DEMO`. `bun landing/scripts/build-demo.mjs` bundles it.
 */
import { webPen } from '../../components/boardInk/webPen'
import { crossInk, lineInk } from '../../lib/calendarInk'
import { BumpPlay } from '../../lib/finish/bump'
import { FINISH_COLORS } from '../../lib/finish/shapes'
import data from './data.json'
import { drawAthleteFist, drawCoachFist } from './fists'

Object.assign(globalThis, {
  DEMO: {
    ...data,
    BumpPlay,
    FINISH_COLORS,
    crossInk,
    drawAthleteFist,
    drawCoachFist,
    lineInk,
    webPen,
  },
})
