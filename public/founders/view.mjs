// What the founder page works out from the data, kept apart from the page so it can be tested.

const PACIFIC = 'America/Los_Angeles'
const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: PACIFIC, dateStyle: 'short' })
const clock = new Intl.DateTimeFormat('en-US', { timeZone: PACIFIC, timeStyle: 'short' })

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** The Pacific calendar day of a time, as YYYY-MM-DD. */
export const dayOf = (ms) => isoDay.format(ms)
export const timeOf = (ms) => clock.format(ms)

/** The last `count` Pacific days, oldest first. */
export function lastDays(now, count) {
  const today = new Date(`${dayOf(now)}T00:00:00Z`).getTime()
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(today - (count - 1 - i) * 86_400_000)
    const show = (options) => date.toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
    return {
      iso: date.toISOString().slice(0, 10),
      label: show({ month: 'short', day: 'numeric' }),
      weekday: show({ weekday: 'short' }),
    }
  })
}

export const dayLabel = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })

export const personName = (person) => person.name || `No name (ID ending ${person.id.slice(-4)})`

/** The accounts the page counts (the founders' own are left out unless asked for), with their training joined on. */
export function audience(data, { withOurs }) {
  const training = new Map(data.training.map((row) => [row.id, row]))
  return data.people
    .filter((person) => withOurs || !person.ours)
    .map((person) => ({ ...person, ...training.get(person.id) }))
}

/** One entry per finished workout in the given days. */
export function finishesIn(people, days) {
  const wanted = new Set(days)
  return people.flatMap((person) =>
    person.finishes
      .filter((at) => wanted.has(dayOf(at)))
      .map((at) => ({ id: person.id, at, day: dayOf(at) }))
  )
}

/** Usage rows for the given days, or null when PostHog didn't answer. Unknown accounts are dropped. */
export function usageIn(data, people, days) {
  if (data.usage.status !== 'ok') return null
  const wanted = new Set(days)
  const known = new Set(people.map((person) => person.id))
  return data.usage.data.filter((row) => wanted.has(row.day) && known.has(row.userId))
}

/** Adds events up by person, newest first: [{ id, count, at }]. */
export function byPerson(events) {
  const totals = new Map()
  for (const { id, count = 1, at } of events) {
    if (count <= 0) continue
    const total = totals.get(id) ?? { id, count: 0, at: 0 }
    total.count += count
    total.at = Math.max(total.at, at)
    totals.set(id, total)
  }
  return [...totals.values()].sort((a, b) => b.at - a.at)
}

export const usedFeature = (rows, key) =>
  byPerson(rows.map((row) => ({ id: row.userId, count: row.counts[key], at: row.seenAt })))

/**
 * Everyone seen in the app. Someone who turned usage analytics off sends no
 * screens, but a saved workout still shows they were there.
 */
export const usedApp = (rows, finishes) =>
  byPerson([...rows.map((row) => ({ id: row.userId, at: row.seenAt })), ...finishes])

/** Bars: title, who counts, and whether it's a finished workout (its own colour). */
export const FUNNEL = [
  ['Made a profile', () => true],
  ['Finished setup', (p) => p.setupAt !== null],
  ['Opened workout', (p) => p.opened > 0],
  ['Finished workout', (p) => p.week1 + p.week2 > 0, true],
]
export const WEEKS = [
  ['Week 1', (p) => p.week1 > 0, true],
  ['Week 2', (p) => p.week2 > 0, true],
  ['Both weeks', (p) => p.week1 > 0 && p.week2 > 0, true],
]

export function trainingNote(person) {
  const finished = person.week1 + person.week2
  if (person.setupAt === null) return 'Setup not finished'
  if (finished) return `${plural(finished, 'workout')} finished in the first two weeks`
  return person.opened ? 'Opened a workout, none finished' : 'Set up, no workout opened'
}

/**
 * Ticks per section, and whether invites are clear. That needs the list headed "Before inviting…"
 * to have boxes, and every box down to its end to be ticked. Anything else, such as a renamed
 * heading, holds.
 */
export function launchState(sections) {
  const counted = sections.map((section) => {
    const checks = section.groups.flatMap((group) => group.checks)
    return { ...section, done: checks.filter((c) => c.done).length, total: checks.length }
  })
  const gate = counted.findLastIndex((section) => /\binvit/i.test(section.title))
  const upToGate = counted.slice(0, gate + 1)
  return {
    sections: counted.filter((section) => section.total > 0),
    clear:
      gate >= 0 &&
      counted[gate].total > 0 &&
      upToGate.every((section) => section.done === section.total),
  }
}

const PRIORITY = /^P\d$/
export function openIssue(issue) {
  const labels = issue.labels.map((label) => label.name)
  const area = labels.find((label) => label.startsWith('area:'))?.slice(5) ?? 'other'
  return {
    number: issue.number,
    title: issue.title,
    priority: labels.find((label) => PRIORITY.test(label)) ?? '',
    area: area.charAt(0).toUpperCase() + area.slice(1),
    review: labels.includes('needs review') || labels.includes('ready-for-review'),
    greg: labels.includes('greg'),
  }
}

/** Open issues, most urgent first. GitHub's list mixes pull requests in. */
export const openIssues = (list) =>
  list
    .filter((item) => !item.pull_request)
    .map(openIssue)
    .sort((a, b) => (a.priority || 'P9').localeCompare(b.priority || 'P9') || b.number - a.number)
