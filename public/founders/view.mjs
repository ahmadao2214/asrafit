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

/** Bug reports from the accounts counted. Signed-out reports and deleted accounts stay in. */
export function reports(data, { withOurs }) {
  const ours = new Set(data.people.filter((person) => person.ours).map((person) => person.id))
  return data.bugs.filter((bug) => withOurs || !ours.has(bug.userId))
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

// A Go has to be spelled out: "Go", "Go for …", "Go · …", "Go: …" or "Go - …". Headings such as
// "Go/no-go", "Go-live", "Go criteria" and "Go for beta?" only name the question. Holding is the
// safe side, so any heading starting with one of the stop words counts.
const GO = /^go(\s+for\s+\S|\s*[·:]|\s+-\s|$)/i
const QUESTION = /\?|\bno[-\s]?go\b|^go\W+(live|criteria|checklist)\b/i
const NO_GO = /^(no[-\s]?go|not[-\s]go|(on[-\s])?hold|paused?|stop)\b/i

/** What a heading decides: 'go', 'hold' or null. Notion and phones type several kinds of dash. */
function verdict(title) {
  const plain = title.replace(/[\u2010-\u2015\u2212]/g, '-').trim()
  if (NO_GO.test(plain)) return 'hold'
  return GO.test(plain) && !QUESTION.test(plain) ? 'go' : null
}

/**
 * Ticks per section, and whether invites are clear.
 *
 * The first top-level heading that says go or hold is the founders' decision, whatever is ticked
 * below it. `remaining` then counts the open boxes under it, and `goTotal` all the boxes under a Go.
 *
 * Without a decision, clear needs exactly one heading starting with "Before inviting", boxes under
 * it, and a tick in every box from the top of the page to the end of that part. Anything else holds.
 *
 * Smaller headings inside a part count as part of it.
 */
export function launchState(sections) {
  const counted = sections.map((section) => {
    const checks = section.groups.flatMap((group) => group.checks)
    return { ...section, done: checks.filter((c) => c.done).length, total: checks.length }
  })
  const listed = counted.filter((section) => section.total > 0)
  const endOf = (start) => {
    const next = counted.findIndex((s, i) => i > start && s.rank <= counted[start].rank)
    return next < 0 ? counted.length : next
  }
  const openIn = (part) => part.reduce((sum, section) => sum + section.total - section.done, 0)

  const top = Math.max(2, Math.min(...counted.map((section) => section.rank)))
  const decision = counted.findIndex(({ title, rank }) => rank <= top && verdict(title))
  if (decision >= 0) {
    const { title } = counted[decision]
    const decided = verdict(title)
    const part = counted.slice(decision, endOf(decision))
    return {
      sections: listed,
      found: true,
      decided,
      decisionTitle: title,
      remaining: openIn(part),
      goTotal: decided === 'go' ? part.reduce((sum, section) => sum + section.total, 0) : 0,
      clear: decided === 'go',
    }
  }

  const gates = counted.filter((section) => /^before inviting\b/i.test(section.title))
  const found = gates.length === 1
  const start = counted.indexOf(gates[0])
  const end = found ? endOf(start) : 0
  const remaining = openIn(counted.slice(0, end))
  return {
    sections: listed,
    found,
    decided: null,
    decisionTitle: '',
    remaining,
    goTotal: 0,
    clear:
      found && remaining === 0 && counted.slice(start, end).some((section) => section.total > 0),
  }
}

const PRIORITY = /^P\d$/
export function openIssue(issue) {
  const { labels } = issue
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

/** Open issues, most urgent first. */
export const openIssues = (list) =>
  list
    .map(openIssue)
    .sort((a, b) => (a.priority || 'P9').localeCompare(b.priority || 'P9') || b.number - a.number)

/** The priorities to pick from. An empty value means all of them. */
export const PRIORITIES = [
  ['', 'All'],
  ...['P0', 'P1', 'P2', 'P3'].map((priority) => [priority, priority]),
  ['none', 'No priority'],
]

/** Issues matching every choice made. An empty choice matches all. */
export function filterIssues(issues, { query = '', area = '', priority = '' }) {
  const wanted = query.toLowerCase().trim().replace(/^#/, '')
  return issues.filter(
    (issue) =>
      (!area || issue.area === area) &&
      (!priority || (issue.priority || 'none') === priority) &&
      `${issue.number} ${issue.title}`.toLowerCase().includes(wanted)
  )
}

/** Issues that need one of the founders. */
export const waitingOnFounder = (issues) => issues.filter((issue) => issue.review || issue.greg)

/** The counts next to the decision, from the lists GitHub sent. */
export function workSummary(workData) {
  const issues = openIssues(workData.issues.items)
  return {
    openIssues: issues.length,
    urgentIssues: issues.filter(({ priority }) => priority === 'P0' || priority === 'P1').length,
    openPrs: workData.open.items.length,
    mergedPrs: workData.merged.items.length,
    waitingOnFounder: waitingOnFounder(issues).length,
  }
}
