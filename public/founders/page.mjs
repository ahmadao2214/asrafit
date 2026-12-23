/* oxlint-disable unicorn/prefer-add-event-listener -- every element is built fresh and gets one handler */
// The private founder page (docs/FOUNDER_PAGE.md). It holds no data of its own: everything comes
// from Convex after a founder signs in, and nothing is stored in the browser.
import {
  FUNNEL,
  PRIORITIES,
  WEEKS,
  audience,
  byPerson,
  dayLabel,
  dayOf,
  filterIssues,
  finishesIn,
  lastDays,
  launchState,
  openIssues,
  personName,
  plural,
  reports,
  timeOf,
  trainingNote,
  usageIn,
  usedApp,
  usedFeature,
  waitingOnFounder,
  workSummary,
} from './view.mjs'

// Public values, the same ones the app ships with. A test keeps them equal to eas.json.
export const CLERK_KEY = 'pk_live_Y2xlcmsuYXNyYWZpdC5hcHAk'
export const DATA_URL = 'https://fleet-mallard-22.convex.site/founders'
const CLERK_SCRIPT = 'https://clerk.asrafit.app/npm/@clerk/clerk-js@5/dist/clerk.browser.js'
const CONVEX_TABLE = 'https://dashboard.convex.dev/d/fleet-mallard-22/data?table='
const REPO = 'ahmadao2214/asrafit'

const $ = (id) => document.getElementById(id)
const esc = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )
const icon = (name) => `<svg class="i" aria-hidden="true"><use href="#${name}"/></svg>`
const link = (href, text) =>
  `<a href="${esc(href)}" target="_blank" rel="noreferrer">${esc(text)}</a>`
const element = (tag, className, html) => {
  const node = document.createElement(tag)
  node.className = className
  node.innerHTML = html
  return node
}

// ── Signing in ───────────────────────────────────────────────────────────────

/** Names leave the screen after this long without a tap, a key or a scroll. */
const AWAY_MS = 15 * 60_000

let clerk
let data
let lastUsed = 0

function gate(html) {
  $('page').hidden = true
  $('page').replaceChildren()
  data = undefined
  $('gate').hidden = false
  $('gate').innerHTML = `<h1>AsraFit founders</h1>${html}`
}

function gateWithRetry(message) {
  gate(`<p>${message}</p><button class="btn" id="retry">Try again</button>`)
  $('retry').onclick = () => (clerk?.loaded ? load() : start())
}

const signOut = () => clerk.signOut({ redirectUrl: '/founders' })

function closeIfAway() {
  if (!data || Date.now() - lastUsed < AWAY_MS) return
  loading++
  gate('<p>Closed while you were away.</p><button class="btn" id="open">Open again</button>')
  $('open').onclick = () => load()
}

function loadScript() {
  if (window.Clerk) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = CLERK_SCRIPT
    script.crossOrigin = 'anonymous'
    script.dataset.clerkPublishableKey = CLERK_KEY
    script.onload = resolve
    script.onerror = () => {
      script.remove()
      reject(new Error('Clerk did not load'))
    }
    document.head.append(script)
  })
}

async function start() {
  gate('<p class="dim">Loading…</p>')
  try {
    await loadScript()
    clerk = window.Clerk
    await clerk.load()
  } catch {
    return gateWithRetry('Sign-in didn’t load. Check your connection.')
  }
  let session = clerk.session?.id
  clerk.addListener(({ session: next }) => {
    if (next?.id === session) return
    session = next?.id
    // Names go before anything else happens: the next person may not be a founder
    Object.assign(view, START)
    gate('<p class="dim">Loading…</p>')
    load()
  })
  await load()
}

function showSignIn() {
  gate('<p class="dim">Use your AsraFit account.</p><div id="sign-in"></div>')
  clerk.mountSignIn($('sign-in'), {
    routing: 'hash',
    withSignUp: false,
    forceRedirectUrl: '/founders',
  })
}

/** Our server refused the token though Clerk still has a session: start a new one. */
function showSignInAgain() {
  gate('<p>Your sign-in has expired.</p><button class="btn" id="out">Sign in again</button>')
  $('out').onclick = signOut
}

function showDenied() {
  gate(
    '<p>This page is for the founders. Your account can’t open it.</p><button class="btn" id="out">Use another account</button>'
  )
  $('out').onclick = signOut
}

/** The extra step: a fresh code to the account's email, on top of being signed in. */
function showCode() {
  gate(
    '<p>To open athlete names, confirm it’s you.</p><button class="btn" id="send">Email me a code</button><p class="bad" id="problem" role="alert"></p>'
  )
  $('send').onclick = async () => {
    $('send').disabled = true
    $('problem').textContent = ''
    try {
      const check = await clerk.session.startVerification({ level: 'first_factor' })
      const email = check.supportedFirstFactors?.find((f) => f.strategy === 'email_code')
      if (!email) throw new Error('no email code')
      await clerk.session.prepareFirstFactorVerification({
        strategy: 'email_code',
        emailAddressId: email.emailAddressId,
      })
      askForCode(email.safeIdentifier)
    } catch {
      $('problem').textContent = 'The code didn’t send. Try again.'
      $('send').disabled = false
    }
  }
}

function askForCode(address) {
  gate(
    `<form id="code-form"><label for="code">Code sent to ${esc(address ?? 'your email')}</label><input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required><button class="btn">Open the page</button><p class="bad" id="problem" role="alert"></p></form><button id="resend">Send a new code</button>`
  )
  $('code').focus()
  $('resend').onclick = showCode
  $('code-form').onsubmit = async (event) => {
    event.preventDefault()
    const button = $('code-form').querySelector('button')
    button.disabled = true
    try {
      const check = await clerk.session.attemptFirstFactorVerification({
        strategy: 'email_code',
        code: $('code').value.trim(),
      })
      if (check.status !== 'complete') throw new Error(check.status)
    } catch {
      $('problem').textContent = 'That code didn’t work. Check it, or send a new one.'
      button.disabled = false
      return
    }
    await load({ freshToken: true })
  }
}

// ── Loading ──────────────────────────────────────────────────────────────────

let loading = 0

async function load({ freshToken = false } = {}) {
  const turn = ++loading
  if (!clerk.session) return showSignIn()
  const again = $('refresh')
  if (data) again?.setAttribute('aria-busy', 'true')
  else gate('<p class="dim">Loading…</p>')

  let response
  let body
  try {
    const token = await clerk.session.getToken({ skipCache: freshToken })
    response = await fetch(DATA_URL, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      credentials: 'omit',
    })
    body = await response.json()
  } catch {
    response = null
  }
  if (turn !== loading) return
  // Clerk's form sends anyone with a session back here, which would loop
  if (response?.status === 401) return clerk.session ? showSignInAgain() : showSignIn()
  if (body?.error === 'not_founder') return showDenied()
  if (body?.error === 'needs_code') return showCode()
  if (!response?.ok) {
    // Only a lost connection keeps what's there. A refusal from the server closes the page
    if (!data || response) return gateWithRetry('The page didn’t load.')
    again?.setAttribute('aria-busy', 'false')
    $('stamp').textContent = `Refresh failed. From ${timeOf(data.at)}`
    return
  }
  data = body
  lastUsed = Date.now()
  render()
}

// ── The page ─────────────────────────────────────────────────────────────────

const TABS = ['Go/no-go', 'Overview', 'Usage']
const FEATURES = [
  ['Today', 'today'],
  ['Program', 'program'],
  ['History', 'history'],
  ['Profile', 'profile'],
  ['Settings', 'settings'],
  ['Training info', 'science'],
  ['Opened a workout', 'opened'],
  ['Started a workout', 'started'],
  ['Paused a workout', 'paused'],
  ['Finished a workout', 'finished'],
  ['Left a workout', 'left'],
]
const START = { tab: 0, range: 7, day: '', withOurs: false, query: '', area: '', priority: '' }
const view = { ...START }

const UNKNOWN = {
  not_connected: 'Not connected yet',
  failed: 'Couldn’t check just now',
}

const SHELL = `
<div class="bar-row"><strong>AsraFit founders</strong><button class="refresh" id="refresh">${icon('again')}<span class="hide">Refresh.</span><span id="stamp" aria-live="polite"></span></button></div>
<nav role="tablist" aria-label="Pages"></nav>
<label class="toggle" id="ours" hidden><input type="checkbox">Include founder and test accounts</label>
<div role="tabpanel" id="p0" aria-labelledby="t0"><div id="launch-section"></div><div id="work-section"></div></div>
<div role="tabpanel" id="p1" aria-labelledby="t1">
<section><div class="tiles" id="tiles"></div>
<div class="panel" id="critical" hidden><b>Any one of these is critical, even before it’s confirmed:</b><ul><li>An athlete may be hurt, or an exercise looks unsafe</li><li>A saved workout disappears</li><li>Someone sees another athlete’s account</li><li>People can’t sign in</li></ul></div></section>
<section><div class="bar-row"><h2>Who used the app and trained</h2><div class="seg" data-seg></div></div><div class="dim" id="range"></div><div class="metrics" id="metrics"></div><div class="plot" id="active"></div></section>
<section><h2>From setup to a first workout</h2><div id="funnel"></div></section>
</div>
<div role="tabpanel" id="p2" aria-labelledby="t2">
<section><div class="bar-row"><h2>What people used</h2><div class="seg" data-seg></div></div><div class="bar-row"><select id="day" aria-label="Day"></select><span class="dim">People · times</span></div><div id="features"></div></section>
<section><h2>Workouts finished</h2><div class="plot" id="volume"></div></section>
<section><h2>Finished in both weeks</h2><div id="weeks"></div></section>
<section><h2>Waitlist</h2><div id="waitlist"></div></section>
</div>
<button class="refresh" id="leave">Sign out</button>`

function render() {
  if ($('page').hidden || !$('refresh')) {
    $('page').innerHTML = SHELL
    $('refresh').onclick = () => load()
    $('leave').onclick = signOut
    const nav = $('page').querySelector('nav')
    TABS.forEach((title, i) => {
      const tab = element('button', '', title)
      tab.id = `t${i}`
      tab.setAttribute('role', 'tab')
      tab.setAttribute('aria-controls', `p${i}`)
      tab.onclick = () => showTab(i)
      nav.append(tab)
    })
    nav.onkeydown = (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
      if (!step) return
      showTab((view.tab + step + TABS.length) % TABS.length)
      $(`t${view.tab}`).focus()
    }
    $('ours').firstChild.onchange = (event) => {
      view.withOurs = event.target.checked
      draw()
      renderTiles()
    }
    $('day').onchange = (event) => {
      view.day = event.target.value
      draw()
    }
    $('gate').hidden = true
    $('gate').replaceChildren()
    $('page').hidden = false
  }
  $('refresh').setAttribute('aria-busy', 'false')
  $('stamp').textContent = `Updated ${timeOf(data.at)}`
  $('ours').firstChild.checked = view.withOurs
  renderLaunch()
  renderTiles()
  renderWork()
  draw()
  showTab(view.tab)
}

function showTab(index) {
  closeList()
  view.tab = index
  // Go/no-go counts no people
  $('ours').hidden = index === 0 || !data.people.some((entry) => entry.ours)
  TABS.forEach((_, i) => {
    $(`p${i}`).hidden = i !== index
    $(`t${i}`).setAttribute('aria-selected', i === index)
    $(`t${i}`).tabIndex = i === index ? 0 : -1
  })
}

// The list of people behind a number. One is open at a time.
let list
let opener

function closeList() {
  list?.remove()
  opener?.setAttribute('aria-expanded', 'false')
  list = opener = undefined
}

/** `rows` are { title, note, ours }; `more` is an optional { href, text } link. */
function openList(button, title, rows, { after = button, more } = {}) {
  const wasOpen = opener === button
  closeList()
  if (wasOpen) return
  opener = button
  button.setAttribute('aria-expanded', 'true')
  list = element(
    'div',
    'people',
    `<header><b>${esc(title)}</b><button aria-label="Close list">${icon('x')}</button></header><ol tabindex="0" aria-label="${esc(title)}">${
      rows
        .map(
          (row) =>
            `<li><b>${esc(row.title)}</b>${row.ours ? '<span class="tag">Ours</span>' : ''}<div class="dim">${esc(row.note)}</div></li>`
        )
        .join('') || '<li class="dim">Nobody</li>'
    }</ol>${more ? `<div class="more">${link(more.href, more.text)}</div>` : ''}`
  )
  list.querySelector('button').onclick = () => {
    const back = opener
    closeList()
    back.focus()
  }
  after.after(list)
}

const person = (id) => data.people.find((entry) => entry.id === id)
const personRow = (id, note) => {
  const who = person(id)
  return { title: who ? personName(who) : 'Deleted account', note, ours: who?.ours }
}
const when = (at) => `${dayLabel(dayOf(at))}, ${timeOf(at)}`
const peopleTitle = (rows, what) => `${plural(rows.length, 'person', 'people')} ${what}`

// Notion and GitHub each fill their own part, so one failing never hides the other

/** GitHub's counts in one line. A plus marks a list that goes on past what we read. */
function workLine() {
  if (data.work?.status !== 'ok') return ''
  const { issues, open, merged } = data.work.data
  const counts = workSummary(data.work.data)
  const some = (count, { more }) => `${count}${more ? '+' : ''}`
  const noun = (count, { more }, word) => (count === 1 && !more ? word : `${word}s`)
  return `<div class="dim" id="work-line">${some(counts.openIssues, issues)} open ${noun(counts.openIssues, issues, 'issue')} (${some(counts.urgentIssues, issues)} P0/P1) · ${some(counts.openPrs, open)} active ${noun(counts.openPrs, open, 'PR')} · ${some(counts.mergedPrs, merged)} merged in 7d</div>`
}

function renderLaunch() {
  const { launch } = data
  const host = $('launch-section')
  if (launch.status !== 'ok') {
    host.innerHTML = `<section><h1>Hold</h1><p>The Notion checklist isn’t showing. ${UNKNOWN[launch.status]}.</p></section>`
    return
  }
  const { sections, clear, found, decided, decisionTitle, remaining, goTotal } = launchState(
    launch.data.sections
  )
  const hold = decided === 'hold'
  // Ticking boxes doesn't lift a hold, so the link doesn't suggest it
  const notion = link(launch.data.url, hold ? 'Open in Notion' : 'Tick boxes in Notion')
  const progress = remaining
    ? `${plural(remaining, 'launch step')} left`
    : goTotal
      ? 'Every launch step is ticked'
      : 'Decision recorded in Notion'
  const card = hold
    ? `<section class="decided hold">${icon('alert')}<div><h1>${esc(decisionTitle)}</h1><div>Invites are paused until the decision changes in Notion</div>${notion}</div></section>`
    : decided === 'go'
      ? `<section class="decided">${icon('met')}<div><h1>${esc(decisionTitle)}</h1><div>${progress}</div>${workLine()}${notion}</div></section>`
      : `<section><div class="bar-row"><div><h1>${clear ? 'Every box is ticked' : 'Hold'}</h1><div class="dim">${clear ? 'You can both decide on invites' : found ? 'No invites until every box before inviting is ticked' : 'The checklist needs one heading that starts with “Before inviting”'}</div></div>${notion}</div></section>`
  host.innerHTML =
    card +
    sections
      .map(
        (section) =>
          `<section><div class="bar-row"><h2>${esc(section.title)}</h2><span class="dim">${section.done} of ${section.total} ticked</span></div>${section.groups
            .map(
              (group) =>
                (group.title ? `<h3>${esc(group.title)}</h3>` : '') +
                group.checks
                  .map(
                    (check) =>
                      `<div class="check ${check.done ? 'met' : 'none'}${check.parent ? ' parent' : ''}">${icon(check.done ? 'met' : 'none')}<div>${check.parent ? `<b>${esc(check.text)}</b>` : esc(check.text)}<span class="hide">${check.done ? ', ticked' : ', not ticked'}</span></div></div>`
                  )
                  .join('')
            )
            .join('')}</section>`
      )
      .join('')
}

function renderTiles() {
  const open = reports(data, view)
  const fresh = open.filter((bug) => bug.isNew)
  const day = 86_400_000
  const late = data.help.filter((request) => data.at - request.at > day).length
  const { errors } = data
  const tile = (name, title, value, note, hot) => {
    const node = element(
      'button',
      `tile${hot ? ' hot' : ''}`,
      `<span class="top">${icon(name)}${title}</span><strong>${value}</strong><span class="dim">${note}</span>`
    )
    node.setAttribute('aria-expanded', 'false')
    return node
  }
  const critical = tile('alert', 'Critical incidents', 'Not tracked yet', 'What counts?', true)
  critical.onclick = () => {
    $('critical').hidden = !$('critical').hidden
    critical.setAttribute('aria-expanded', !$('critical').hidden)
  }
  const bugs = tile(
    'bug',
    'Bug reports',
    `${fresh.length} new`,
    `${open.length - fresh.length} already reviewed`,
    fresh.length > 0
  )
  const severity = { blocking: 'Blocks them', annoying: 'Annoying', minor: 'Minor' }
  const platform = { ios: 'iPhone or iPad', android: 'Android', web: 'Web' }
  bugs.onclick = () =>
    openList(
      bugs,
      plural(open.length, 'open bug report'),
      open.map((bug) => {
        const note = `${bug.isNew ? 'New' : 'Reviewed'} · ${severity[bug.severity]} · ${platform[bug.platform]} · ${when(bug.at)}`
        return bug.userId ? personRow(bug.userId, note) : { title: 'Signed out', note }
      }),
      { after: $('tiles'), more: { href: `${CONVEX_TABLE}bug_reports`, text: 'Read the reports' } }
    )
  const help = tile(
    'mail',
    'Help requests',
    `${data.help.length} open`,
    late ? `${late} sent over a day ago` : 'None over a day old',
    late > 0
  )
  const topic = { support: 'Help', privacy: 'Privacy', delete_account: 'Delete account' }
  help.onclick = () =>
    openList(
      help,
      plural(data.help.length, 'open help request'),
      data.help.map((request) => ({ title: topic[request.topic], note: when(request.at) })),
      {
        after: $('tiles'),
        more: { href: `${CONVEX_TABLE}contact_requests`, text: 'Read the requests' },
      }
    )
  const known = errors.status === 'ok'
  const crash = element(
    'a',
    `tile${known && errors.data.count ? ' hot' : ''}`,
    `<span class="top">${icon('crash')}App errors</span><strong>${known ? `${errors.data.count}${errors.data.more ? '+' : ''} open` : 'Unknown'}</strong><span class="dim">${known ? 'Last 24 hours' : UNKNOWN[errors.status]}</span>`
  )
  crash.href = 'https://asrafit.sentry.io/issues/'
  crash.target = '_blank'
  crash.rel = 'noreferrer'
  $('critical').hidden = true
  $('tiles').replaceChildren(critical, bugs, help, crash)
}

function draw() {
  // The buttons are rebuilt, so the one in use gets its focus back
  const inUse = document.activeElement?.dataset.key
  closeList()
  const people = audience(data, view)
  const days = lastDays(data.at, view.range)
  if (view.day && !days.some((day) => day.iso === view.day)) view.day = ''
  const span = days.map((day) => day.iso)
  const chosen = view.day ? [view.day] : span
  const label = view.day ? dayLabel(view.day) : `${days[0].label} to ${days.at(-1).label}`

  $('page')
    .querySelectorAll('[data-seg]')
    .forEach((seg) => {
      seg.replaceChildren(
        ...[7, 28].map((range) => {
          const button = element('button', '', `${range} days`)
          button.dataset.key = `${seg.closest('[role=tabpanel]').id}-${range}`
          button.setAttribute('aria-pressed', range === view.range)
          button.onclick = () => {
            view.range = range
            view.day = ''
            draw()
          }
          return button
        })
      )
    })
  $('range').textContent = label
  $('day').innerHTML =
    `<option value="">${view.range} days</option>` +
    days
      .toReversed()
      .map((day) => `<option value="${day.iso}">${day.weekday}, ${day.label}</option>`)
      .join('')
  $('day').value = view.day

  const usage = usageIn(data, people, chosen)
  const finishes = finishesIn(people, chosen)
  const finishers = byPerson(finishes)
  const used = usage && usedApp(usage, finishes)

  const metric = (swatch, value, text) => {
    const node = element(
      'button',
      'metric',
      `<b>${value}</b><span><i class="sw ${swatch}"></i>${text}</span>`
    )
    node.setAttribute('aria-expanded', 'false')
    return node
  }
  const usedButton = metric('', used ? used.length : 'Unknown', 'Used the app')
  usedButton.disabled = !used
  usedButton.onclick = () =>
    openList(
      usedButton,
      peopleTitle(used, 'used the app'),
      used.map((row) => personRow(row.id, `Last seen ${when(row.at)}`)),
      { after: $('metrics') }
    )
  const finishedRows = (rows) =>
    rows.map((row) => personRow(row.id, `${plural(row.count, 'workout')} · latest ${when(row.at)}`))
  const finishedButton = metric('t', finishers.length, 'Finished a workout')
  finishedButton.onclick = () =>
    openList(
      finishedButton,
      peopleTitle(finishers, 'finished a workout'),
      finishedRows(finishers),
      {
        after: $('metrics'),
      }
    )
  $('metrics').replaceChildren(usedButton, finishedButton)

  const perDay = days.map((day) => {
    const dayFinishes = finishesIn(people, [day.iso])
    const dayUsage = usageIn(data, people, [day.iso])
    return {
      ...day,
      used: dayUsage ? usedApp(dayUsage, dayFinishes).length : null,
      finishers: byPerson(dayFinishes).length,
      workouts: dayFinishes.length,
    }
  })
  plot(
    'active',
    perDay,
    (day) => [day.used ?? 0, day.finishers],
    (day) =>
      `${day.label}: ${day.used === null ? 'app use unknown' : `${day.used} used the app`}, ${day.finishers} finished a workout`,
    (day, training) =>
      (training || usedButton.disabled ? $('metrics').lastChild : $('metrics').firstChild).click()
  )
  plot(
    'volume',
    perDay,
    (day) => [null, day.workouts],
    (day) => `${day.label}: ${plural(day.workouts, 'workout')} finished`,
    (day) => {
      const rows = byPerson(finishesIn(audience(data, view), [day.iso]))
      openList(
        keyed(`volume-${day.iso}`),
        `${day.label} · ${plural(day.workouts, 'workout')}`,
        finishedRows(rows),
        { after: $('volume') }
      )
    }
  )

  $('features').replaceChildren(
    ...FEATURES.map(([title, key]) => {
      const rows = key === 'finished' ? finishers : usage && usedFeature(usage, key)
      const times = rows?.reduce((sum, row) => sum + row.count, 0)
      const node = element(
        'button',
        'act',
        `<span>${title}</span><span>${rows ? `<b>${rows.length}</b> <span class="dim">· ${times}</span>` : '<span class="dim">Unknown</span>'}</span>${icon('go')}`
      )
      node.disabled = !rows
      node.setAttribute('aria-expanded', 'false')
      node.onclick = () =>
        openList(
          node,
          `${title} · ${plural(rows.length, 'person', 'people')}`,
          rows.map((row) =>
            // PostHog rows cover a day, so only the date is certain for one screen
            personRow(row.id, `${plural(row.count, 'time')} · latest ${dayLabel(dayOf(row.at))}`)
          )
        )
      return node
    })
  )
  bars('funnel', people, FUNNEL)
  bars('weeks', people, WEEKS)
  const signups = data.waitlist.filter((entry) => view.withOurs || !entry.ours)
  $('waitlist').replaceChildren(
    ...['Athletes', 'Parents'].map((title) => {
      const rows = signups.filter((entry) => (entry.role === 'parent') === (title === 'Parents'))
      const node = element(
        'button',
        'act',
        `<span>${title}</span><b>${rows.length}</b>${icon('go')}`
      )
      node.setAttribute('aria-expanded', 'false')
      node.onclick = () =>
        openList(
          node,
          `Waitlist · ${title.toLowerCase()}`,
          rows.map((entry) => ({
            title: entry.email,
            note: [
              `Joined ${dayLabel(dayOf(entry.at))}`,
              entry.role === 'athlete_14_17' && 'Age 14 to 17',
              entry.parentEmail && `Parent: ${entry.parentEmail}`,
            ]
              .filter(Boolean)
              .join(' · '),
            ours: entry.ours,
          }))
        )
      return node
    })
  )
  if (inUse) keyed(inUse)?.focus({ preventScroll: true })
}

const keyed = (key) => $('page').querySelector(`[data-key="${key}"]`)

function bars(id, people, steps) {
  $(id).replaceChildren(
    ...steps.map(([title, test, trained]) => {
      const matched = people.filter(test)
      const share = people.length ? (matched.length / people.length) * 100 : 0
      const node = element(
        'button',
        'act fun',
        `<span>${title}</span><span class="track"><i class="${trained ? 't' : ''}"></i></span><b>${matched.length}</b>${icon('go')}`
      )
      node.querySelector('.track i').style.width = `${share}%`
      node.setAttribute('aria-expanded', 'false')
      node.onclick = () =>
        openList(
          node,
          `${title} · ${plural(matched.length, 'person', 'people')}`,
          matched
            .toSorted((a, b) => b.createdAt - a.createdAt)
            .map((entry) => personRow(entry.id, trainingNote(entry)))
        )
      return node
    })
  )
}

/**
 * Up to two bars a day: use, then training. A null value leaves its bar out. `onPick` hears which
 * day was picked, and whether it was on the training bar.
 */
function plot(id, days, values, describe, onPick) {
  const top = Math.max(3, Math.ceil(Math.max(...days.flatMap(values)) / 3) * 3)
  const chart = $(id)
  chart.replaceChildren(
    ...[1, 2, 3].map((step) => {
      const line = element('div', 'grid', `<span>${(top / 3) * step}</span>`)
      line.style.bottom = `${(step / 3) * 100}%`
      return line
    }),
    ...days.map((day, index) => {
      const button = element('button', 'col', '')
      button.dataset.key = `${id}-${day.iso}`
      button.title = describe(day)
      button.setAttribute('aria-label', describe(day))
      button.setAttribute('aria-pressed', day.iso === view.day)
      values(day).forEach((value, series) => {
        if (value === null) return
        const bar = element('i', series ? 't' : '', '')
        bar.style.height = `${(value / top) * 100}%`
        button.append(bar)
      })
      button.append(
        element('em', '', days.length === 7 ? day.weekday : index % 7 === 3 ? day.label : '')
      )
      button.onclick = (event) => {
        const training = event.target.classList.contains('t')
        const picked = view.day !== day.iso
        view.day = picked ? day.iso : ''
        draw()
        if (picked) onPick(day, training)
      }
      return button
    })
  )
}

// ── Work, from GitHub ────────────────────────────────────────────────────────

function renderWork() {
  const host = $('work-section')
  // A backend older than this page sends none
  const work = data.work ?? { status: 'failed' }
  if (work.status !== 'ok') {
    host.innerHTML = `<section><h2>Issues and pull requests</h2><p>The work in progress isn’t showing. ${UNKNOWN[work.status]}.</p></section>`
    return
  }
  const { open, merged } = work.data
  const issues = openIssues(work.data.issues.items)
  const line = (item, note) =>
    `<div class="line"><span>${link(`https://github.com/${REPO}/issues/${item.number}`, item.title)}${item.priority ? ` <span class="tag">${esc(item.priority)}</span>` : ''}</span><span class="dim">${esc(note)}</span></div>`
  const section = (title, { more }, lines) =>
    `<section><div class="bar-row"><h2>${title}</h2><span class="dim">${lines.length || more ? `${lines.length}${more ? '+' : ''}` : ''}</span></div><div class="scroll">${lines.join('')}</div>${more ? '<p class="dim">GitHub has more than this page reads.</p>' : lines.length ? '' : '<p class="dim">Nothing right now</p>'}</section>`
  host.innerHTML = `
${section(
  'Waiting on a founder',
  work.data.issues,
  waitingOnFounder(issues).map((issue) => line(issue, issue.greg ? 'Greg' : ''))
)}
${section(
  'In progress',
  open,
  open.items.map((pull) => line(pull, pull.draft ? 'Draft' : 'In review'))
)}
${section(
  'Finished in the last 7 days',
  merged,
  merged.items.map((pull) => line(pull, dayLabel(dayOf(pull.at))))
)}
<section><h2>Open issues</h2><div class="filter"><input type="search" id="search" placeholder="Search title or number" aria-label="Search issues"><label>Area<select id="area"><option value="">All</option></select></label><label>Priority<select id="priority"></select></label></div><div class="dim" id="count" aria-live="polite"></div><div id="results"></div></section>`
  // A chosen area stays on the list even when a refresh brings no issues in it
  const areas = new Set([...issues.map((issue) => issue.area), view.area].filter(Boolean))
  for (const area of [...areas].sort()) $('area').add(new Option(area, area))
  for (const [value, title] of PRIORITIES) $('priority').add(new Option(title, value))
  // Refresh builds this part again, so the choices come back from `view`
  $('search').value = view.query
  $('area').value = view.area
  $('priority').value = view.priority
  const filter = () => {
    view.query = $('search').value
    view.area = $('area').value
    view.priority = $('priority').value
    const found = filterIssues(issues, view)
    const total = `${issues.length}${work.data.issues.more ? '+' : ''}`
    $('count').textContent =
      found.length === issues.length ? `${total} open` : `${found.length} of ${total}`
    $('results').innerHTML = found
      .map(
        (issue) =>
          `<a class="issue" href="https://github.com/${REPO}/issues/${issue.number}" target="_blank" rel="noreferrer"><i class="${issue.priority}">${issue.priority || '–'}</i><span>${esc(issue.title)} <small>#${issue.number} · ${esc(issue.area)}</small></span></a>`
      )
      .join('')
  }
  $('search').oninput = $('area').onchange = $('priority').onchange = filter
  filter()
}

for (const use of ['pointerdown', 'keydown', 'scroll'])
  window.addEventListener(
    use,
    () => {
      closeIfAway()
      lastUsed = Date.now()
    },
    { capture: true, passive: true }
  )
document.addEventListener('visibilitychange', closeIfAway)
setInterval(closeIfAway, 30_000)

// The Back button can bring a page back as it was, names included
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload()
})

start()
