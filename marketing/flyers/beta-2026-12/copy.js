// Print uses ?body=1|2|3. Both formats accept ?age=1|2|3 and ?free=0.
const params = new URLSearchParams(location.search)

const bodies = {
  1: 'Got a season opener? Add the date and pick your training days. AsraFit puts your workouts on the calendar.',
  2: 'Tap an exercise for a form demo and coaching cues. Log your sets and look back at what you lifted last time.',
  3: 'Start with basic lifts and work toward the moves you use in your sport, like the jump behind a volleyball spike.',
}

const ages = {
  1: ['Ages 14 and up', 'Adults welcome.'],
  2: ['Ages 14+, adults too', '<span class="groups"><i>14–17</i><i>18–35</i><i>36+</i></span>'],
  3: ['Adults and teens 14+', ''],
}

const body = bodies[params.get('body')] ?? bodies[3]
const [ageHead, ageSub] = ages[params.get('age')] ?? ages[1]
const lede = document.querySelector('[data-copy="lede"]')
if (lede) lede.textContent = body
document.querySelector('[data-copy="age-head"]').textContent = ageHead
document.querySelector('[data-copy="age-sub"]').innerHTML = ageSub
if (params.get('free') === '0') document.body.classList.add('no-free')
