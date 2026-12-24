// Everything the homepage demo shows about training comes from the app's own code:
// the fields and positions, each position's category, and the lifts of its first six days.
import { FIELD_POSITION_POOLS } from '../../convex/fieldPositionPools'
import { PHASE_EXERCISE_POOLS } from '../../convex/generateTemplates'
import { SPORTS } from '../../convex/seedData'
import { FIGURE_KEY_PHASE, teachingClipForSlug } from '../../lib/exerciseFigure/clips'
import { positionField } from '../../lib/positionFields'
import { positionQuestion } from '../../lib/positions'
import { BOARD_SPECS, buildBoard } from '../../lib/sportBoards'
import { SPORT_BALLS, SPORT_MARKS } from '../../lib/sportMarks'
import clips from '../demo/clips.json'

/** The demo's sports in menu order, five with each athlete. The first is only the menu's first. */
const DEMO_SPORTS = [
  ['Basketball', 'basketball', 'man'],
  ['Volleyball', 'volleyball', 'woman'],
  ['Soccer', 'soccer', 'man'],
  ['Tennis', 'tennis', 'woman'],
  ['Football', 'football', 'man'],
  ['Badminton', 'badminton', 'woman'],
  ['Pickleball', 'pickleball', 'man'],
  ['Running', 'running', 'woman'],
  ['Baseball', 'baseball', 'man'],
  ['Softball', 'softball', 'woman'],
]
const DAYS = ['lower_a', 'upper_a', 'power', 'lower_b', 'upper_b', 'full_body']
const PHASES = ['GPP', 'SPP', 'SSP']
const LIFTS_A_DAY = 3
/** Sprints count seconds, fast lifts get fewer reps, and some lifts take no weight. */
const kindOf = (slug) =>
  /sprint/.test(slug)
    ? 'run'
    : /jump|hop|throw|slam|landing|pass|swing|explosive/.test(slug)
      ? 'fast'
      : 'lift'
const isUnloaded = (slug) => /jump|hop|sprint|landing|pushup/.test(slug) || undefined
const round = (n) => Math.round(n * 10) / 10

/** The app's hand-drawn lines have a point every few units. Half of them can go unseen. */
function lighten(d) {
  return d.replace(/M[^M]+/g, (part) => {
    const numbers = part.match(/-?\d+(\.\d+)?/g).map(Number)
    if (/[^ML\d\s.,-]/.test(part)) return part.replace(/-?\d+\.\d+/g, (n) => round(Number(n)))
    const points = []
    for (let i = 0; i < numbers.length; i += 2) points.push([numbers[i], numbers[i + 1]])
    return (
      'M' +
      thin(points, 0.35)
        .map((p) => p.map(round).join(' '))
        .join('L')
    )
  })
}

/** Douglas-Peucker: keeps the points that stand further than `gap` from the line without them. */
function thin(points, gap) {
  if (points.length < 3) return points
  const [a, b] = [points[0], points.at(-1)]
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  let far = 0
  let at = 0
  points.forEach((p, i) => {
    const off = length
      ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / length
      : Math.hypot(p[0] - a[0], p[1] - a[1])
    if (off > far) [far, at] = [off, i]
  })
  if (far <= gap) return [a, b]
  return [...thin(points.slice(0, at + 1), gap).slice(0, -1), ...thin(points.slice(at), gap)]
}

const line = ({ d, opacity, width, dash }) => ({ d: lighten(d), o: opacity, w: width, dash })
const numbersIn = (d) => d.match(/-?\d+(\.\d+)?/g).map(Number)

/** A sport without a position question shows its whole court or course from Program. */
function court(slug) {
  const board = buildBoard(BOARD_SPECS[slug], 'program')
  const lines = board.field.filter((l) => l.paint === 'words')
  const xs = []
  const ys = []
  for (const { d } of lines) numbersIn(d).forEach((n, i) => (i % 2 ? ys : xs).push(n))
  const [x, y] = [Math.min(...xs) - 4, Math.min(...ys) - 4]
  const crop = [x, y, Math.max(...xs) + 4 - x, Math.max(...ys) + 4 - y].map(Math.round)
  const field = { crop, zones: [], lines: lines.map(line) }
  if (slug !== 'running') return field
  // The shoe follows the trail that the app's course draws.
  const trail = board.route.flatMap(({ d }) => {
    const n = numbersIn(d)
    return n.flatMap((v, i) => (i % 2 ? [] : [[v, n[i + 1]]]))
  })
  return { ...field, trail: thin(trail, 0.6).map((p) => p.map(round)) }
}

function sportData([name, slug, athlete]) {
  const mark = (SPORT_BALLS[slug] ?? SPORT_MARKS[slug]).map(({ kind, d, fine, evenOdd, dash }) => ({
    kind,
    d,
    fine,
    evenOdd,
    dash,
  }))
  const question = positionQuestion(slug)
  if (!question) {
    const { gppCategoryId } = SPORTS.find((s) => s.name === name)
    return { slug, athlete, mark, category: gppCategoryId, field: court(slug) }
  }
  const { crop, borders, turned, zones, lines } = positionField(slug, false)
  return {
    slug,
    athlete,
    mark,
    positions: question.choices.map(({ id, name, category }) => ({ id, name, category })),
    field: {
      crop,
      borders,
      turned,
      zones: zones.map(({ id, d, at, hole }) => ({ id, d, at, hole })),
      lines: lines.map(line),
    },
  }
}

export function demoData() {
  const sports = Object.fromEntries(DEMO_SPORTS.map((s) => [s[0], sportData(s)]))
  const slugs = Object.keys(clips)
  // Phase, category, then day: the first three lifts, as places in the exercise list.
  const plans = PHASES.map((phase) =>
    Object.fromEntries(
      Object.keys(FIELD_POSITION_POOLS[phase])
        .concat(Object.keys(PHASE_EXERCISE_POOLS[phase]))
        .filter((category, i, all) => all.indexOf(category) === i)
        .sort()
        .map((category) => [
          category,
          DAYS.map((day) =>
            PHASE_EXERCISE_POOLS[phase][category][day].moderate
              .slice(0, LIFTS_A_DAY)
              .map((slug) => {
                if (!clips[slug]) throw new Error(`No clip of ${slug}`)
                return slugs.indexOf(slug)
              })
          ),
        ])
    )
  )
  const exercises = slugs.map((slug) => ({
    slug,
    name: clips[slug].name,
    frames: clips[slug].frames,
    kind: kindOf(slug),
    unloaded: isUnloaded(slug),
    key: FIGURE_KEY_PHASE[teachingClipForSlug(slug)] ?? 0,
    files: clips[slug].files,
  }))
  return { sports, exercises, plans }
}
