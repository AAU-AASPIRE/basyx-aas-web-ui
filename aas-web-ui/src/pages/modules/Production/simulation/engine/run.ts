import type { ModuleChange } from '../live'
import type { DockPose, Kind, LineConfig, LineModule, Network, StepTime } from './config'
import type { Process, Scheduled } from './des'
import type { Dock, Layout } from './layout'
import type { Hold, Motion, Move } from './table'
import { AGENTS_WAYS, COLUMNS, dockOf, ENDS, KINDS, lacks, moduleNames, NETWORKS, ROWS } from './config'
import { Signal, Simulation, Streams } from './des'
import { layOut } from './layout'
import { headingOf, Table } from './table'

/** The line as discrete events: a product agent per vial, a resource agent per module, the table's transport agent, and every
 * message between them. The rules are those of aaspire-mas (protocols/planning.py, bookings.py, quotes.py, cnp.py and
 * baby/transport_agent.py), simplified: shuttles are routed one after another, only the next step is booked, a fault comes
 * before a step starts, loading and unloading take a fixed time. */

/** Between two vials at a module; the travel quoted beyond the quickest way; the share a switch of module has to save. */
const CHANGEOVER = 3
const SLACK = 1.3
const SWITCH_SHARE = 0.05
/** How long a travel quote holds. */
const QUOTE_HOLDS = 10
/** How often a vial gives way before it keeps its booking. */
const GIVES_WAY = 3

export interface Message { t: number, delay: number, from: string, to: string, type: string, lost: boolean }
/** ``open``: under way in a live run, ``t1`` when it will end; ``cut``: broken off at ``t1`` as its module was unplugged, else done at
 * ``to``. */
export interface ModuleStep { unit: number, t0: number, t1: number, fault?: boolean, open?: boolean, cut?: boolean, to?: number }
/** ``topUp``: which one it is of a vial that was filled short. */
export interface UnitStep { kind: Kind, at: string, t0: number, t1: number, open?: boolean, topUp?: number }
/** Somebody at a module, refilling it. */
export interface Refill { at: string, stock: string, by: string, t0: number, t1: number }
/** What a module has left, and who comes to refill it. */
export interface StockNow { id: string, stock: string, left: number, capacity: number, low: number, coming?: { by: string, at: number } }
export interface UnitLog { n: number, shuttle: number, t0: number, t1: number | null, steps: UnitStep[], loads?: [number, number], unloads?: [number, number], rejected: boolean, givenUp?: boolean }
/** ``corner``, ``radius``: driven through without stopping, round a corner this wide (the agents' table). */
export interface ShuttleMove { t0: number, t1: number, a: [number, number], b: [number, number], h: number, g: number, corner?: [number, number], radius?: number }
/** A run in full, to be played. */
export interface RunLog {
  docks: Record<string, DockPose>
  problems: string[]
  messages: Message[]
  units: UnitLog[]
  moduleSteps: { id: string, kind: Kind, place: LineModule['place'], steps: ModuleStep[] }[]
  shuttles: { id: number, start: [number, number], moves: ShuttleMove[] }[]
  motion: Motion
  /** Of a live run: every change of a module, where it stands and whether it is plugged in. */
  modules?: ModuleChange[]
  /** Of the agents' runs with stocks: every refill; and of a live run what is left now. */
  refills?: Refill[]
  stocks?: StockNow[]
}
export interface ModuleUse { id: string, kind: Kind, place: LineModule['place'], used: number, done: number, down: number }
/** What the real agents decided in a run: plans made, bookings given up for a vial above, modules changed on the way, bookings
 * missed, shuttles held up; and the shuttles that would have touched. */
export interface AgentsDid { plans: number, gaveWay: number, switched: number, late: number, heldUp: number, collisions: number }
/** Where a vial's time goes, in seconds. */
export interface Parts { work: number, handling: number, move: number, wait: number, talk: number }
export interface RunResult {
  ok: boolean
  why: string
  seed: number
  /** The batch's time in seconds, vials made well per hour, and the same without the batch's start and end. */
  span: number
  rate: number
  steady: number
  /** A vial's time on the line, and between filled and stoppered. */
  flow: number
  exposed: number
  parts: Parts
  modules: ModuleUse[]
  messages: number
  /** Of the services' runs only: what the real agents decided, the vials given up, what is not good about the table's layout,
   * and how long the run took to compute, s. */
  agents?: AgentsDid
  givenUp?: number
  problems?: string[]
  computing?: number
  /** Of the agents' runs with stocks: trips made to the line, the refills, and the seconds each module stood empty. */
  refills?: { trips: number, stays: Refill[], empty: Record<string, number> }
  log?: RunLog
}

type Key = number[]
interface Booking { unit: Unit, key: Key, start: number, end: number, started?: boolean }
interface Module { id: string, kind: Kind, place: LineModule['place'], time: StepTime, faultEvery: number, repair: number, dock: Dock, bookings: Booking[], steps: ModuleStep[], busy: number, done: number, down: number, downUntil: number, learned: number | null }
interface Quote { module: Module, seconds: number, busy: [number, number][] }
interface Planned { module: Module, start: number, travel: number, seconds: number, load: number, finish: number }
interface Goal { dock: Dock | null, start: number, there: Signal }
interface Shuttle { id: number, n: number, h: number, t: number, way: Move[], moves: Move[], holds: Hold[], length: number, goal: Goal | null, left?: { node: number, t: number }, arrival?: Scheduled }
interface Unit extends UnitLog { id: string, on?: Shuttle, talk: number, work: number, quoted: number, open: number, exposed: number, legs: [number, number][] }

/** Whether a comes before b: the first number that differs is less. */
function above (a: Key, b: Key): boolean {
  for (const [i, value] of a.entries()) {
    if (value !== b[i]) {
      return value < b[i]!
    }
  }
  return false
}
const round = (value: number) => Math.round(value * 1e6) / 1e6

const tables = new Map<string, Table>()
const layouts = new Map<string, Layout>()

/** The table, its docks and its layout for a line (kept: a search asks for the same again). */
function plant (config: LineConfig): { table: Table, docks: Record<string, Dock>, layout: Layout } {
  const motion = JSON.stringify(config.motion)
  let table = tables.get(motion)
  if (!table) {
    table = new Table(COLUMNS, ROWS, config.motion)
    tables.set(motion, table)
  }
  const names = moduleNames(config.modules)
  const at: [string, DockPose][] = [
    ['Infeed', ENDS.Infeed],
    ['Outfeed', ENDS.Outfeed],
    ...(config.reject > 0 ? [['Reject', ENDS.Reject] as [string, DockPose]] : []),
    ...config.modules.map((module, i) => [names[i]!, dockOf(module.kind, module.place)] as [string, DockPose]),
  ]
  const docks = Object.fromEntries(at.map(([name, [x, y, rz]]) => [name, { node: table.node(x, y), h: headingOf(rz), at: [x, y, rz] } as Dock]))
  const key = JSON.stringify([motion, Object.entries(docks).map(([name, dock]) => [name, dock.node]), config.shuttles])
  let layout = layouts.get(key)
  if (!layout) {
    layout = layOut(table, docks, config.shuttles)
    if (layouts.size > 5000) {
      layouts.clear()
    }
    layouts.set(key, layout)
  }
  return { table, docks, layout }
}

function failed (seed: number, why: string): RunResult {
  return { ok: false, why, seed, span: 0, rate: 0, steady: 0, flow: 0, exposed: 0, parts: { work: 0, handling: 0, move: 0, wait: 0, talk: 0 }, modules: [], messages: 0 }
}

/** One batch on a line. The same seed gives the same run. ``log``: with everything that happened. */
export function run (given: LineConfig, seed = 1, log = false): RunResult {
  const config = given.control === 'scheduler' ? { ...given, ...AGENTS_WAYS } : given
  const missing = lacks(config)
  if (missing.length > 0) {
    return failed(seed, missing[0]!)
  }
  const { table, docks, layout } = plant(config)
  if (1 + layout.queue.length + layout.waiting.length < config.shuttles) {
    return failed(seed, layout.problems[0]!)
  }
  const network: Network = NETWORKS[config.network]
  // The model has one central controller: for the lab's scheduler it is a rough estimate.
  const central = config.control !== 'agents'
  const sim = new Simulation(seed)
  const { rng } = sim
  const streams = new Streams(seed)

  // Messages ----------------------------------------------------------------------------------------------------

  const messages: Message[] = []
  let sent = 0

  /** A message on its way: ``arrives`` is called when it is there; one that is lost never is. */
  function send (from: string, to: string, type: string, delay: readonly [number, number], arrives: () => void, counts = true) {
    if (counts) {
      sent++
    }
    const lost = network.loss > 0 && rng.next() < network.loss
    const seconds = rng.delay(delay)
    if (log) {
      messages.push({ t: sim.now, delay: seconds, from, to, type, lost })
    }
    if (!lost) {
      sim.after(seconds, arrives)
    }
  }

  /** One agent asks another and waits for its answer, again when none came in time. */
  function* ask<T> (from: string, to: string, type: string, reply: string, answer: () => T): Process<T> {
    for (;;) {
      const got = new Signal<[T]>()
      send(from, to, type, network.orders, () => {
        const value = answer()
        send(to, from, reply, network.orders, () => got.fire([value]))
      })
      const [which, value] = yield sim.first(got, network.timeout)
      if (which === 0) {
        return value[0]
      }
    }
  }

  /** A question to every resource agent (one message, published once): the answers that came before all had answered or the
   * time was up. */
  function* everybody<T> (from: string, answer: (module?: Module) => T): Process<T[]> {
    const got = new Signal()
    const answers: T[] = []
    let left = agents.length
    for (const [i, agent] of agents.entries()) {
      send(from, agent.id, 'queryRef', network.answers, () => {
        const value = answer(agent.module)
        send(agent.id, from, 'inform', network.answers, () => {
          answers.push(value)
          if (--left === 0) {
            got.fire()
          }
        })
      }, i === 0)
    }
    yield network.loss > 0 ? sim.first(got, network.timeout) : got
    return answers
  }

  /** A message nobody answers: waited for until it is there. */
  function* tell (from: string, to: string, type: string): Process {
    const got = new Signal()
    send(from, to, type, network.orders, () => got.fire())
    yield network.loss > 0 ? sim.first(got, network.timeout) : got
  }

  // The modules, each with its resource agent and its bookings ----------------------------------------------------

  const names = moduleNames(config.modules)
  const modules: Module[] = config.modules.map((module, i) => ({
    id: names[i]!,
    kind: module.kind,
    place: module.place,
    time: module.time ?? KINDS[module.kind].time,
    faultEvery: module.faultEvery ?? 0,
    repair: module.repair ?? 60,
    dock: docks[names[i]!]!,
    bookings: [],
    steps: [],
    busy: 0,
    done: 0,
    down: 0,
    downUntil: 0,
    learned: null,
  }))
  const agents: { id: string, module?: Module }[] = [
    ...modules.map(module => ({ id: module.id, module })),
    ...['Loading', 'Unloading', ...(docks.Reject ? ['Rejecting'] : []), 'Table'].map(id => ({ id })),
  ]

  /** How long its skill took lately. */
  const expected = (module: Module) => module.learned ?? module.time.mean
  const unbook = (module: Module, unit: Unit) => {
    module.bookings = module.bookings.filter(booking => booking.unit !== unit)
  }
  /** Whether a booking overlaps one of a vial above it. */
  const clash = (module: Module, booking: Booking) => module.bookings.some(other => other.unit !== booking.unit
    && other.start < booking.end + CHANGEOVER && booking.start - CHANGEOVER < other.end && above(other.key, booking.key))

  function book (planned: Planned, unit: Unit, key: Key): boolean {
    unbook(planned.module, unit)
    const booking = { unit, key, start: planned.start, end: planned.start + planned.seconds }
    planned.module.bookings.push(booking)
    return clash(planned.module, booking)
  }

  /** What a module offers a vial: when it is taken by others that do not give way to it; nothing while it is stopped. */
  function quote (module: Module, unit: Unit, key: Key): Quote | null {
    if (module.downUntil > sim.now) {
      return null
    }
    const busy = module.bookings.filter(booking => booking.unit !== unit && (booking.started || booking.start <= sim.now || above(booking.key, key)))
      .map(booking => [booking.start - CHANGEOVER, booking.end + CHANGEOVER] as [number, number])
      .toSorted((a, b) => a[0] - b[0])
    return { module, seconds: expected(module), busy }
  }
  function earliest ({ busy, seconds }: Quote, from: number): number {
    let start = from
    for (const [a, b] of busy) {
      if (a < start + seconds && start < b) {
        start = Math.max(start, b)
      }
    }
    return start
  }

  /** The module's skill, run. False when it stopped for a fault first: the vial is as it was. */
  function* perform (module: Module, unit: Unit): Process<boolean> {
    const { faultEvery, repair, time } = module
    if (faultEvery > 0 && streams.of(`${module.id}fault`).next() < 1 / faultEvery) {
      module.downUntil = sim.now + repair
      module.steps.push({ unit: unit.n, t0: sim.now, t1: module.downUntil, fault: true })
      unbook(module, unit)
      yield 0.2
      return false
    }
    const t0 = sim.now
    const seconds = Math.max(0.3 * time.mean, time.mean + time.spread * streams.of(module.id).normal())
    const booking = module.bookings.find(booking => booking.unit === unit)
    if (booking) {
      booking.started = true
      booking.end = Math.max(booking.end, t0 + expected(module))
    }
    yield seconds
    unbook(module, unit)
    module.busy += seconds
    module.done++
    module.steps.push({ unit: unit.n, t0, t1: sim.now })
    module.learned = module.learned === null ? seconds : 0.7 * module.learned + 0.3 * seconds
    return true
  }

  // The table: its shuttles, routed one after another round what the others hold -----------------------------------

  const infeed = docks.Infeed!
  const aside = [...layout.queue, ...layout.waiting]
  const starts = [infeed.node, ...aside]
  const dockNodes = new Set(Object.values(docks).map(dock => dock.node))
  const shuttles: Shuttle[] = Array.from({ length: config.shuttles }, (_, i) => ({ id: i + 1, n: starts[i]!, h: 0, t: 0, way: [], moves: [], holds: table.holds(starts[i]!, 0, []), length: 0, goal: null }))
  const free = [...shuttles]
  const wanted: Signal[] = []
  /** Shuttles with a goal and no way to it yet. */
  const waiting: Shuttle[] = []

  const held = (me: Shuttle) => shuttles.flatMap(shuttle => shuttle === me ? [] : shuttle.holds)
  const taken = (node: number, me: Shuttle) => shuttles.some(shuttle => shuttle !== me && shuttle.n === node)
  const leaving = (node: number, me: Shuttle) => shuttles.some(shuttle => shuttle !== me && shuttle.left?.node === node && shuttle.left.t > sim.now + 1e-6)
  const noLongerWaits = (shuttle: Shuttle) => {
    const i = waiting.indexOf(shuttle)
    if (i !== -1) {
      waiting.splice(i, 1)
    }
  }

  /** A shuttle cut loose to be sent elsewhere: the moves it has not begun are taken back. */
  function cut (shuttle: Shuttle) {
    const i = shuttle.way.findIndex(move => move.t0 > sim.now)
    if (i !== -1) {
      const undone = shuttle.way.splice(i)
      shuttle.n = undone[0]!.a
      shuttle.h = undone[0]!.h
      shuttle.moves.splice(shuttle.moves.length - undone.length)
      shuttle.length -= table.length(undone)
      sim.cancel(shuttle.arrival)
    }
    shuttle.t = Math.max(sim.now, shuttle.way.at(-1)?.t1 ?? 0)
  }

  /** A shuttle sent along a way (none: it stays), and what it holds from now on. */
  function drive (shuttle: Shuttle, way: Move[]) {
    const from = shuttle.n
    const t0 = shuttle.t
    const under = shuttle.way.filter(move => move.t1 > sim.now)
    shuttle.way = [...under, ...way]
    shuttle.moves.push(...way)
    shuttle.length += table.length(way)
    const last = way.at(-1)
    if (last) {
      shuttle.n = last.b
      shuttle.h = last.g
      shuttle.t = last.t1
      if (dockNodes.has(from)) {
        shuttle.left = { node: from, t: way[0]!.t1 }
        sim.at(way[0]!.t1 + 1e-5, dispatch)
      }
    }
    shuttle.holds = [...(under.length > 0 ? table.holds(under[0]!.a, sim.now, under).slice(0, -1) : []), ...table.holds(from, t0, way)]
  }

  /** The places to stand aside, free ones, the least way there and on from it first. */
  function places (shuttle: Shuttle, to: Dock | null): number[] {
    return aside.filter(node => !taken(node, shuttle))
      .map(node => [table.time(shuttle.n, shuttle.h, node, null) + (to ? table.time(node, null, to.node, to.h) : (layout.queue.length === 0 || layout.queue.includes(node) ? 0 : 5)), node] as const)
      .toSorted((a, b) => a[0] - b[0])
      .map(([, node]) => node)
  }
  function standAside (shuttle: Shuttle, to: Dock | null): boolean {
    for (const node of places(shuttle, to).slice(0, 4)) {
      cut(shuttle)
      const way = table.route(shuttle.n, shuttle.h, shuttle.t, node, null, held(shuttle))
      drive(shuttle, way ?? [])
      if (way) {
        return true
      }
    }
    return false
  }

  /** Sends whoever can go, the first booked first; one that stands on a dock in the way is sent aside. */
  function dispatch () {
    for (let moved = true; moved;) {
      moved = false
      // Over a copy: whoever is sent off leaves the list meanwhile.
      for (const shuttle of waiting.toSorted((a, b) => a.goal!.start - b.goal!.start || a.id - b.id)) {
        const goal = shuttle.goal!
        const { dock } = goal
        if (!dock) { // home: to the queue if there is one, or anywhere aside
          if (aside.includes(shuttle.n) || shuttle.n === infeed.node) {
            noLongerWaits(shuttle)
            shuttle.goal = null
          } else if (standAside(shuttle, null)) {
            noLongerWaits(shuttle)
            shuttle.goal = null
            moved = true
          }
          continue
        }
        if (!taken(dock.node, shuttle) && !leaving(dock.node, shuttle)) {
          const { n, h, t, holds, length } = shuttle
          const before = { n, h, t, holds, length, way: [...shuttle.way], moves: [...shuttle.moves] }
          cut(shuttle)
          const way = table.route(shuttle.n, shuttle.h, shuttle.t, dock.node, dock.h, held(shuttle))
          if (way) {
            noLongerWaits(shuttle)
            drive(shuttle, way)
            moved = true
            shuttle.arrival = sim.at(shuttle.t, () => {
              if (shuttle.goal === goal) {
                shuttle.goal = null
                goal.there.fire(true)
              }
            })
            continue
          }
          Object.assign(shuttle, before) // no way there yet: it goes on with what it was doing
        }
        if (dockNodes.has(shuttle.n) && shuttle.n !== dock.node && shuttle.t <= sim.now + 1e-9) {
          moved = standAside(shuttle, dock) || moved
        }
      }
    }
  }

  function sendTo (shuttle: Shuttle, dock: Dock | null, start: number): Signal {
    const there = new Signal()
    shuttle.goal = { dock, start, there }
    if (!waiting.includes(shuttle)) {
      waiting.push(shuttle)
    }
    dispatch()
    return there
  }
  function release (shuttle: Shuttle) {
    free.push(shuttle)
    const next = wanted.shift()
    if (next) {
      next.fire()
    } else {
      sendTo(shuttle, null, Infinity)
    }
  }
  const nearest = (): Shuttle | undefined => free.map(shuttle => ({ shuttle, time: table.time(shuttle.n, shuttle.h, infeed.node, 0) }))
    .toSorted((a, b) => a.time - b.time || a.shuttle.id - b.shuttle.id)[0]
    ?.shuttle

  // A vial's product agent ------------------------------------------------------------------------------------------

  const { recipe } = config
  const quickest = (kind: Kind) => Math.min(...modules.filter(module => module.kind === kind).map(module => module.time.mean))
  const remaining = (from: number) => recipe.slice(from).reduce((sum, kind) => sum + quickest(kind), 0)

  /** A vial's place among the others at a step: with the state rule, filled and open vials first. */
  function keyOf (unit: Unit, step: number): Key {
    if (config.rule === 'fifo') {
      return [1, 0, unit.t0, unit.n]
    }
    const before = recipe.slice(0, step)
    const rank = before.includes('stoppering') ? 2 : (before.includes('filling') ? 0 : 1)
    return [rank, remaining(step), unit.t0, unit.n]
  }

  /** The time spent on a talk is counted as the vial's. */
  function* talk<T> (unit: Unit, process: Process<T>): Process<T> {
    const t = sim.now
    const value: T = yield* process
    unit.talk += sim.now - t
    return value
  }

  type From = Pick<Dock, 'node' | 'h'>
  const travel = (from: From, to: Dock) => SLACK * table.time(from.node, from.h, to.node, to.h)

  /** What a choice costs by the policy: the later numbers count when the earlier ones are the same. */
  function costOf (way: Planned[]): Key {
    const sum = (of: 'travel' | 'seconds' | 'load') => way.reduce((total, step) => total + step[of], 0)
    const rest = [way.at(-1)!.finish, sum('travel'), sum('load')]
    const first = { 'earliest-finish': [], 'nearest': [sum('travel')], 'fastest': [sum('seconds')], 'least-loaded': [sum('load')] }[config.policy]
    return [-way.length, ...first, ...rest].map(value => round(value))
  }

  /** Quotes for the next steps, and the module for the next one by the policy over all of them. */
  function* plan (unit: Unit, step: number, offset: number, from: From): Process<Planned | null> {
    const ahead = recipe.slice(step, step + 1 + config.lookAhead)
    const keys = ahead.map((_, j) => keyOf(unit, step + j))
    const quotes: Quote[][] = []
    if (central) {
      for (const [j, kind] of ahead.entries()) {
        quotes.push(modules.filter(module => module.kind === kind).map(module => quote(module, unit, keys[j]!)).filter(found => found !== null))
      }
    } else {
      if (sim.now >= unit.quoted) {
        yield* ask(unit.id, 'Table', 'queryRef', 'inform', () => 0)
        unit.quoted = sim.now + QUOTE_HOLDS
      }
      const asked = ahead.map((kind, j) => sim.spawn(everybody(unit.id, module => module?.kind === kind ? quote(module, unit, keys[j]!) : null)))
      for (const answers of asked) {
        quotes.push(((yield answers) as (Quote | null)[]).filter(found => found !== null))
      }
      yield rng.delay(network.think)
    }

    let best: { cost: Key, first: Planned } | undefined
    function look (j: number, t: number, at: From, way: Planned[]) {
      const fits = quotes[j] ?? []
      if (fits.length === 0) {
        if (way.length > 0) {
          const cost = costOf(way)
          if (!best || above(cost, best.cost)) {
            best = { cost, first: way[0]! }
          }
        }
        return
      }
      for (const found of fits) {
        const { module, seconds, busy } = found
        const ride = travel(at, module.dock)
        const start = earliest(found, t + ride)
        look(j + 1, start + seconds, module.dock, [...way, { module, start, travel: ride, seconds, load: busy.length, finish: start + seconds }])
      }
    }
    look(0, sim.now + offset, from, [])
    return best?.first ?? null
  }

  /** Planned and booked: the next step's module; planned again when a vial above this one has the same time. */
  function* settle (unit: Unit, step: number, offset: () => number, from: From): Process<Planned> {
    for (let tries = 0; ; tries++) {
      const planned: Planned | null = yield* plan(unit, step, offset(), from)
      if (!planned) {
        yield 1
        tries = 0
        continue
      }
      const { module } = planned
      const key = keyOf(unit, step)
      if (central) {
        if (book(planned, unit, key) && tries < GIVES_WAY) {
          unbook(module, unit)
          continue
        }
        return planned
      }
      const over: boolean = yield* ask(unit.id, module.id, 'book', 'agree', () => book(planned, unit, key))
      if (over && tries < GIVES_WAY) {
        unbook(module, unit)
        continue
      }
      return planned
    }
  }

  /** A leg or a step ordered, and said to be done. */
  function* order (unit: Unit, to: string): Process {
    if (central) {
      yield* ask('Controller', to, 'order', 'accepted', () => 0)
    } else {
      yield* ask(unit.id, to, 'callForProposal', 'proposal', () => 0)
      yield* tell(unit.id, to, 'acceptProposal')
    }
  }
  const done = (unit: Unit, by: string) => tell(by, central ? 'Controller' : unit.id, central ? 'done' : 'informConfirm')

  function* ride (unit: Unit, there: Signal): Process {
    const t = sim.now
    yield there
    unit.legs.push([t, sim.now])
  }

  function* product (unit: Unit): Process {
    unit.t0 = sim.now
    if (!central) {
      yield* talk(unit, everybody(unit.id, () => 0))
    }
    const toInfeed = () => {
      const shuttle = unit.on ?? nearest()
      return config.load + (shuttle ? travel({ node: shuttle.n, h: shuttle.h }, infeed) : 0)
    }
    let planned: Planned = yield* talk(unit, settle(unit, 0, toInfeed, infeed))
    if (free.length === 0) {
      const one = new Signal()
      wanted.push(one)
      yield one
    }
    const shuttle = nearest()!
    free.splice(free.indexOf(shuttle), 1)
    unit.on = shuttle
    unit.shuttle = shuttle.id
    noLongerWaits(shuttle)
    shuttle.goal = null

    let step = 0
    while (step < recipe.length) {
      yield* talk(unit, order(unit, 'Table'))
      if (!unit.loads) {
        yield* ride(unit, sendTo(shuttle, infeed, unit.n))
        unit.loads = [sim.now, sim.now + config.load]
        yield config.load
      }
      const here = () => ({ node: shuttle.n, h: shuttle.h })
      const { module } = planned
      const there = sendTo(shuttle, module.dock, 1e4 + planned.start)
      const underWay = () => shuttle.n === module.dock.node
      if (!there.fired && !underWay()) {
        // Held up, the dock being taken: another module, if it finishes the step clearly sooner.
        const other: Planned | null = yield* talk(unit, plan(unit, step, 0, here()))
        if (other && other.module !== module && !underWay() && shuttle.goal
          && other.finish - sim.now < (1 - SWITCH_SHARE) * (Math.max(planned.start, sim.now) + planned.seconds - sim.now)) {
          if (central) {
            unbook(module, unit)
          } else {
            yield* talk(unit, ask(unit.id, module.id, 'cancel', 'agree', () => unbook(module, unit)))
          }
          if (shuttle.goal) {
            planned = yield* talk(unit, settle(unit, step, () => 0, here()))
            shuttle.goal = null
            noLongerWaits(shuttle)
            cut(shuttle)
            drive(shuttle, [])
            continue
          }
          book(planned, unit, keyOf(unit, step)) // it could go after all
        }
      }
      yield* ride(unit, there)
      yield* talk(unit, done(unit, 'Table'))
      yield* talk(unit, order(unit, module.id))
      const t = sim.now
      const finished: boolean = yield* perform(module, unit)
      yield* talk(unit, done(unit, module.id))
      if (finished) {
        const kind = recipe[step]!
        unit.work += sim.now - t
        unit.steps.push({ kind, at: module.id, t0: t, t1: sim.now })
        if (kind === 'filling') {
          unit.open = sim.now
        }
        if (kind === 'stoppering' && unit.open) {
          unit.exposed = sim.now - unit.open
          unit.open = 0
        }
        if (kind === 'inspection' && config.reject > 0 && streams.of('verdict').next() < config.reject) {
          unit.rejected = true
          break
        }
        step++
      }
      if (step < recipe.length) {
        planned = yield* talk(unit, settle(unit, step, () => 0, module.dock))
      }
    }
    yield* talk(unit, order(unit, 'Table'))
    yield* ride(unit, sendTo(shuttle, (unit.rejected ? docks.Reject : undefined) ?? docks.Outfeed!, 0))
    unit.unloads = [sim.now, sim.now + config.unload]
    yield config.unload
    yield* talk(unit, done(unit, 'Table'))
    unit.t1 = sim.now
    finishedUnits++
    release(shuttle)
    admit()
  }

  // The batch ---------------------------------------------------------------------------------------------------------

  const units: Unit[] = []
  let finishedUnits = 0
  let lastIn = -1
  /** As many vials on the line as there are shuttles. */
  function admit () {
    while (units.length < config.vials && units.length - finishedUnits < config.shuttles) {
      const n = units.length + 1
      const unit: Unit = { n, id: `Vial ${n}`, shuttle: 0, t0: 0, t1: null, steps: [], rejected: false, talk: 0, work: 0, quoted: -1, open: 0, exposed: 0, legs: [] }
      units.push(unit)
      lastIn = Math.max(sim.now, lastIn + 0.08)
      sim.at(lastIn, () => void sim.spawn(product(unit)))
    }
  }
  admit()
  sim.run(3600 + 300 * config.vials, () => finishedUnits === config.vials)

  // What came of it -----------------------------------------------------------------------------------------------------

  const ok = finishedUnits === config.vials
  const whole = units.filter(unit => unit.t1 !== null)
  const mean = (of: (unit: Unit) => number) => whole.length > 0 ? whole.reduce((sum, unit) => sum + of(unit), 0) / whole.length : 0
  const ends = whole.map(unit => unit.t1!).toSorted((a, b) => a - b)
  const span = ok ? ends.at(-1)! : sim.now
  const first = Math.min(config.shuttles, ends.length - 1)
  const flow = mean(unit => unit.t1! - unit.t0)
  const work = mean(unit => unit.work)
  const talked = mean(unit => unit.talk)
  const handling = config.load + config.unload
  const move = mean(unit => unit.legs.reduce((sum, [a, b]) => sum + unit.on!.moves.reduce((moving, { t0, t1 }) => moving + Math.max(0, Math.min(t1, b) - Math.max(t0, a)), 0), 0))
  const wait = Math.max(0, flow - work - handling - talked - move)
  const point = (node: number): [number, number] => [table.x(node), table.y(node)]
  return {
    ok,
    why: ok ? '' : (sim.idle ? 'the shuttles are in each other\'s way: nobody can go on' : `not finished after ${Math.round(sim.now / 60)} minutes`),
    seed,
    span,
    rate: ok ? 3600 * whole.filter(unit => !unit.rejected).length / span : 0,
    steady: ok && ends.length > first + 1 ? 3600 * (ends.length - 1 - first) / (ends.at(-1)! - ends[first]!) : 0,
    flow,
    exposed: mean(unit => unit.exposed),
    parts: { work, handling, move: flow - work - handling - talked - wait, wait, talk: talked },
    modules: modules.map(({ id, kind, place, busy, done, steps }) => ({
      id,
      kind,
      place,
      used: busy / span,
      done,
      down: steps.filter(step => step.fault).reduce((sum, step) => sum + Math.min(step.t1, span) - step.t0, 0) / span,
    })),
    messages: sent,
    ...(log
      ? {
          log: {
            docks: Object.fromEntries(Object.entries(docks).map(([name, dock]) => [name, dock.at])),
            problems: layout.problems,
            messages,
            units: units.map(({ n, shuttle, t0, t1, steps, loads, unloads, rejected }) => ({ n, shuttle, t0, t1, steps, loads, unloads, rejected })),
            moduleSteps: modules.map(({ id, kind, place, steps }) => ({ id, kind, place, steps })),
            shuttles: shuttles.map((shuttle, i) => ({ id: shuttle.id, start: point(starts[i]!), moves: shuttle.moves.map(({ t0, t1, a, b, h, g }) => ({ t0, t1, a: point(a), b: point(b), h, g })) })),
            motion: table.motion,
          },
        }
      : {}),
  }
}
