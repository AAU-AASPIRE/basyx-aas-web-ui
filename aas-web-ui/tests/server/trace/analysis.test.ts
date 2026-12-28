import type { Point } from '../../../server/trace/analysis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { analyseBatch, analyseTask, attachDeviceCalls, criticalPath, mergeSpans, parsePoints, shortName, toSpans } from '../../../server/trace/analysis'
import { createTraceServer, fluxString, fluxTime } from '../../../server/trace/server'

const T0 = Date.parse('2026-12-11T10:00:00Z')
const U1 = 'urn:uuid:u1', U2 = 'urn:uuid:u2', MODULE = 'https://smartproductionlab.aau.dk/aas/filling#module'
const run = { process: 'urn:process', run: 'r1', task_kind: 'production', controller: 'bt', batch: 'B1' }
let ids = 0

/** The points the controller writes for a span: start and end merged, as InfluxDB stores them. */
function span (measurement: string, tags: Record<string, string>, start: number, end: number, fields: Record<string, string | number | boolean>, parent?: string): Point & { id: string } {
  const id = `s${++ids}`
  return { id, measurement, time: T0 + start, tags: { ...run, ...tags }, fields: { span_id: id, ...(parent ? { parent_id: parent } : {}), end_ns: (T0 + end) * 1e6, duration_ms: end - start, ...fields } }
}

/** A unit: Occupying (with the wait), Filling (invoke), Releasing; the times in ms from T0. */
function unit (task: string, start: number, wait: number, holder?: string) {
  const t = span('exec_task', { task }, start, start + wait + 3000, { status: 'succeeded' })
  const occupy = span('exec_node', { task, node: 'occupy', capability: 'Occupying', resource: MODULE }, start + 100, start + 100 + wait + 400, { status: 'succeeded', outcome: 'done' }, t.id)
  const waited = wait > 0
    ? [span('exec_step', { task, node: 'occupy', phase: 'cond-wait' }, start + 100, start + 100 + wait, {}, occupy.id),
        span('exec_check', { task, node: 'occupy', check: 'Pre' }, start + 100, start + 100 + wait, { result: true, polls: 58, query: 'ASK {}', evidence: JSON.stringify([{ subject: MODULE, property: 'https://smartproductionlab.aau.dk/dmp/state#OccupiedBy', value: holder, writer: 'bt:occupy', time: '2026-12-11T10:00:00Z' }]) }, occupy.id)]
    : []
  const fill = span('exec_node', { task, node: 'fill', capability: 'Filling', resource: MODULE }, start + wait + 600, start + wait + 2600, { status: 'succeeded' }, t.id)
  const points: Point[] = [t, occupy, ...waited,
    span('exec_step', { task, node: 'occupy', phase: 'invoke' }, start + 100 + wait, start + 100 + wait + 300, { invocation: 'urn:inv' }, occupy.id),
    fill,
    span('exec_step', { task, node: 'fill', phase: 'pre' }, start + wait + 600, start + wait + 650, {}, fill.id),
    span('exec_step', { task, node: 'fill', phase: 'invoke' }, start + wait + 650, start + wait + 2400, {}, fill.id),
    span('exec_step', { task, node: 'fill', phase: 'await' }, start + wait + 2400, start + wait + 2600, {}, fill.id)]
  return points
}

/** Annotated CSV as InfluxDB answers: a table per series and field, each with its datatype row and header. */
function csv (points: Point[]): string {
  const tables: string[] = []
  for (const point of points) {
    const tagNames = Object.keys(point.tags)
    for (const [field, value] of Object.entries(point.fields)) {
      const type = typeof value === 'number' ? (Number.isInteger(value) && field !== 'duration_ms' ? 'long' : 'double') : (typeof value === 'boolean' ? 'boolean' : 'string')
      const cell = (text: string) => /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
      tables.push([
        `#datatype,string,long,dateTime:RFC3339,dateTime:RFC3339,dateTime:RFC3339,${type},string,string${tagNames.map(() => ',string').join('')}`,
        `,result,table,_start,_stop,_time,_value,_field,_measurement,${tagNames.join(',')}`,
        `,_result,0,2026-12-11T00:00:00Z,2026-12-12T00:00:00Z,${new Date(point.time).toISOString()},${cell(String(value))},${field},${point.measurement},${tagNames.map(name => cell(point.tags[name]!)).join(',')}`,
      ].join('\r\n'))
    }
  }
  return tables.join('\r\n\r\n') + '\r\n'
}

const batch = () => [...unit(U1, 0, 0), ...unit(U2, 200, 11_800, U1)]

describe('The trace\'s analysis', () => {
  it('reads InfluxDB\'s annotated CSV back into points, the fields of a span merged', () => {
    const points = parsePoints(csv(batch()))
    expect(points).toHaveLength(batch().length)
    const check = points.find(point => point.measurement === 'exec_check')!
    expect(check.fields.polls).toBe(58)
    expect(check.fields.result).toBe(true)
    expect(JSON.parse(String(check.fields.evidence))[0].value).toBe(U1)
    expect(check.tags).toMatchObject({ task: U2, node: 'occupy', check: 'Pre', batch: 'B1' })
  })

  it('breaks a unit\'s time down by phase and puts its steps\' phases and checks under them', () => {
    const view = analyseTask(toSpans(parsePoints(csv(unit(U1, 0, 0)))))!
    expect(view.status).toBe('succeeded')
    expect(view.nodes.map(node => node.node)).toEqual(['occupy', 'fill'])
    expect(view.nodes[1]!.phases.map(phase => phase.tags.phase)).toEqual(['pre', 'invoke', 'await'])
    expect(view.breakdown.invoke).toBe(2050)
    expect(view.breakdown.await).toBe(200)
    expect(view.breakdown.between).toBe(100 + 100 + 400)
    expect(view.critical).toEqual(view.nodes.map(node => node.id))
  })

  it('attributes the second unit\'s wait to the first, which held the module', () => {
    const view = analyseTask(toSpans(batch()).filter(span => span.tags.task === U2), new Set([U1, U2]))!
    const wait = view.causes.find(cause => cause.bone === 'Machine')!
    expect(wait.seconds).toBeCloseTo(11.8)
    expect(wait.holder).toBe(U1)
    expect(wait.rib).toBe('module held by another task')
    expect(wait.detail).toContain('OccupiedBy = u1')
    expect(view.causes.find(cause => cause.bone === 'Measurement')?.seconds).toBeCloseTo(0.2)
  })

  it('gives a batch its fishbone, Pareto, KPIs and the module\'s occupancy lanes', () => {
    const view = analyseBatch(toSpans(batch()))
    expect(view.tasks.map(task => task.task)).toEqual([U1, U2])
    expect(view.kpis).toMatchObject({ units: 2, succeeded: 2, failed: 0, firstPassYield: 1, wipMax: 2 })
    expect(view.kpis.waitingShare).toBeCloseTo((11_800 + 400) / (3000 + 14_800))
    expect(view.pareto[0]).toMatchObject({ bone: 'Machine', rib: 'module held by another task' })
    expect(view.fishbone.Machine[0]!.incidents).toHaveLength(1)
    // The module is used for occupy's invoke and fill, twice, not while unit 2 waited for it.
    expect(view.resources[0]).toMatchObject({ resource: MODULE, busySeconds: 2 * (0.4 + 2) })
    const uses = view.lanes.filter(lane => lane.kind === 'use')
    expect(uses.every((lane, i) => i === 0 || lane.start >= uses[i - 1]!.end)).toBe(true)
    expect(view.lanes.filter(lane => lane.kind === 'wait')).toHaveLength(1)
    expect(view.nodes.find(node => node.node === 'fill')).toMatchObject({ count: 2, failed: 0 })
  })

  it('classifies a wait on the unit\'s own state as Material and one without evidence as Method', () => {
    const points = unit(U1, 0, 1000, U1)
    const check = points.find(point => point.measurement === 'exec_check')!
    check.fields.evidence = JSON.stringify([{ subject: U1, property: 'urn:p#Location', value: 'urn:shuttle' }])
    expect(analyseTask(toSpans(points))!.causes.find(cause => cause.node === 'occupy' && cause.seconds === 1)?.bone).toBe('Material')
    check.fields.evidence = '[]'
    expect(analyseTask(toSpans(points))!.causes.find(cause => cause.node === 'occupy' && cause.seconds === 1)?.bone).toBe('Method')
  })

  it('records a failed step as an incident and follows the critical path backwards', () => {
    const points = unit(U1, 0, 0)
    points.find(point => point.measurement === 'exec_node' && point.tags.node === 'fill')!.fields.status = 'failed'
    points.find(point => point.measurement === 'exec_node' && point.tags.node === 'fill')!.fields.error = 'Jammed'
    expect(analyseTask(toSpans(points))!.causes.find(cause => cause.rib === 'Filling: failed')?.detail).toBe('Jammed')
    const parallel = [{ id: 'a', start: 0, end: 10 }, { id: 'b', start: 0, end: 5 }, { id: 'c', start: 10, end: 20 }] as any
    expect(criticalPath(parallel, 20)).toEqual(['a', 'c'])
    expect(shortName('urn:uuid:u1')).toBe('u1')
  })
})

describe('A span written twice', () => {
  it('is one span when its end point carries a tag its start point did not', () => {
    const [task, node] = unit(U1, 0, 0)
    const start = { ...node!, tags: { ...node!.tags }, fields: { span_id: node!.fields.span_id!, parent_id: node!.fields.parent_id!, status: 'running' } }
    delete start.tags.capability
    const nodes = toSpans([task!, start, node!]).filter(span => span.kind === 'node')
    expect(nodes).toHaveLength(1)
    expect(nodes[0]!.tags.capability).toBe('Occupying')
    expect(nodes[0]!.fields.status).toBe('succeeded')
    expect(nodes[0]!.end).toBeDefined()
  })
})

describe('A span\'s end read before its start', () => {
  it('keeps the end\'s status, whichever series comes back first', () => {
    const end: Point = { measurement: 'exec_node', time: 1, tags: { node: 'a', capability: 'Filling' }, fields: { span_id: 's', status: 'succeeded', end_ns: 9e6, outcome: 'InTolerance' } }
    const start: Point = { measurement: 'exec_node', time: 1, tags: { node: 'a' }, fields: { span_id: 's', status: 'running' } }
    const [merged] = mergeSpans([end, start])
    expect(merged.fields.status).toBe('succeeded')
    expect(merged.fields.outcome).toBe('InTolerance')
    expect(merged.tags.capability).toBe('Filling')
    expect(mergeSpans([start, end])[0].fields.status).toBe('succeeded')
  })
})

describe('Plan against actual', () => {
  /** The scheduler's solve and its plan: U1 as it ran, U2's Filling planned right after U1's, and U1's Releasing never run. */
  function plan () {
    const solve = span('exec_solve', { trigger: 'start' }, -50, 0, { status: 'optimal', makespan_ms: 3500, n: 2, units: 2, origin_ns: T0 * 1e6 })
    const planned = (task: string, node: string, start: number, end: number, reason: string) =>
      span('exec_planned', { task, node, resource: MODULE }, start, end, { status: 'planned', assumed_ms: end - start, reason, solve_ns: T0 * 1e6 }, solve.id)
    return [solve,
      planned(U1, 'occupy', 100, 500, 'release'), planned(U1, 'fill', 600, 2600, 'after occupy'), planned(U1, 'release', 2600, 2700, 'after fill'),
      planned(U2, 'occupy', 300, 700, 'release'), planned(U2, 'fill', 2700, 4700, `after ${U1} on module`)]
  }

  it('gives each node its planned span, its start delay, overrun and reason, and the planned leaves never run', () => {
    const spans = toSpans(parsePoints(csv([...batch(), ...plan()])))
    const u2 = analyseTask(spans.filter(s => s.tags.task === U2), new Set([U1, U2]))!
    const fill = u2.nodes.find(node => node.node === 'fill')!
    expect(fill.planned?.reason).toBe(`after ${U1} on module`)
    expect(fill.planned?.startDelayMs).toBe(200 + 11_800 + 600 - 2700)
    expect(fill.planned?.overrunMs).toBe(0)
    const u1 = analyseTask(spans.filter(s => s.tags.task === U1), new Set([U1, U2]))!
    expect(u1.unrun.map(p => p.node)).toEqual(['release'])
    expect(u1.plannedEnd).toBe(T0 + 2700)
  })

  it('joins a node named with its position in the tree (07 fill) to the leaf planned as fill', () => {
    const renamed = batch().map(point => point.measurement === 'exec_node' && point.tags.task === U2 ? { ...point, tags: { ...point.tags, node: `07 ${point.tags.node}` } } : point)
    const u2 = analyseTask(toSpans([...renamed, ...plan()]).filter(s => s.tags.task === U2), new Set([U1, U2]))!
    expect(u2.nodes.find(node => node.node === '07 fill')?.planned?.reason).toBe(`after ${U1} on module`)
    expect(u2.unrun).toEqual([])
  })

  it('gives a batch its solves and how well it kept to the schedule', () => {
    const view = analyseBatch(toSpans([...batch(), ...plan()]))
    expect(view.solves).toHaveLength(1)
    expect(view.solves[0]).toMatchObject({ trigger: 'start', status: 'optimal', makespanSeconds: 3.5, n: 2 })
    expect(view.kpis.plannedMakespanSeconds).toBe(3.5)
    expect(view.kpis.scheduleAdherence).toBe(0.75) // U2's Filling started 9.9 s late
    expect(view.kpis.startDelayMaxSeconds).toBeCloseTo(9.9)
    expect(view.kpis.startDelayMeanSeconds).toBeCloseTo(9.9 / 4)
  })

  it('gives no planned makespan where the first schedule planned only the first units', () => {
    const [solve, ...planned] = plan()
    const first = { ...solve, fields: { ...solve.fields, inputs: JSON.stringify({ instances: [], later: 36 }) } }
    const view = analyseBatch(toSpans([...batch(), first, ...planned]))
    expect(view.solves[0]).toMatchObject({ units: 2, later: 36, makespanSeconds: 3.5 })
    expect(view.kpis.plannedMakespanSeconds).toBeUndefined()
  })
})

describe('The device\'s side of a call', () => {
  it('puts the DMP\'s log row on the invoke whose window holds it, joined on the task\'s Session (D50)', () => {
    const view = analyseTask(toSpans(parsePoints(csv(unit(U2, 200, 11_800, U1)))))!
    const log = (task: string, at: number, skill = 'Dispensing'): Point => ({ measurement: `operation_${skill}`, time: T0 + at, tags: {}, fields: { 'Outcome': 'Succeeded', 'DurationMs': 1650, 'Operation.Uuid': task, 'Operation.Volume': 2 } })
    // Filling's invoke runs 12650..14400 ms; the DMP logs the reply 100 ms after it ends.
    attachDeviceCalls(view, [log(U2, 14_500), log(U1, 14_500), log(U2, 60_000), log(U2, 12_400, 'Occupy')])
    const fill = view.nodes.find(node => node.node === 'fill')!.phases.find(phase => phase.tags.phase === 'invoke')!
    expect(fill.device).toEqual([{ skill: 'Dispensing', time: T0 + 14_500, outcome: 'Succeeded', durationMs: 1650, fields: expect.objectContaining({ 'Operation.Volume': 2 }) }])
    const occupy = view.nodes.find(node => node.node === 'occupy')!.phases.find(phase => phase.tags.phase === 'invoke')!
    expect(occupy.device?.map(call => call.skill)).toEqual(['Occupy']) // 12400: nearer Occupying's invoke (12100..12400)
  })

  it('gives a call in the run\'s session to the task that was at the module then (D93)', () => {
    const task = 'https://x/aas/Order1Process/tasks/2'
    const log = (session: string, asset: string, at: number): Point => ({ measurement: 'operation_Dispensing', time: T0 + at, tags: { asset }, fields: { 'Outcome': 'Succeeded', 'Operation.Uuid': session } })
    const at = (rows: Point[]) => {
      const view = analyseTask(toSpans(parsePoints(csv(unit(task, 200, 11_800, U1)))))!
      attachDeviceCalls(view, rows)
      return view.nodes.flatMap(node => node.phases.flatMap(phase => (phase.device ?? []).map(() => node.node)))
    }
    const module = shortName(MODULE)
    expect(at([log('https://x/aas/Order1Process/runs/7', module, 14_500)])).toEqual(['fill'])
    expect(at([log('https://x/aas/Order1Process/runs/7', module, 60_000)])).toEqual([]) // of the vial there at that time
    expect(at([log('https://x/aas/Order1Process/runs/7', 'Another', 14_500)])).toEqual([])
    expect(at([log('https://x/aas/Order2Process/runs/7', module, 14_500)])).toEqual([])
  })
})

describe('The trace\'s endpoint', () => {
  const nativeFetch = globalThis.fetch
  afterEach(() => vi.unstubAllGlobals())
  async function serve (run: (get: (path: string) => Promise<Response>, queries: string[]) => Promise<void>, token = 'secret') {
    const queries: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
      const flux = JSON.parse(String(init.body)).query as string
      queries.push(flux)
      expect(url).toBe('http://influx/api/v2/query?org=ap2030')
      expect((init.headers as Record<string, string>).Authorization).toBe(`Token ${token}`)
      const all = batch()
      const pick = flux.includes('r._measurement == "exec_task"') ? all.filter(point => point.measurement === 'exec_task') : (flux.includes(`r.task == "${U2}"`) ? all.filter(point => point.tags.task === U2) : all)
      return new Response(csv(pick))
    }))
    const server = createTraceServer({ influx: 'http://influx', org: 'ap2030', bucket: 'execution', dmpBucket: 'ap2030', token })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as { port: number }
    try {
      await run(path => nativeFetch(`http://127.0.0.1:${port}/api/trace/${path}`), queries)
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  }

  it('lists the tasks, newest first', async () => serve(async get => {
    const { tasks } = await (await get('tasks?start=-1d')).json()
    expect(tasks.map((task: any) => task.task)).toEqual([U2, U1])
    expect(tasks[0]).toMatchObject({ status: 'succeeded', batch: 'B1', kind: 'production' })
  }))

  it('answers a task\'s trace with its wait attributed, and a batch\'s analysis', async () => serve(async (get, queries) => {
    const task = await (await get(`task?task=${encodeURIComponent(U2)}`)).json()
    expect(task.causes.find((cause: any) => cause.holder === U1)).toBeTruthy()
    expect(queries[1]).toContain('r.run == "r1"')
    expect(queries[2]).toMatch(/from\(bucket: "ap2030"\)[\s\S]*r\._measurement =~ \/\^operation_\//) // the DMP's call log
    const view = await (await get('batch?batch=B1&start=2026-12-11T00:00:00Z&stop=2026-12-12T00:00:00Z')).json()
    expect(view.kpis.units).toBe(2)
    expect(queries.at(-1)).toContain('range(start: 2026-12-11T00:00:00Z, stop: 2026-12-12T00:00:00Z)')
  }))

  it('never passes Flux from the request and refuses bad input', async () => serve(async (get, queries) => {
    expect((await get('task?task=a%22%29%20%7C%3E%20drop()')).status).toBe(200)
    expect(queries[0]).toContain(String.raw`r.task == "a\") |> drop()"`)
    expect((await get('batch?batch=$%7Bx%7D')).status).toBe(400)
    expect((await get('tasks?start=yesterday')).status).toBe(400)
    expect(() => fluxTime('2026-12-11T00:00:00Z; drop', '-1d')).toThrow()
    expect(fluxString(String.raw`a"b\c`, 'x')).toBe(String.raw`"a\"b\\c"`)
  }))

  it('reports its status without a token and refuses queries then', async () => serve(async get => {
    expect(await (await get('status')).json()).toEqual({ enabled: false, bucket: 'execution' })
    expect((await get('tasks')).status).toBe(503)
  }, ''))
})
