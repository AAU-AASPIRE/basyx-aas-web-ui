// What is generated from an executor's trace (plan 4.15, D48; aas-model's execution-model.md 17.10): the spans of a
// task (exec_task, exec_node, exec_step, exec_check), where its time went, what it waited for and why, and over a
// batch its lost time by cause (each on its 6M bone, for the loss waterfall and the Pareto) and the KPIs; against the scheduler's plan (exec_solve, exec_planned) where it
// wrote one: each node's start delay, its overrun and the reason its start was planned then. No inference.

export type Value = string | number | boolean
export interface Point { measurement: string, time: number, tags: Record<string, string>, fields: Record<string, Value> }
export type Kind = 'task' | 'node' | 'step' | 'check' | 'planned' | 'solve'
export interface Span { kind: Kind, id: string, parent?: string, start: number, end?: number, duration?: number, tags: Record<string, string>, fields: Record<string, Value>, device?: DeviceCall[] }
/** A row of the DMP's call log (`operation_<skill>`, aas-model's Variables/Log/<skill>): what the device did. */
export interface DeviceCall { skill: string, time: number, outcome?: string, durationMs?: number, fields: Record<string, Value> }
export interface Evidence { subject?: string, property?: string, value?: Value, writer?: string, source?: string, time?: string }
export interface Check extends Span { check: string, result?: boolean, polls?: number, evidence: Evidence[] }
/** A leaf as the scheduler planned it (exec_planned), and against the run where the node ran. */
export interface Planned { node: string, start: number, end: number, assumedMs?: number, resource?: string, reason: string, solveEnd?: number, startDelayMs?: number, overrunMs?: number }
export interface NodeView extends Span { node: string, phases: Span[], checks: Check[], planned?: Planned }
/** A solve of the scheduler (exec_solve). */
export interface Solve { id: string, start: number, end?: number, trigger: string, status: string, solveSeconds: number, makespanSeconds?: number, n?: number, units?: number, later?: number, origin?: number, conflicts: string[] }
export type Bone = 'Machine' | 'Material' | 'Method' | 'Measurement' | 'Man' | 'Milieu'
export const bones: Bone[] = ['Machine', 'Material', 'Method', 'Measurement', 'Man', 'Milieu']
export interface Cause { bone: Bone, rib: string, detail: string, seconds: number, start: number, task: string, node?: string, holder?: string, resource?: string, writer?: string }
export interface TaskView extends Span {
  task: string
  status: string
  nodes: NodeView[]
  loose: { phases: Span[], checks: Check[] }
  breakdown: Record<string, number>
  causes: Cause[]
  critical: string[]
  /** Planned leaves the task never ran (a branch not taken, a failure before them). */
  unrun: Planned[]
  plannedEnd?: number
}

const measurements: Record<string, Kind> = { exec_task: 'task', exec_node: 'node', exec_step: 'step', exec_check: 'check', exec_planned: 'planned', exec_solve: 'solve' }
/** A node that starts within this of its planned start kept to the schedule. */
export const ADHERENCE_MS = 1000
const meta = new Set(['', 'result', 'table', '_start', '_stop', '_time', '_value', '_field', '_measurement'])
const WAITS = new Set(['cond-wait', 'await'])
const VALUE_ADDING = new Set(['invoke'])

function rows (text: string): string[][] {
  // RFC 4180, as InfluxDB writes it: quoted cells may hold commas, doubled quotes and line breaks.
  const out: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') {
        quoted = false
      } else {
        cell += c
      }
    } else {
      switch (c) {
        case '"': {
          quoted = true

          break
        }
        case ',': {
          row.push(cell)
          cell = ''

          break
        }
        case '\n':
        case '\r': {
          if (c === '\r' && text[i + 1] === '\n') {
            i++
          }
          row.push(cell)
          out.push(row)
          row = []
          cell = ''

          break
        }
        default: {
          cell += c
        }
      }
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    out.push(row)
  }
  return out
}

function typed (text: string, type: string | undefined): Value {
  if (type && ['double', 'long', 'unsignedLong'].includes(type)) {
    return Number(text)
  }
  if (type === 'boolean') {
    return text === 'true'
  }
  return text
}

/** The points of an annotated CSV answer (dialect annotations: datatype), the fields of one point merged. */
export function parsePoints (csv: string): Point[] {
  const points = new Map<string, Point>()
  let types: string[] | undefined, header: string[] | undefined
  for (const row of rows(csv)) {
    if (row.length === 1 && row[0] === '') {
      header = undefined
      continue
    }
    if (row[0] === '#datatype') {
      types = row
      header = undefined
      continue
    }
    if (row[0]?.startsWith('#')) {
      continue
    }
    if (!header) {
      header = row
      continue
    }
    const get = (name: string) => row[header!.indexOf(name)]
    const measurement = get('_measurement'), field = get('_field'), time = get('_time')
    if (!measurement || !field || !time) {
      continue
    }
    const tags: Record<string, string> = {}
    for (const [i, name] of header.entries()) {
      if (!meta.has(name) && row[i]) {
        tags[name] = row[i]!
      }
    }
    const key = `${measurement}|${time}|${Object.entries(tags).toSorted(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join(',')}`
    let point = points.get(key)
    if (!point) {
      point = { measurement, time: Date.parse(time), tags, fields: {} }
      points.set(key, point)
    }
    point.fields[field] = typed(get('_value') ?? '', types?.[header.indexOf('_value')])
  }
  return [...points.values()]
}

const num = (value: Value | undefined) => typeof value === 'number' ? value : (typeof value === 'string' && value !== '' ? Number(value) : undefined)

function evidence (value: Value | undefined): Evidence[] {
  if (typeof value !== 'string' || value === '') {
    return []
  }
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * The points of one span merged: the controller writes a span at its start and again at its end, and a tag added at the
 * end (a node's capability) puts the two in different series, so they come back as two points with the same span_id.
 */
export function mergeSpans (points: Point[]): Point[] {
  const merged = new Map<string, Point>()
  const out: Point[] = []
  for (const point of points) {
    const id = point.fields.span_id
    if (id === undefined || !measurements[point.measurement]) {
      out.push(point)
      continue
    }
    const key = `${point.measurement}|${String(id)}`
    const seen = merged.get(key)
    if (seen) {
      // the end's point wins whichever series comes back first: its status, not the start's `running`
      const ended = seen.fields.end_ns !== undefined && point.fields.end_ns === undefined
      seen.tags = { ...seen.tags, ...point.tags }
      seen.fields = ended ? { ...point.fields, ...seen.fields } : { ...seen.fields, ...point.fields }
      seen.time = Math.min(seen.time, point.time)
    } else {
      const copy = { ...point, tags: { ...point.tags }, fields: { ...point.fields } }
      merged.set(key, copy)
      out.push(copy)
    }
  }
  return out
}

/** One span per span_id; its end from end_ns or start and duration_ms. */
export function toSpans (points: Point[]): Span[] {
  const spans: Span[] = []
  for (const point of mergeSpans(points)) {
    const kind = measurements[point.measurement]
    if (!kind) {
      continue
    }
    const endNs = num(point.fields.end_ns), duration = num(point.fields.duration_ms)
    const end = endNs === undefined ? (duration === undefined ? undefined : point.time + duration) : endNs / 1e6
    const span: Span = { kind, id: String(point.fields.span_id ?? `${point.measurement}@${point.time}`), start: point.time, end, duration: duration ?? (end === undefined ? undefined : end - point.time), tags: point.tags, fields: point.fields }
    if (point.fields.parent_id !== undefined) {
      span.parent = String(point.fields.parent_id)
    }
    if (kind === 'check') {
      const result = point.fields.result
      const check: Check = { ...span, check: point.tags.check ?? 'Condition', result: typeof result === 'boolean' ? result : (result === undefined ? undefined : String(result) === 'true'), polls: num(point.fields.polls), evidence: evidence(point.fields.evidence) }
      spans.push(check)
    } else {
      spans.push(span)
    }
  }
  return spans.toSorted((a, b) => a.start - b.start)
}

/** The last segment of an IRI, for labels. */
export function shortName (iri: string | undefined): string {
  if (!iri) {
    return ''
  }
  const tail = iri.replace(/[/#]+$/, '')
  const cut = Math.max(tail.lastIndexOf('#'), tail.lastIndexOf('/'), tail.startsWith('urn:') ? tail.lastIndexOf(':') : -1)
  return cut >= 0 ? tail.slice(cut + 1) : tail
}

const isIri = (value: Value | undefined): value is string => typeof value === 'string' && /^[a-z][\w+.-]*:\S+$/i.test(value) && !/^\d/.test(value)
const seconds = (ms: number | undefined) => Math.max(0, (ms ?? 0) / 1000)

/** How the runs of the task's process begin: a module kept for all of a run's units is occupied by the run (D93). */
const runsOf = (task: string) => task.replace(/\/tasks\/.*$/, '/runs/')

/**
 * Why a wait lasted, from the evidence of the check that waited (the fixed rule of plan 4.15): a resource's fluent
 * held by another task is Machine, a term on the unit itself Material, any other false state Machine, no evidence
 * Method (the order of the steps); an observed effect late in the store is Measurement.
 */
export function classifyWait (phase: string, task: string, node: string, check: Check | undefined, knownTasks: Set<string>): Omit<Cause, 'seconds' | 'start' | 'task'> {
  if (phase === 'await') {
    return { bone: 'Measurement', rib: `${node || 'a step'}: observed effect late`, detail: `waited for the store to show the effect of ${node || 'the call'}`, node }
  }
  const rows = check?.evidence ?? []
  const held = rows.find(row => isIri(row.value) && row.value !== task && !row.value.startsWith(runsOf(task)) && row.subject !== task && (knownTasks.has(row.value) || (row.property ?? '').endsWith('OccupiedBy')))
  if (held) {
    return { bone: 'Machine', rib: `${shortName(held.subject)} held by another task`, detail: `${shortName(held.subject)} ${shortName(held.property)} = ${shortName(String(held.value))}${held.writer ? `, written by ${shortName(held.writer)}` : ''}`, node, holder: String(held.value), resource: held.subject, writer: held.writer }
  }
  const own = rows.find(row => row.subject === task)
  if (own) {
    return { bone: 'Material', rib: `${node || 'a step'}: waited for the unit`, detail: `${shortName(own.property)} = ${String(own.value)}`, node }
  }
  const other = rows.find(row => row.subject)
  if (other) {
    return { bone: 'Machine', rib: `${shortName(other.subject)}: not ready`, detail: `${shortName(other.property)} = ${String(other.value)}`, node, resource: other.subject, writer: other.writer }
  }
  return { bone: 'Method', rib: `${node || 'a step'}: waited (${check?.check ?? 'condition'})`, detail: check?.fields.query ? String(check.fields.query) : 'no evidence recorded', node }
}

const within = (inner: Span, outer: Span) => inner.start >= outer.start - 1 && (inner.end ?? inner.start) <= (outer.end ?? Number.POSITIVE_INFINITY) + 1

/** One task's trace: its nodes with their phases and checks, the breakdown of its time and the causes of its lost time. */
const DEVICE_SLACK_MS = 2000 // the DMP logs the reply a moment after the controller's invoke span ends

/**
 * The DMP's call log rows of the task, each on the `invoke` phase whose window holds it (D50, spec 17.10): every call of
 * a task sends the task's IRI as its Session, which the row records among the Operation's variables (`Operation.Uuid`,
 * `Operation.Session`), so the two join with no id passed between them. A module the run keeps for all its units (D93) is sent
 * the run's IRI: such a row is of the task whose invoke on that module (the row's `asset`) holds it. A row goes to the nearest
 * invoke only.
 */
export function attachDeviceCalls (view: TaskView, points: Point[]): TaskView {
  const run = runsOf(view.task)
  const calls: (DeviceCall & { asset?: string })[] = points
    .filter(point => point.measurement.startsWith('operation_'))
    .map(point => ({ point, session: Object.entries(point.fields).filter(([key]) => /(?:^|\.)(?:Uuid|Session)$/.test(key)).map(([, value]) => String(value)) }))
    .filter(({ session }) => session.some(value => value === view.task || value.startsWith(run)))
    .map(({ point, session }) => ({
      asset: session.includes(view.task) ? undefined : point.tags.asset ?? '',
      skill: point.measurement.slice('operation_'.length),
      time: point.time,
      outcome: typeof point.fields.Outcome === 'string' ? point.fields.Outcome : undefined,
      durationMs: typeof point.fields.DurationMs === 'number' ? point.fields.DurationMs : undefined,
      fields: point.fields,
    }))
  const invokes = [...view.nodes.flatMap(node => node.phases.map(phase => ({ phase, on: shortName(node.tags.resource ?? '') }))), ...view.loose.phases.map(phase => ({ phase, on: shortName(phase.tags.resource ?? '') }))]
    .filter(({ phase }) => phase.tags.phase === 'invoke')
  for (const { asset, ...call } of calls) {
    const distance = (phase: Span) => {
      const end = phase.end ?? phase.start
      return call.time < phase.start ? phase.start - call.time : Math.max(0, call.time - end)
    }
    const near = invokes.filter(({ on }) => asset === undefined || on === asset).map(({ phase }) => phase).filter(phase => distance(phase) <= DEVICE_SLACK_MS).toSorted((a, b) => distance(a) - distance(b))[0]
    if (near) {
      (near.device ??= []).push(call)
    }
  }
  return view
}

/** The conflicts a solve named (a JSON array of text); none where the field is missing or not JSON. */
function conflictsOf (value: Value | undefined): string[] {
  if (typeof value !== 'string') {
    return []
  }
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return []
  }
}

/** How many units to come the solve did not plan yet: the scheduler plans a window of the next ones (its inputs' `later`). */
function laterOf (value: Value | undefined): number | undefined {
  try {
    const later = typeof value === 'string' ? JSON.parse(value)?.later : undefined
    return typeof later === 'number' ? later : undefined
  } catch {
    return undefined
  }
}

function plannedOf (span: Span): Planned {
  const solveNs = num(span.fields.solve_ns)
  return { node: span.tags.node ?? '', start: span.start, end: span.end ?? span.start, assumedMs: num(span.fields.assumed_ms), resource: span.tags.resource, reason: String(span.fields.reason ?? ''), solveEnd: solveNs === undefined ? undefined : solveNs / 1e6 }
}

/** A node's name without the position the compiled tree puts before it (`07 Filling` is the leaf `Filling`). */
export const leafName = (node: string) => node.replace(/^\d+ /, '')

/** The plan a node ran against: of its planned spans, the one of the last solve that ended before it started. */
export function planFor (planned: Planned[], node: string, start: number): Planned | undefined {
  const mine = planned.filter(p => leafName(p.node) === leafName(node)).toSorted((a, b) => (a.solveEnd ?? 0) - (b.solveEnd ?? 0))
  return mine.findLast(p => (p.solveEnd ?? 0) <= start) ?? mine.at(-1)
}

export function analyseTask (spans: Span[], knownTasks = new Set<string>()): TaskView | undefined {
  const head = spans.find(span => span.kind === 'task')
  if (!head) {
    return undefined
  }
  const task = head.tags.task ?? ''
  const end = head.end ?? Math.max(head.start, ...spans.map(span => span.end ?? span.start))
  const planned = spans.filter(span => span.kind === 'planned').map(span => plannedOf(span))
  const nodes: NodeView[] = spans.filter(span => span.kind === 'node').map(span => {
    const node = span.tags.node ?? span.id
    const plan = planFor(planned, node, span.start)
    const view: NodeView = { ...span, node, phases: [], checks: [] }
    if (plan) {
      const assumed = plan.assumedMs ?? plan.end - plan.start
      view.planned = { ...plan, startDelayMs: span.start - plan.start, overrunMs: span.duration === undefined ? undefined : span.duration - assumed }
    }
    return view
  })
  // The latest solve's plan for the task: what it was to run, and when it was to end.
  const lastSolve = Math.max(...planned.map(p => p.solveEnd ?? 0))
  const current = planned.filter(p => (p.solveEnd ?? 0) === lastSolve)
  const ran = new Set(nodes.map(node => leafName(node.node)))
  const unrun = current.filter(p => !ran.has(leafName(p.node))).toSorted((a, b) => a.start - b.start)
  const plannedEnd = current.length > 0 ? Math.max(...current.map(p => p.end)) : undefined
  const byId = new Map(nodes.map(node => [node.id, node]))
  const loose: TaskView['loose'] = { phases: [], checks: [] }
  for (const span of spans) {
    if (span.kind !== 'step' && span.kind !== 'check') {
      continue
    }
    const owner = (span.parent && byId.get(span.parent)) || nodes.find(node => span.tags.node && node.node === span.tags.node && within(span, node))
    const list = owner ?? loose
    if (span.kind === 'step') {
      list.phases.push(span)
    } else {
      list.checks.push(span as Check)
    }
  }
  const breakdown: Record<string, number> = {}
  const add = (key: string, ms: number) => {
    if (ms > 0) {
      breakdown[key] = (breakdown[key] ?? 0) + ms
    }
  }
  const causes: Cause[] = []
  // Failures and halts are incidents without lost seconds of their own (their time is in their phases).
  const cause = (part: Omit<Cause, 'seconds' | 'start' | 'task'>, ms: number, start: number, always = false) => {
    if (ms > 0 || always) {
      causes.push({ ...part, seconds: seconds(ms), start, task })
    }
  }
  const visit = (owner: { phases: Span[], checks: Check[] }, node: string, total: number | undefined, start: number) => {
    let accounted = 0
    for (const phase of owner.phases) {
      const name = phase.tags.phase ?? 'phase', ms = phase.duration ?? 0
      add(name, ms)
      accounted += ms
      if (WAITS.has(name)) {
        const check = owner.checks.find(c => within(c, phase)) ?? owner.checks.find(c => (c.end ?? c.start) >= phase.start && c.start <= (phase.end ?? phase.start))
        cause(classifyWait(name, task, node, check, knownTasks), ms, phase.start)
      } else if (!VALUE_ADDING.has(name)) {
        cause({ bone: 'Method', rib: `controller: ${name}`, detail: `${node || 'outside a step'}: ${name}`, node }, ms, phase.start)
      }
    }
    // A check that waited outside any wait phase (a Predicate polled by the tree) is a wait of its own.
    for (const check of owner.checks) {
      const covered = owner.phases.some(phase => WAITS.has(phase.tags.phase ?? '') && within(check, phase))
      if (!covered && (check.polls ?? 0) > 1 && (check.duration ?? 0) > 0) {
        add('cond-wait', check.duration!)
        accounted += check.duration!
        cause(classifyWait('cond-wait', task, node, check, knownTasks), check.duration!, check.start)
      }
    }
    if (total !== undefined && total - accounted > 0) {
      add('other', total - accounted)
      cause({ bone: 'Method', rib: 'controller: other', detail: `${node}: time in the step outside its phases`, node }, total - accounted, start)
    }
    return accounted
  }
  let inNodes = 0
  for (const node of nodes) {
    visit(node, node.node, node.duration, node.start)
    inNodes += node.duration ?? 0
    const status = String(node.fields.status ?? '')
    if (status === 'failed') {
      cause({ bone: 'Machine', rib: `${node.tags.capability ? shortName(node.tags.capability) : node.node}: failed`, detail: [node.fields.error, node.fields.message].filter(Boolean).map(String).join(': ') || 'failed', node: node.node, resource: node.tags.resource }, 0, node.start, true)
    }
  }
  inNodes += visit(loose, '', undefined, head.start)
  const between = (end - head.start) - inNodes
  if (between > 0 && head.end !== undefined) {
    add('between', between)
    cause({ bone: 'Method', rib: 'between steps', detail: 'the tree between its steps (conditions, bindings, the next step\'s turn)' }, between, head.start)
  }
  const status = String(head.fields.status ?? 'running')
  if (status === 'halted') {
    cause({ bone: 'Man', rib: 'task halted', detail: 'stopped or aborted by an operator' }, 0, end, true)
  }
  return { ...head, end, duration: head.duration ?? end - head.start, task, status, nodes, loose, breakdown, causes, critical: criticalPath(nodes, end), unrun, plannedEnd }
}

/** Backwards from the task's end: each time the node that ended last before the cursor (a sequence's are all of them). */
export function criticalPath (nodes: Span[], end: number): string[] {
  const path: string[] = []
  let cursor = end + 1
  const left = [...nodes]
  while (left.length > 0) {
    const candidates = left.filter(node => (node.end ?? node.start) <= cursor)
    if (candidates.length === 0) {
      break
    }
    const last = candidates.reduce((a, b) => ((b.end ?? b.start) > (a.end ?? a.start) ? b : a))
    path.unshift(last.id)
    cursor = last.start + 1
    left.splice(left.indexOf(last), 1)
  }
  return path
}

export interface Rib { bone: Bone, rib: string, seconds: number, incidents: Cause[] }
export interface BatchView {
  tasks: TaskView[]
  solves: Solve[]
  kpis: Record<string, number | undefined>
  fishbone: Record<Bone, Rib[]>
  pareto: Rib[]
  nodes: { node: string, count: number, failed: number, meanSeconds: number }[]
  resources: { resource: string, busySeconds: number, occupation: number | undefined, setupSeconds: number }[]
  lanes: { resource: string, task: string, node: string, start: number, end: number, status: string, kind: 'use' | 'wait' }[]
}

function median (values: number[]) {
  if (values.length === 0) {
    return undefined
  }
  const sorted = values.toSorted((a, b) => a - b), mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1]! + sorted[mid]!) / 2
}

/** Spans grouped by their task. */
export function byTask (spans: Span[]): Map<string, Span[]> {
  const groups = new Map<string, Span[]>()
  for (const span of spans) {
    const task = span.tags.task
    if (task) {
      groups.set(task, [...(groups.get(task) ?? []), span])
    }
  }
  return groups
}

/** A batch's (or any set of tasks') fishbone, Pareto, per-node and per-resource figures and KPIs (ISO 22400-2). */
export function analyseBatch (spans: Span[]): BatchView {
  const groups = byTask(spans)
  const known = new Set(groups.keys())
  const tasks = [...groups.values()].flatMap(group => analyseTask(group, known) ?? []).toSorted((a, b) => a.start - b.start)
  const production = tasks.filter(task => (task.tags.task_kind ?? 'production') === 'production')
  const ended = production.filter(task => task.status !== 'running')
  const succeeded = ended.filter(task => task.status === 'succeeded')
  const leads = ended.map(task => seconds(task.duration))
  const first = Math.min(...tasks.map(task => task.start)), last = Math.max(...tasks.map(task => task.end ?? task.start))
  const span = tasks.length > 0 ? last - first : 0
  const total = tasks.reduce((sum, task) => sum + (task.duration ?? 0), 0)
  const waited = tasks.reduce((sum, task) => sum + (task.breakdown['cond-wait'] ?? 0) + (task.breakdown.await ?? 0), 0)
  // WIP over time: the time-weighted mean and the maximum of tasks running at once.
  const events = tasks.flatMap(task => [[task.start, 1], [task.end ?? last, -1]] as [number, number][]).toSorted((a, b) => a[0] - b[0] || a[1] - b[1])
  let wip = 0, maxWip = 0, area = 0, previous = first
  for (const [time, delta] of events) {
    area += wip * (time - previous)
    previous = time
    wip += delta
    maxWip = Math.max(maxWip, wip)
  }
  const fishbone = Object.fromEntries(bones.map(bone => [bone, [] as Rib[]])) as Record<Bone, Rib[]>
  for (const cause of tasks.flatMap(task => task.causes)) {
    const ribs = fishbone[cause.bone]
    let rib = ribs.find(item => item.rib === cause.rib)
    if (!rib) {
      rib = { bone: cause.bone, rib: cause.rib, seconds: 0, incidents: [] }
      ribs.push(rib)
    }
    rib.seconds += cause.seconds
    rib.incidents.push(cause)
  }
  for (const bone of bones) {
    fishbone[bone].sort((a, b) => b.seconds - a.seconds || b.incidents.length - a.incidents.length)
  }
  const pareto = bones.flatMap(bone => fishbone[bone]).toSorted((a, b) => b.seconds - a.seconds)
  const solves: Solve[] = spans.filter(span => span.kind === 'solve').map(span => {
    const conflicts = conflictsOf(span.fields.conflicts)
    const makespan = num(span.fields.makespan_ms), origin = num(span.fields.origin_ns)
    return { id: span.id, start: span.start, end: span.end, trigger: span.tags.trigger ?? '', status: String(span.fields.status ?? ''), solveSeconds: seconds(span.duration), makespanSeconds: makespan === undefined ? undefined : seconds(makespan), n: num(span.fields.n), units: num(span.fields.units), later: laterOf(span.fields.inputs), origin: origin === undefined ? undefined : origin / 1e6, conflicts }
  }).toSorted((a, b) => a.start - b.start)
  // Plan against actual: how far the nodes started from their planned starts.
  const compared = tasks.flatMap(task => task.nodes).filter(node => node.planned?.startDelayMs !== undefined)
  const delays = compared.map(node => node.planned!.startDelayMs!)
  const perNode = new Map<string, { count: number, failed: number, total: number }>()
  const busy = new Map<string, number>(), setup = new Map<string, number>()
  const lanes: BatchView['lanes'] = []
  for (const task of tasks) {
    for (const node of task.nodes) {
      const stats = perNode.get(node.node) ?? { count: 0, failed: 0, total: 0 }
      stats.count++
      stats.failed += node.fields.status === 'failed' ? 1 : 0
      stats.total += node.duration ?? 0
      perNode.set(node.node, stats)
      const resource = node.tags.resource
      if (resource) {
        // A step uses its resource from the end of its waits (an Occupying waits for it first).
        const end = node.end ?? last
        const start = Math.min(end, Math.max(node.start, ...node.phases.filter(phase => WAITS.has(phase.tags.phase ?? '') && phase.tags.phase !== 'await').map(phase => phase.end ?? phase.start)))
        busy.set(resource, (busy.get(resource) ?? 0) + (end - start))
        if ((task.tags.task_kind ?? 'production') === 'maintenance') {
          setup.set(resource, (setup.get(resource) ?? 0) + (end - start))
        }
        lanes.push({ resource, task: task.task, node: node.node, start, end, status: String(node.fields.status ?? 'running'), kind: 'use' })
      }
    }
    for (const cause of task.causes) {
      if (cause.resource && cause.seconds > 0) {
        lanes.push({ resource: cause.resource, task: task.task, node: cause.node ?? '', start: cause.start, end: cause.start + cause.seconds * 1000, status: 'waiting', kind: 'wait' })
      }
    }
  }
  return {
    tasks,
    solves,
    kpis: {
      units: production.length,
      succeeded: succeeded.length,
      failed: ended.filter(task => task.status === 'failed').length,
      halted: ended.filter(task => task.status === 'halted').length,
      running: production.length - ended.length,
      firstPassYield: ended.length > 0 ? succeeded.length / ended.length : undefined,
      leadTimeMean: leads.length > 0 ? leads.reduce((a, b) => a + b, 0) / leads.length : undefined,
      leadTimeMedian: median(leads),
      leadTimeMax: leads.length > 0 ? Math.max(...leads) : undefined,
      throughputPerHour: span > 0 ? succeeded.length / (span / 3_600_000) : undefined,
      waitingShare: total > 0 ? waited / total : undefined,
      wipMax: maxWip,
      wipMean: span > 0 ? area / span : undefined,
      batchSeconds: seconds(span),
      // the units' time, all tasks together: what the loss waterfall starts from
      unitSeconds: seconds(total),
      // none where the first schedule planned only the first units: its makespan is theirs, not the batch's
      plannedMakespanSeconds: solves.find(solve => solve.trigger === 'start' && solve.makespanSeconds !== undefined && !solve.later)?.makespanSeconds,
      scheduleAdherence: compared.length > 0 ? compared.filter(node => Math.abs(node.planned!.startDelayMs!) <= ADHERENCE_MS).length / compared.length : undefined,
      // signed: a step may start before its planned start (its predecessors took less than assumed)
      startDelayMeanSeconds: delays.length > 0 ? delays.reduce((a, b) => a + b, 0) / delays.length / 1000 : undefined,
      startDelayMaxSeconds: delays.length > 0 ? Math.max(...delays) / 1000 : undefined,
    },
    fishbone,
    pareto,
    nodes: [...perNode.entries()].map(([node, stats]) => ({ node, count: stats.count, failed: stats.failed, meanSeconds: seconds(stats.total / stats.count) })),
    resources: [...busy.entries()].map(([resource, ms]) => ({ resource, busySeconds: seconds(ms), occupation: span > 0 ? ms / span : undefined, setupSeconds: seconds(setup.get(resource)) })),
    lanes: lanes.toSorted((a, b) => a.resource.localeCompare(b.resource) || a.start - b.start),
  }
}
