import type { Kind, LineConfig, LineModule, Place } from './engine/config'
import type { Message, ModuleStep, Refill, RunLog, RunResult, ShuttleMove, StockNow, UnitLog } from './engine/run'
import type { Motion } from './engine/table'
import type { Real } from './useField'
import { lineRequest } from './agents'
import { dockOf, KINDS, moduleNames, PLACE_NAMES } from './engine/config'

/** A run watched while the agents' service computes it, at the wall clock's pace (aaspire-mas, ``baby/live.py``): what it
 * tells is added to the log as it comes, and a person's orders go the other way: a module unplugged, plugged in at another
 * place, reset. */

/** A module's state in a live run: see ``baby/live.py``. */
export type ModuleState = 'on' | 'unplugged' | 'starting' | 'reset' | 'homing' | 'joining' | 'no dock' | 'at the module'
export interface ModuleChange { t: number, id: string, state: ModuleState, dock: [number, number, number] }

/** What the states are called. */
export const STATES: Record<ModuleState, string> = {
  'on': 'ready',
  'unplugged': 'unplugged',
  'starting': 'starting up',
  'reset': 'waits for a reset',
  'homing': 'homing',
  'joining': 'waits for its dock',
  'no dock': 'no way to it',
  'at the module': 'the real one is not in Execute',
}

/** From power to its computer's answer, and from the reset to Execute, s: both measured on the lab's modules on 22 Dec 2026. */
export const STARTS = 48
export const HOMES = 9

export interface Said { text: string, wrong?: boolean }
interface ModuleSteps { id: string, kind: Kind, steps: ModuleStep[] }
/** What is new up to ``t``. */
export interface LiveRow {
  t: number
  units?: UnitLog[]
  moduleSteps?: ModuleSteps[]
  moves?: [shuttle: number, index: number, move: ShuttleMove][]
  messages?: Message[]
  modules?: ModuleChange[]
  stocks?: StockNow[]
  refills?: Refill[]
  docks?: RunLog['docks']
  problems?: string[]
  counts?: Record<string, number>
  said?: Said[]
  /** What is known of the real modules in the run, of each that changed. */
  real?: (Real & { id: string })[]
}
export interface Began { shuttles: { id: number, start: [number, number] }[], motion: Motion, vials: number, problems: string[] }

export type LiveOrder
  = | { do: 'speed', speed: number }
    | { do: 'pause' | 'go' }
    | { do: 'unplug' | 'reset' | 'refill' | 'short', id: string }
    | { do: 'plug', id: string, dock: [number, number, number] }
    | { do: 'add', module: object }

/** The place of a dock (none: at the robots' corner, or off the table). */
export function placeOf (kind: Kind, [x, y]: ArrayLike<number> & Iterable<number>): Place | undefined {
  return PLACE_NAMES.find(place => {
    const [there, here] = dockOf(kind, place)
    return Math.abs(there - x!) < 1 && Math.abs(here - y!) < 1
  })
}

/** A module's last change up to ``t``. */
export function changeAt ({ modules = [] }: RunLog, id: string, t: number): ModuleChange | undefined {
  return modules.findLast(change => change.id === id && change.t <= t)
}

/** Every module that has been on the line up to ``t``: at its place, or (``out``) unplugged from it. */
export interface Standing extends LineModule { id: string, out: boolean, state: ModuleState, since: number }
export function standingAt (log: RunLog, t: number): Standing[] {
  return log.moduleSteps.flatMap(({ id, kind }) => {
    const change = changeAt(log, id, t)
    const place = change && placeOf(kind, change.dock)
    return change && place ? [{ id, kind, place, state: change.state, since: change.t, out: change.state === 'unplugged' }] : []
  })
}

/** A log with nothing in it yet. */
export function emptyLog ({ shuttles, motion, problems }: Began): RunLog {
  return { docks: {}, problems, messages: [], units: [], moduleSteps: [], shuttles: shuttles.map(shuttle => ({ ...shuttle, moves: [] })), motion, modules: [] }
}

/** The log with a row added: a new one, whose long lists are the old one's, longer. */
export function grow (log: RunLog, row: LiveRow): RunLog {
  const next = { ...log }
  if (row.units) {
    next.units = [...log.units]
    for (const unit of row.units) {
      next.units[unit.n - 1] = unit
    }
  }
  if (row.modules) {
    next.modules = [...log.modules ?? [], ...row.modules]
  }
  if (row.moduleSteps) {
    next.moduleSteps = [...log.moduleSteps]
    for (const { id, kind, steps } of row.moduleSteps) {
      const i = next.moduleSteps.findIndex(module => module.id === id)
      next.moduleSteps[i === -1 ? next.moduleSteps.length : i] = { id, kind, steps, place: PLACE_NAMES[0]! }
    }
  }
  for (const [id, i, move] of row.moves ?? []) {
    const { moves } = log.shuttles.find(shuttle => shuttle.id === id)!
    moves[i] = move
  }
  for (const message of row.messages ?? []) { // told as they arrive, kept as they were sent
    let i = log.messages.length
    while (i > 0 && log.messages[i - 1]!.t > message.t) {
      i--
    }
    log.messages.splice(i, 0, message)
  }
  next.docks = row.docks ?? log.docks
  next.stocks = row.stocks ?? log.stocks
  next.refills = row.refills ?? log.refills
  next.problems = row.problems ?? log.problems
  return atTheirPlaces(next)
}

/** Its modules at the places where they stand last. */
export function atTheirPlaces (log: RunLog): RunLog {
  return {
    ...log,
    moduleSteps: log.moduleSteps.map(module => {
      const change = changeAt(log, module.id, Infinity)
      return { ...module, place: (change && placeOf(module.kind, change.dock)) ?? module.place }
    }),
  }
}

/** The line with its modules where a run left them; those unplugged at its end left out. */
export function lineAfter (line: LineConfig, log: RunLog): LineConfig {
  const names = moduleNames(line.modules)
  const modules = standingAt(log, Infinity).filter(({ out }) => !out).map(({ id, kind, place }) => ({ ...line.modules[names.indexOf(id)], kind, place }))
  return { ...line, modules }
}

/** A name for one more module of a kind. */
export function nextName (kind: Kind, taken: string[]): string {
  const { name } = KINDS[kind]
  for (let n = 1; ; n++) {
    const found = n > 1 ? `${name} ${n}` : name
    if (!taken.includes(found)) {
      return found
    }
  }
}

export interface LiveEvents {
  began: (began: Began) => void
  row: (row: LiveRow) => void
  /** The batch is done: the run in full. */
  ended: (result: RunResult) => void
  /** It broke off, or never began. */
  broke: (why: string) => void
}

/** Begins a live run of the line on the service at ``url``. */
export function watchLive (url: string, line: LineConfig, seed: number, speed: number, on: LiveEvents) {
  const socket = new WebSocket(`${url.replace(/^http/, 'ws')}/simulate/live`)
  let over = false
  const end = (tell: () => void) => {
    if (!over) {
      over = true
      socket.close()
      tell()
    }
  }
  socket.addEventListener('open', () => socket.send(JSON.stringify({ line: { ...lineRequest(line, true), live: { speed, starts: STARTS, homes: HOMES } }, seed })))
  socket.addEventListener('message', ({ data }) => {
    if (over) {
      return
    }
    const row = JSON.parse(data)
    if (row.error) {
      end(() => on.broke(row.error))
    } else if (row.result) {
      end(() => on.ended(row.result))
    } else if (row.began) {
      on.began(row.began)
    } else {
      on.row(row)
    }
  })
  socket.addEventListener('close', () => end(() => on.broke(`the simulation service (${url}) broke off`)))
  return {
    order (order: LiveOrder) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(order))
      }
    },
    close: () => end(() => {}),
  }
}
export type Watched = ReturnType<typeof watchLive>
