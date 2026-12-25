import type { Machine } from '../gateway'
import type { Reading } from '../useHealth'
import type { LineModule, Place } from './engine/config'
import type { Mark, RobotName } from './shadow'
import type { Real } from './useField'
import { stockCall } from '../gateway'
import { KINDS, RECIPE } from './engine/config'
import { marked } from './shadow'
import { STATE_NAMES, stateName } from './useField'

/** The real line's stations for the live view: of each what the simulation's service follows over OPC UA, what its own service says of its
 * health and what its agent says of its stock, as far as each of them answers. */

export interface Station {
  aas: string
  name: string
  kind: string
  place?: Place
  robot?: RobotName
  /** Where it is plugged in, or which robot it is, in words. */
  where: string
  real?: Real
  reading?: Reading
  machine?: Machine
  mark: Mark
  state: string
  /** What a person should look at. */
  troubles: string[]
}

/** A module as its own service tells of it, for when nobody follows it over OPC UA. */
export function realOf ({ service, health, error }: Reading): Real | undefined {
  const module = health?.module
  if (error || !module) {
    return undefined
  }
  const state = Number(Object.entries(STATE_NAMES).find(([, name]) => name === module.state)?.[0] ?? -1)
  const running = Object.entries(module.skills ?? {}).filter(([, state]) => state === 'Running').map(([name]) => name)
  const sensors = Object.fromEntries(Object.entries(module.inputs ?? {}).flatMap(([part, values]) => Object.entries(values).map(([name, value]) => [`${part}/${name}`, value])))
  return { aas: service.id, name: service.name, kind: service.name.replace(/\d+$/, '').toLowerCase(), connected: true, why: '', state, doing: running.find(name => name in SKILLS) ?? running[0] ?? null, took: null, sensors }
}
const SKILLS = Object.fromEntries([...Object.values(KINDS).map(({ name }) => name), 'Loading', 'Unloading', 'Rejecting'].map(name => [name, true]))

/** What is told of each module: over OPC UA where that answers, else by its own service. */
export function toldOf (followed: Real[], readings: Reading[]): Real[] {
  const said = readings.flatMap(reading => realOf(reading) ?? [])
  const known = new Set(followed.map(({ aas }) => aas))
  return [
    ...followed.map(real => real.connected ? real : { ...real, ...said.find(({ aas }) => aas === real.aas), kind: real.kind }),
    ...said.filter(({ aas }) => !known.has(aas)),
  ]
}

/** What should be looked at, the worst first. */
export function troublesOf (real?: Real, reading?: Reading, machine?: Machine): string[] {
  const found: string[] = []
  if (!real?.connected) {
    found.push(reading?.error || !reading ? 'Out of reach: neither its controller nor its service answers' : 'Its controller does not answer')
  } else if (real.state === 9 || real.state === 8) {
    found.push(`${stateName(real)}: it needs a reset`)
  }
  if (real?.connected && reading?.error) {
    found.push('Its service does not answer: nothing is known of its Pi')
  }
  if (!reading?.error) {
    found.push(...reading?.health?.problems ?? [])
  }
  if (machine?.waits_for_reset) {
    found.push('Back on the line: it waits for a reset')
  }
  for (const stock of Object.values(machine?.stock ?? {}).filter(({ calling }) => calling)) {
    found.push(stockCall({ agent: machine!.agent, stock }))
  }
  return found
}

const plain = (name: string) => name.replaceAll(/[\s_-]|module|aas$/gi, '').toLowerCase()

export interface Placed { aas: string, name: string, kind: string, where: string, place?: Place, robot?: RobotName }
/** The way of a vial. */
const FLOW = ['loading', ...RECIPE, 'unloading']
export function stationsOf (placed: Placed[], reals: Real[], readings: Reading[], machines: Machine[]): Station[] {
  const turn = ({ kind }: Placed) => FLOW.includes(kind) ? FLOW.indexOf(kind) : FLOW.length // the others last
  return placed.toSorted((a, b) => turn(a) - turn(b)).map(one => {
    const real = reals.find(({ aas }) => aas === one.aas)
    const reading = readings.find(({ service }) => service.id === one.aas)
    const machine = machines.find(({ id }) => id === one.aas) ?? machines.find(({ id, agent }) => !id && plain(agent) === plain(one.name))
    return { ...one, real, reading, machine, mark: marked(real), state: real ? stateName(real) : 'Out of reach', troubles: troublesOf(real, reading, machine) }
  })
}

/** The time from one vial to the next: the middle one of the last few, so that a pause between two batches does not count. */
const LAST = 6
export interface Cycle { every?: number, last?: number, count: number }
/** How often these make one (all of one kind: they share the vials), as long as they are followed. */
export function cycleOf (reals: Pick<Real, 'steps' | 'since'>[]): Cycle {
  const since = Math.max(...reals.map(real => real.since ?? 0))
  const ends = reals.flatMap(({ steps }) => (steps ?? []).filter(([, to, done]) => done && to >= since).map(([, to]) => to)).toSorted((a, b) => a - b)
  const recent = ends.slice(-LAST)
  const waits = recent.slice(1).map((end, i) => end - recent[i]!).toSorted((a, b) => a - b)
  const half = waits.length >> 1
  return {
    count: ends.length,
    ...(ends.length > 0 && { last: ends.at(-1) }),
    ...(waits.length > 0 && { every: waits.length % 2 ? waits[half] : (waits[half - 1]! + waits[half]!) / 2 }),
  }
}

/** The line's: that of the last thing done to a vial that is seen here. */
const ORDER = ['unloading', ...RECIPE.toReversed()]
export function lineCycle (stations: Station[]): Cycle & { at?: string } {
  for (const kind of ORDER) {
    const those = stations.flatMap(station => station.kind === kind && station.real ? [station.real] : [])
    const cycle = those.length > 0 ? cycleOf(those) : undefined
    if (cycle && cycle.count > 0) {
      return { ...cycle, at: kind.charAt(0).toUpperCase() + kind.slice(1) }
    }
  }
  return { count: 0 }
}

/** The step that sets the line's pace: the longest a vial, shared by those that do it. */
export function slowest (stations: Station[]): { name: string, seconds: number, shared: number } | undefined {
  return RECIPE.flatMap(kind => {
    const took = stations.flatMap(({ kind: its, real }) => its === kind && real?.took ? [real.took.mean] : [])
    const mean = took.reduce((sum, seconds) => sum + seconds, 0) / took.length
    return took.length > 0 ? [{ name: KINDS[kind].name, seconds: mean / took.length, shared: took.length }] : []
  }).toSorted((a, b) => b.seconds - a.seconds)[0]
}

/** The stations at the simulation's places, as a line of it. */
export function modulesOf (stations: Placed[]): LineModule[] {
  return stations.flatMap(({ kind, place, aas }) => place && kind in KINDS ? [{ kind: kind as LineModule['kind'], place, aas }] : [])
}

/** How long ago, in words. */
export function ago (seconds: number): string {
  if (seconds < 60) {
    return `${Math.max(0, Math.round(seconds))} s ago`
  }
  return seconds < 3600 ? `${Math.round(seconds / 60)} min ago` : `${Math.round(seconds / 3600)} h ago`
}
