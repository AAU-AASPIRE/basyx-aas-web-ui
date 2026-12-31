import type { BoardModule, BoardShuttle } from '../components/TableBoard.vue'
import type { Pose } from '../configure/model'
import type { TableLayout } from '../live'
import type { Option } from '../story/story'
import { moduleBase } from '../configure/model'
import { moduleKind } from '../frames'
import { upperFirst } from '../simulation/format'
import { poseAt } from '../story/story'

/** What the page for an audience tells of the line: where each vial is and what has been done to it, and in plain words
 * what the agents decide, from their trace (aaspire-mas), live or from a recorded batch
 * (``python -m aaspire_mas.line.story --batch``). */

/** An entry of the agents' trace, live (Zenoh) or recorded: what this page reads of it. */
export interface Entry {
  time: number
  agent: string
  kind: string
  event?: string
  what?: string
  step?: string
  resource?: string
  outcome?: string
  state?: string
  why?: string
  skill?: string
  shuttle?: number
  chosen?: unknown
  alternatives?: unknown[]
  plan?: unknown[]
  results?: Record<string, unknown>
}

export interface Recording {
  entries: Entry[]
  shuttles: Record<string, number[][]>
  end: number
  table: Record<string, unknown>
  docks: Record<string, number[]>
}

export interface Stop { step: string, by: string }

export type Phase = 'waiting' | 'moving' | 'working' | 'good' | 'rejected'

export interface Product {
  agent: string
  name: string
  phase: Phase
  /** Steps done on it, the one it goes to or is at, and those it plans after that. */
  done: Stop[]
  now?: Stop
  ahead: Stop[]
  shuttle?: number
  since: number
  ended?: number
}

export interface Headline {
  time: number
  kind: 'choice' | 'fault' | 'back' | 'reject' | 'finished' | 'skill'
  title: string
  text: string
  /** The product it is about, by its agent. */
  product?: string
  /** The modules weighed, the agent chosen, all by the names shown. */
  options?: Option[]
  chosen?: string
  /** The agents weighed, as the bus calls them: where they stand is drawn. */
  agents?: string[]
  winner?: string
}

/** ``down``: the modules that have stopped; ``good`` and ``rejected``: how many products ended so. */
export interface Audience { products: Product[], headlines: Headline[], down: string[], good: number, rejected: number }

export const nothingYet = (): Audience => ({ products: [], headlines: [], down: [], good: 0, rejected: 0 })

const HEADLINES = 30
/** Products shown: those under way, and the last that ended. */
const PRODUCTS = 12

/** An agent by the name of what it stands for: ``stoppering2module``, ``StopperingModule2`` and ``stoppering-2`` are
 * Stoppering 2, ``vial2ml-4`` and ``vial-4`` Vial 4. */
export function shownName (agent: string): string {
  const product = /^(vial|cartridge|syringe|prefilledsyringe)[^-]*-(\d+)$/i.exec(agent)
  if (product) {
    return `${upperFirst(product[1]!.toLowerCase().replace('prefilled', ''))} ${product[2]}`
  }
  const text = agent.replace(/module/i, '').replace(/aas$/i, '')
  const number = /\d+$/.exec(text)?.[0] ?? ''
  const name = upperFirst(text.slice(0, text.length - number.length).replace(/-$/, ''))
  return number ? `${name} ${number}` : name
}

const kindOf = (agent: string): string => shownName(agent).replace(/ \d+$/, '')
/** The step as a person calls it: the inspection's skill is Capture. */
const stepName = (step = ''): string => step === 'Capture' ? 'Inspection' : upperFirst(step.replace(/^to[: ]/, ''))
const seconds = (value: number): string => `${Math.round(value)} s`

function options (found: unknown[] | undefined): Option[] {
  return (found ?? []).filter((item): item is Option => !!item && typeof item === 'object' && typeof (item as Option).agent === 'string' && Number.isFinite((item as Option).finish))
}

/** What the audience knows after ``entry``: ``now`` itself when the entry says nothing to them. */
export function told (now: Audience, entry: Entry): Audience {
  const what = entry.event ?? entry.what ?? ''
  switch (`${entry.kind} ${what}`) {
    case 'unit admitted': {
      return product(now, entry, () => ({}))
    }
    case 'decision next step': {
      return decided(now, entry)
    }
    case 'transport accepted': {
      return product(now, entry, () => ({ phase: 'moving', shuttle: entry.shuttle }))
    }
    case 'step accepted': {
      return product(now, entry, found => ({ phase: 'working', now: { step: stepName(entry.step), by: shownName(entry.resource ?? '') }, ahead: found.ahead }))
    }
    case 'unit step': {
      const done = { step: stepName(entry.step), by: shownName(entry.resource ?? '') }
      return product(now, entry, found => entry.outcome === 'done' ? { phase: 'waiting', now: undefined, done: [...found.done, done] } : { phase: 'waiting', now: undefined })
    }
    case 'decision reject': {
      const forced = entry.why?.includes('made to fail') ? ' It was made to fail on purpose, to show this.' : ''
      return headline(product(now, entry, () => ({ ahead: [] })), {
        time: entry.time, kind: 'reject', product: entry.agent, title: `${shownName(entry.agent)} did not pass its inspection`,
        text: `It drops the steps it had left and leaves the line as a reject.${forced}`,
      })
    }
    case 'unit released': {
      const good = entry.outcome === 'done'
      const after = product({ ...now, good: now.good + Number(good), rejected: now.rejected + Number(!good) }, entry, () => ({ phase: good ? 'good' : 'rejected', now: undefined, ahead: [], shuttle: undefined, ended: entry.time }))
      const found = after.products.find(item => item.agent === entry.agent)!
      return good
        ? headline(after, { time: entry.time, kind: 'finished', product: entry.agent, title: `${found.name} is finished`, text: `${found.done.length} steps done, good.` })
        : after
    }
    case 'event ModuleFault': {
      if (now.down.includes(entry.agent)) {
        return now
      }
      const why = entry.state === 'Disconnected' ? 'It was unplugged from the line.' : (entry.why ? `${upperFirst(entry.why)}.` : '')
      return headline({ ...now, down: [...now.down, entry.agent] }, {
        time: entry.time, kind: 'fault', title: `${shownName(entry.agent)} has stopped`, text: `${why} The vials that need it look for another module by themselves.`.trim(),
      })
    }
    case 'event ModuleState': {
      if (entry.state !== 'Execute' || !now.down.includes(entry.agent)) {
        return now
      }
      return headline({ ...now, down: now.down.filter(agent => agent !== entry.agent) }, {
        time: entry.time, kind: 'back', title: `${shownName(entry.agent)} works again`, text: 'A person has reset it, and the vials count on it again.',
      })
    }
    case 'event Reconfigured': {
      return headline(now, { time: entry.time, kind: 'skill', title: `${shownName(entry.agent)} is set up for ${stepName(entry.skill)}`, text: 'It offers this to the vials from now on.' })
    }
    default: {
      return now
    }
  }
}

/** Newest first by when it happened: an entry sent again comes late. */
function headline (now: Audience, line: Headline): Audience {
  return { ...now, headlines: [line, ...now.headlines].toSorted((a, b) => b.time - a.time).slice(0, HEADLINES) }
}

function product (now: Audience, entry: Entry, change: (found: Product) => Partial<Product>): Audience {
  const known = now.products.find(item => item.agent === entry.agent)
  // An agent that starts anew under a name used before is another product.
  const found: Product = known && !(entry.event === 'admitted' && known.ended !== undefined)
    ? known
    : { agent: entry.agent, name: shownName(entry.agent), phase: 'waiting', done: [], ahead: [], since: entry.time }
  const next = { ...found, ...change(found) }
  let products = known ? now.products.map(item => item === known ? next : item) : [...now.products, next]
  while (products.length > PRODUCTS && products.some(item => item.ended !== undefined)) {
    const oldest = products.filter(item => item.ended !== undefined).toSorted((a, b) => a.ended! - b.ended!)[0]
    products = products.filter(item => item !== oldest)
  }
  return { ...now, products }
}

/** The next step decided: what lies ahead of the product, and a headline when there was something to choose. */
function decided (now: Audience, entry: Entry): Audience {
  const weighed = options(entry.alternatives)
  const stop = (option: Option): Stop => ({ step: stepName(option.step), by: shownName(option.agent) })
  const [first, ...rest] = options(entry.plan)
  const after = product(now, entry, () => first ? { now: stop(first), ahead: rest.map(option => stop(option)) } : {})
  const winner = weighed.find(option => entry.chosen === `${option.step} at ${option.agent}`)
  if (!winner) {
    return after
  }
  const [name, to] = [shownName(entry.agent), shownName(winner.agent)]
  const line = { time: entry.time, kind: 'choice' as const, product: entry.agent, title: `${name} goes to ${to}`, chosen: to, winner: winner.agent, agents: weighed.map(option => option.agent), options: weighed.map(option => ({ ...option, agent: shownName(option.agent) })) }
  const others = weighed.filter(option => option !== winner).toSorted((a, b) => a.finish - b.finish)
  if (others.length > 0) {
    const [other] = others
    const [mine, its] = [Math.round(winner.finish), Math.round(other!.finish)]
    const why = other!.start > other!.arrival + 0.05 ? ', where another vial is before it' : (other!.distance > winner.distance ? ', which is farther away' : '')
    const sooner = winner.finish - other!.finish
    const text = mine < its
      ? `It asked ${weighed.length} modules. ${to} would be done in ${seconds(winner.finish)}, ${shownName(other!.agent)} in ${seconds(other!.finish)}${why}.`
      : `It asked ${weighed.length} modules. ${shownName(other!.agent)} would be done ${sooner < 1 ? 'about as soon' : `${seconds(sooner)} sooner`}, but by way of ${to} all its steps together are done first.`
    return headline(after, { ...line, text })
  }
  const missing = now.down.find(agent => kindOf(agent) === kindOf(winner.agent))
  return missing ? headline(after, { ...line, text: `${shownName(missing)} has stopped, so it takes the other module. Nobody had to tell it.` }) : after
}

/** Where a product is, in a few words. */
export function whereabouts (found: Product): string {
  switch (found.phase) {
    case 'good': {
      return 'finished, good'
    }
    case 'rejected': {
      return 'did not pass'
    }
    case 'moving': {
      return found.now ? `on its way to ${found.now.by}` : 'on its way out'
    }
    case 'working': {
      return `at ${found.now?.by ?? 'a module'}`
    }
    default: {
      return found.shuttle === undefined ? 'waits for a shuttle' : 'decides where to go'
    }
  }
}

/** How many products are on a shuttle; a shuttle carries one, the one it was given last. */
export const underWay = (now: Audience): number => new Set(now.products.filter(item => item.ended === undefined && item.shuttle !== undefined).map(item => item.shuttle)).size

// The recorded batch --------------------------------------------------------------------------------------------------

/** The recording's shuttles at ``t``, each with what it carries. */
export function recordedShuttles (recording: Recording, now: Audience, t: number): BoardShuttle[] {
  return Object.entries(recording.shuttles).map(([number, path]) => {
    const [x, y, rz] = poseAt(path, t)
    const carried = now.products.find(item => item.shuttle === Number(number) && item.ended === undefined)
    return { id: `shuttle-${number}`, number: Number(number), x, y, rz, ...(carried ? { product: carried.name } : {}) }
  })
}

/** The recording's modules, each on the slot before its dock; the robots stand for loading and unloading. */
export function recordedModules (recording: Recording, layout: TableLayout, now: Audience): BoardModule[] {
  const { flyway, columns, rows } = layout
  const middle = (value: number) => (Math.floor(value / flyway) + 0.5) * flyway
  return Object.entries(recording.docks).filter(([agent]) => !/loading/.test(agent)).map(([agent, [x, y, rz]]) => {
    const front: Pose = rz === 90
      ? { x: 0, y: middle(y!), yaw: -90 }
      : (rz === -90 ? { x: columns * flyway, y: middle(y!), yaw: 90 } : { x: middle(x!), y: rows * flyway, yaw: 180 })
    return { id: agent, name: shownName(agent), kind: moduleKind(agent), pose: moduleBase(front, flyway), points: [[x!, y!]], state: now.down.includes(agent) ? 'stopped' : 'ready' }
  })
}
