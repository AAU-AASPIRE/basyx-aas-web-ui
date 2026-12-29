/** Where each unit of the behaviour tree's batch is, what it waits for and what comes next: the answer of bt-controller's
 * ``GET /units`` (through the gateway, ``/line/units``) and what the page BT orchestrator says of it. */
import type { Machine } from './gateway'

/** A step of the process by its name; ``refines``: the product's own step it is. In the tree compiled from the process it has a
 * ``number``, is one of the templates (``leaf``) and ``has`` some of what a leaf may have (pre, invariant, ends_after, ...). */
export interface ProcessStep { name: string, capability: string, role?: string, refines?: boolean, number?: number, leaf?: string, has?: string[] }
/** A node inside a step, as the tree has it. ``of``: what the step must have for it to do anything. */
export interface LeafNode { name: string, type: string, kind: 'control' | 'decorator' | 'condition' | 'action', of?: string, children?: LeafNode[] }
export interface ProcessEdge { first: string, second: string, outcome?: string, relation?: 'StartToStart' | 'EndToEnd' }

/** What an open step waits for: the unit's turn at a resource by the schedule (``task``: whose it is, "" nobody's), or a
 * condition the state store does not show (``evidence``: what it has of the subjects). */
export type Waits
  = | { for: 'turn', resource: string, task: string, since: number }
    | { for: 'condition', check: string, query: string, subjects: string[], since: number, evidence?: Evidence[] | { error: string } }
export interface Evidence { subject: string, property: string, value: unknown, writer?: string, time?: string }
/** ``nodes``: a letter for each node inside it, a node before its children: Idle, Running, Succeeded, Failed, sKipped. */
export interface OpenStep { step: string, resource: string, since: number, waits?: Waits, nodes?: string }

export interface Unit {
  unit: string
  task: string
  ordinal: number
  /** releasing: it failed, and what it holds is let go. */
  state: 'running' | 'releasing' | 'succeeded' | 'failed' | 'halted'
  /** Who fills each role of the process for it. */
  assigned: Record<string, string>
  /** When its first step started. */
  began?: number
  done: string[]
  /** When each of ``done`` ran, in seconds after ``began``: from, to. */
  times?: [number, number][]
  /** The steps on branches it does not take. */
  skipped?: string[]
  /** The steps that failed or were halted. */
  failed?: string[]
  outcomes: Record<string, string>
  open: OpenStep[]
  error?: string
  release_waits?: string
}

/** A schedule asked for while the batch ran: why, what it answered and what became of it. */
export interface Solve {
  at: number
  trigger: string
  status: string
  /** s */
  took: number
  units: number
  result: 'taken' | 'contradicted' | 'superseded' | 'none'
  changed: { task: string, role: string, from: string, to: string }[]
  /** When the units it plans will have ended. */
  ends?: number
}

/** What ``GET /line/units`` answers; times are seconds since the epoch on the line's clock, ``at`` is now on it. */
export interface UnitsView {
  at: number
  state: string
  process?: string
  order?: string
  run?: string
  /** What the tasks are for: production, maintenance, ... */
  kind?: string
  /** What the batch makes: the product's AAS, its display name and its asset type. */
  product?: { id: string, name: string, type: string }
  quantity?: number
  steps?: ProcessStep[]
  edges?: ProcessEdge[]
  /** The branches of the tree's Parallel: the steps each runs one after the other. */
  branches?: string[][]
  /** What is inside a step, by its template. */
  leaves?: Record<string, LeafNode>
  units: Unit[]
  to_come: number
  /** The next units not started yet, and what each starts on. */
  next: { task: string, starts_on: string[] }[]
  /** Resource -> the tasks in the order they are to take it. */
  turns: Record<string, string[]>
  /** Resource -> the task on it. */
  held: Record<string, string>
  /** What the run keeps from its start to its end: the resources its units use in turn. */
  keeps?: string[]
  /** Those that go to a person: given once no unit is there. */
  handed?: Record<string, Handed>
  solves: Solve[]
}
export interface Handed { by: string, given: boolean }

/** The answer as the page reads it: a controller that has run no batch since its start tells only its state. */
export function viewOf (answer: Partial<UnitsView>): UnitsView {
  return { at: 0, state: '', units: [], to_come: 0, next: [], turns: {}, held: {}, solves: [], ...answer }
}

export const OCCUPYING = 'https://smartproductionlab.aau.dk/semantics/Occupying'
const RELEASING = 'https://smartproductionlab.aau.dk/semantics/Releasing'
/** What ends a unit's use of a resource where the run occupies it: the resource is told that it is not needed any more (D94). */
const DISMISSING = 'https://smartproductionlab.aau.dk/semantics/Dismissing'

/** The last segment of an IRI. */
export function short (iri: string | undefined): string {
  const tail = (iri ?? '').replace(/[/#]+$/, '')
  return tail.slice(Math.max(tail.lastIndexOf('/'), tail.lastIndexOf('#')) + 1)
}

/** The steps by what an edge leads to, and everything each leads to. */
export function reach (edges: ProcessEdge[]): (from: string) => Set<string> {
  const after = new Map<string, string[]>()
  for (const { first, second } of edges) {
    after.set(first, [...(after.get(first) ?? []), second])
  }
  const known = new Map<string, Set<string>>()
  return from => {
    let found = known.get(from)
    if (!found) {
      found = new Set()
      const open = [...(after.get(from) ?? [])]
      while (open.length > 0) {
        const step = open.pop()!
        if (!found.has(step)) {
          found.add(step)
          open.push(...(after.get(step) ?? []))
        }
      }
      known.set(from, found)
    }
    return found
  }
}

/** The process as a person follows it: the steps the units are taken to, in the order of the process. */
export interface Route {
  stops: Stop[]
  /** The roles that carry a unit from one to the next. */
  carriers: Set<string>
  steps: Map<string, ProcessStep>
  edges: ProcessEdge[]
}
/** ``label``: what it is called on the page; ``column``: how many come before it; those side by side are alternatives, or in either order. */
export interface Stop { name: string, label: string, role?: string, column: number, claims: string[], releases: string[] }

/** The steps shown out of all of a process's (some 40, most of them claims and moves): the product's own, and what is done to
 * the unit by a resource it is on only for that. A resource that has the unit while others work on it (its claim encloses
 * theirs) carries it. Nothing here goes by a name, so a line without shuttles shows as well. */
export function route (steps: ProcessStep[] = [], edges: ProcessEdge[] = []): Route {
  const to = reach(edges)
  const roles = [...new Set(steps.flatMap(step => step.role ?? []))]
  const of = (role: string | undefined, capability: string) => role === undefined ? [] : steps.filter(step => step.role === role && step.capability === capability).map(step => step.name)
  const ends = (role: string | undefined) => [...of(role, RELEASING), ...of(role, DISMISSING)]
  const claims = new Map(roles.map(role => [role, { takes: of(role, OCCUPYING), frees: ends(role) }]))
  const encloses = (outer: string, inner: string) => {
    const [a, b] = [claims.get(outer)!, claims.get(inner)!]
    return a.takes.some(take => b.takes.some(other => to(take).has(other))) && b.frees.some(free => a.frees.some(other => to(free).has(other)))
  }
  const carriers = new Set(roles.filter(role => roles.some(other => other !== role && encloses(role, other))))
  const shown = steps.filter(({ capability, refines, role }) => capability !== OCCUPYING && capability !== RELEASING && capability !== DISMISSING
    && (refines || (role !== undefined && !carriers.has(role) && claims.get(role)!.takes.length > 0)))
  const columns = new Map<string, number>()
  const column = (name: string): number => {
    let found = columns.get(name)
    if (found === undefined) {
      found = Math.max(-1, ...shown.filter(step => to(step.name).has(name)).map(step => column(step.name))) + 1
      columns.set(name, found)
    }
    return found
  }
  // Where the process branches, a step can stand at the end of several branches, there as "Rejecting" and "Rejecting_2": each is
  // told by the step before it, by its own name only where that does not tell them apart either.
  const alike = (step: ProcessStep) => shown.filter(other => other.capability === step.capability)
  const before = (name: string) => shown.filter(step => to(step.name).has(name)).toSorted((a, b) => column(b.name) - column(a.name))[0]?.name
  const label = (step: ProcessStep): string => {
    const last = before(step.name)
    return alike(step).length === 1 || last === undefined || alike(step).some(other => other.name !== step.name && before(other.name) === last)
      ? step.name
      : `${short(step.capability)} after ${last}`
  }
  return {
    stops: shown.map(step => ({ name: step.name, label: label(step), role: step.role, column: column(step.name), claims: of(step.role, OCCUPYING), releases: ends(step.role) }))
      .toSorted((a, b) => a.column - b.column || steps.findIndex(step => step.name === a.name) - steps.findIndex(step => step.name === b.name)),
    carriers,
    steps: new Map(steps.map(step => [step.name, step])),
    edges,
  }
}

/** What a step is called on the page: a stop by its label, any other by its name in the process. */
export function labelOf ({ stops }: Route, step: string): string {
  return stops.find(stop => stop.name === step)?.label ?? step
}

/** The steps the unit does not come to any more: only edges guarded by another outcome than it had lead there. */
function ruledOut (unit: Unit, { steps, edges }: Route): Set<string> {
  const out = new Set<string>()
  const into = new Map<string, ProcessEdge[]>()
  for (const edge of edges.filter(edge => edge.relation !== 'EndToEnd')) {
    into.set(edge.second, [...(into.get(edge.second) ?? []), edge])
  }
  // An outcome none of the step's edges names says nothing here.
  const named = new Set(edges.filter(edge => edge.outcome && short(edge.outcome) === unit.outcomes[edge.first]).map(edge => edge.first))
  const closed = (edge: ProcessEdge) => out.has(edge.first)
    || (edge.outcome !== undefined && named.has(edge.first) && short(edge.outcome) !== unit.outcomes[edge.first])
  for (let more = true; more;) {
    more = false
    for (const name of steps.keys()) {
      const edges = into.get(name) ?? []
      if (!out.has(name) && edges.length > 0 && edges.every(edge => closed(edge))) {
        out.add(name)
        more = true
      }
    }
  }
  return out
}

/** Where a unit is: ``at`` a stop, in its step; or on its way ``to`` it (``there``: it has the resource already); or past the last. */
export interface Place { kind: 'at' | 'to' | 'past', stop?: Stop, there?: boolean }

export function placeOf (unit: Unit, process: Route): Place {
  const open = new Set(unit.open.map(step => step.step))
  const done = new Set(unit.done)
  const at = process.stops.find(stop => open.has(stop.name))
  if (at) {
    return { kind: 'at', stop: at }
  }
  const out = ruledOut(unit, process)
  const ahead = process.stops.filter(stop => !done.has(stop.name) && !out.has(stop.name))
  const claimed = ahead.find(stop => stop.claims.some(claim => done.has(claim)))
  const stop = claimed ?? ahead.find(stop => stop.claims.some(claim => open.has(claim))) ?? ahead[0]
  return stop ? { kind: 'to', stop, there: stop === claimed } : { kind: 'past' }
}

/** How a unit is shown at a place, or for one of its open steps. */
export function lookOf (unit: Unit, place: Place, step?: string): 'failed' | 'plain' | 'waits' | 'step' | 'way' {
  if (unit.state !== 'running') {
    return ['releasing', 'failed'].includes(unit.state) ? 'failed' : 'plain'
  }
  const open = step ? unit.open.filter(item => item.step === step) : unit.open
  if (open.some(item => item.waits) && (step !== undefined || place.kind !== 'at')) {
    return 'waits'
  }
  return place.kind === 'at' ? 'step' : 'way'
}

/** The claims and moves around a stop, in the order of the process: those that lead to it (and to no stop before it), and those
 * that come after it and lead to none. */
export function stepsAround ({ stops, steps, edges }: Route, stop: Stop): ProcessStep[] {
  const to = reach(edges)
  const before = (step: string) => stops.filter(other => to(step).has(other.name))
  const nearest = (step: string) => {
    const ahead = before(step)
    const column = ahead.length > 0
      ? Math.min(...ahead.map(other => other.column))
      : Math.max(-1, ...stops.filter(other => to(other.name).has(step)).map(other => other.column))
    return column === stop.column && (ahead.length > 0 ? ahead.includes(stop) : to(stop.name).has(step))
  }
  const depth = (step: string) => [...steps.keys()].filter(other => to(other).has(step)).length
  return [...steps.values()].filter(step => step.name === stop.name || (stops.every(other => other.name !== step.name) && nearest(step.name))).map(step => ({ step, depth: depth(step.name) })).toSorted((a, b) => a.depth - b.depth || a.step.name.localeCompare(b.step.name)).map(({ step }) => step)
}

/** What a task of the batch is called: by what it makes, as the product's asset type says ("…/Product/VialProduct": a vial). A
 * changeover or a repair makes nothing: it is a task. */
export function nounOf ({ kind, product }: Pick<UnitsView, 'kind' | 'product'>): string {
  const words = short(product?.type).replaceAll(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase()
  return words.replace(/ product$/, '') || (kind === undefined || kind === 'production' ? 'unit' : 'task')
}

/** With its article: "a vial", "an ampoule". */
function one (noun: string): string {
  return `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`
}

/** A task by the unit it makes: "vial 3"; one not started yet, or another order's, as such. */
export function unitName (view: UnitsView, task: string | undefined, noun = nounOf(view)): string {
  const unit = view.units.find(unit => unit.task === task)
  if (unit) {
    return `${noun} ${unit.ordinal}`
  }
  return view.next.some(next => next.task === task) || Object.values(view.turns).some(tasks => tasks.includes(task ?? '')) ? `${one(noun)} not started yet` : 'another task'
}

export interface Line { key: string, unit?: Unit, text: string, since?: number, details: string[] }

/** What the store has of a condition's subjects: "FillingModule: OccupiedBy = 3f2a". */
function evidenceLines (waits: Waits): string[] {
  if (waits.for === 'turn' || !waits.evidence) {
    return []
  }
  return Array.isArray(waits.evidence)
    ? waits.evidence.map(({ subject, property, value }) => `${short(subject)}: ${short(property)} = ${typeof value === 'string' ? short(value) : value}`)
    : [`The state store does not answer: ${waits.evidence.error}`]
}

/** What each unit waits for in words, the longest wait first, and what the next one to start does. */
export function waiting (view: UnitsView, process: Route): Line[] {
  const lines: Line[] = []
  for (const unit of view.units) {
    if (unit.state === 'releasing') {
      lines.push({ key: `${unit.task} release`, unit, text: `has failed; what it holds is let go${unit.release_waits ? ` after ${unit.release_waits}` : ''}`, details: unit.error ? [unit.error] : [] })
    }
    for (const { step, resource, waits } of unit.open) {
      if (!waits || unit.state !== 'running') {
        continue
      }
      const claim = process.steps.get(step)?.capability === OCCUPYING
      let text: string
      if (waits.for === 'turn') {
        const there = view.held[waits.resource]
        const on = there && there !== unit.task ? `${unitName(view, there)} is there` : ''
        const handed = view.handed?.[waits.resource]
        const first = waits.task && waits.task !== there
          ? `waits for ${short(waits.resource)}: ${unitName(view, waits.task)} goes first${on ? `, ${on} now` : ''}`
          : `waits for ${short(waits.resource)}${on ? `: ${on}` : ''}`
        text = handed && handed.by === waits.task
          ? `waits for ${short(waits.resource)}: ${handed.given ? 'handed over to' : 'it goes to'} ${handed.by}${on ? ` once ${unitName(view, there)} is done` : ''}`
          : first
      } else if (claim) {
        const taken = Array.isArray(waits.evidence) ? waits.evidence.find(({ subject, property }) => subject === resource && short(property) === 'OccupiedBy')?.value : undefined
        const there = view.held[resource] ?? (typeof taken === 'string' ? taken : undefined)
        text = `waits for ${short(resource)}${there && there !== unit.task ? `: ${unitName(view, there)} is there` : ' to be free'}`
      } else {
        const called = labelOf(process, step)
        text = `waits until the line shows ${waits.check === 'Await' ? `what ${called} has done` : `what ${called} needs`}`
      }
      lines.push({ key: `${unit.task} ${step}`, unit, text, since: waits.since, details: evidenceLines(waits) })
    }
  }
  lines.sort((a, b) => (a.since ?? 0) - (b.since ?? 0))
  const next = view.next[0]
  const on = next?.starts_on.filter(resource => view.held[resource]).map(resource => `${short(resource)} (${unitName(view, view.held[resource])} is on it)`) ?? []
  if (on.length > 0) {
    lines.push({ key: 'next', text: `The next ${nounOf(view)} starts once it has ${on.join(' and ')}.`, details: [] })
  }
  return lines
}

/** Tasks as a list to read: the units by name, those not started yet counted at the end. */
function unitNames (view: UnitsView, tasks: string[]): string[] {
  const started = tasks.filter(task => view.units.some(unit => unit.task === task))
  const rest = tasks.length - started.length
  return [...started.map(task => unitName(view, task)), ...(rest > 0 ? [`${rest} not started yet`] : [])]
}

/** A resource of the batch: who is on it, who comes next, and whether it can be used. */
export interface ResourceRow { id: string, name: string, stop?: string, carrier: boolean, on?: string, doing?: string, next: string[], later: number, machine?: Machine, kept: boolean, handed?: Handed }

export function resourceRows (view: UnitsView, process: Route, machines: Machine[] = [], shown = 3): ResourceRow[] {
  const roles = new Map<string, string>()
  for (const unit of view.units) {
    for (const [role, resource] of Object.entries(unit.assigned)) {
      roles.set(resource, role)
    }
  }
  const ids = new Set([...roles.keys(), ...Object.keys(view.turns), ...Object.keys(view.held), ...Object.keys(view.handed ?? {})])
  const rows = [...ids].map(id => {
    const role = roles.get(id)
    const stop = process.stops.find(stop => stop.role === role && role !== undefined)
    const on = view.held[id]
    const turns = (view.turns[id] ?? []).filter(task => task !== on)
    const doing = view.units.find(unit => unit.task === on)?.open.find(step => step.resource === id && !step.waits)?.step
    return {
      id,
      name: short(id),
      stop: stop?.name,
      column: stop?.column ?? process.stops.length,
      carrier: role !== undefined && process.carriers.has(role),
      on: on && unitName(view, on),
      doing: doing && (short(process.steps.get(doing)?.capability) || doing),
      next: unitNames(view, turns.slice(0, shown)),
      later: Math.max(0, turns.length - shown),
      machine: machines.find(machine => machine.id === id),
      kept: view.keeps?.includes(id) ?? false,
      handed: view.handed?.[id],
    }
  })
  return rows.toSorted((a, b) => a.column - b.column || a.name.localeCompare(b.name, undefined, { numeric: true }))
}

const TRIGGERS: Record<string, (unit: string) => string> = {
  start: () => 'The batch starts',
  ended: unit => `${capital(unit)} has ended`,
  failure: unit => `${capital(unit)} has failed`,
  outcome: () => 'A step had another outcome than assumed',
  drift: () => 'A step takes longer than planned',
  overtaken: unit => `${capital(unit)} went ahead of the one before it`,
  window: () => 'The next ones are to be planned',
}
const RESULTS: Record<Solve['result'], (unit: string) => string> = {
  taken: () => 'taken',
  contradicted: () => 'not taken: the line had gone on otherwise meanwhile',
  superseded: unit => `not taken: ${unit} had failed or the batch was ended meanwhile`,
  none: () => 'no schedule found',
}

/** As a sentence begins. */
export function capital (text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** A schedule in words: why it was asked for, what became of it, and whose instances it changed. */
export function solveLabel (solve: Solve, view: UnitsView): { why: string, result: string, changes: string[] } {
  const unit = one(nounOf(view))
  return {
    why: TRIGGERS[solve.trigger]?.(unit) ?? solve.trigger,
    result: RESULTS[solve.result]?.(unit) ?? solve.result,
    changes: solve.changed.map(({ task, from, to }) => `${unitName(view, task)}: ${short(to)} in place of ${short(from)}`),
  }
}

/** How long: "6 s", "2 min 5 s". */
export function lasting (seconds: number): string {
  const whole = Math.max(0, Math.round(seconds))
  return whole < 60 ? `${whole} s` : `${Math.floor(whole / 60)} min ${whole % 60} s`
}
