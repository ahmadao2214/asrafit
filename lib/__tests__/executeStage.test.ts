import { nextExecuteStage, type ExecuteEvent, type ExecuteStage } from '../executeStage'

const STAGES: ExecuteStage[] = ['lift', 'queue', 'edit', 'info', 'askPause', 'leaving']
const EVENTS: ExecuteEvent[] = [
  'openQueue',
  'openEdit',
  'openInfo',
  'askPause',
  'close',
  'leave',
  'stay',
]

describe('nextExecuteStage', () => {
  it('takes only these steps; every other event changes nothing', () => {
    const steps = STAGES.flatMap((stage) =>
      EVENTS.map((event) => [stage, event, nextExecuteStage(stage, event)])
        .filter(([from, , to]) => from !== to)
        .map(([from, by, to]) => `${from} -${by}-> ${to}`)
    )
    expect(steps).toEqual([
      'lift -openQueue-> queue',
      'lift -openEdit-> edit',
      'lift -openInfo-> info',
      'lift -askPause-> askPause',
      'lift -leave-> leaving',
      'queue -openEdit-> edit',
      'queue -close-> lift',
      'edit -close-> queue',
      'info -close-> lift',
      'askPause -close-> lift',
      'askPause -leave-> leaving',
      'leaving -stay-> lift',
    ])
  })
})
